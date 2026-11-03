package main

import (
	"context"
	"errors"
	"go.mau.fi/mautrix-meta/pkg/messagix/securehistory"
	"go.mau.fi/whatsmeow"
	"go.mau.fi/whatsmeow/proto/waMsgApplication"
	waTypes "go.mau.fi/whatsmeow/types"
	"google.golang.org/protobuf/proto"
	"net/url"
	"regexp"
	"strconv"
	"strings"
	"time"
)

var pinPattern = regexp.MustCompile(`^[0-9]{6}$`)

// Uses the exported securehistory workflow from the pinned mautrix-meta source.
// No automatic PIN retries and no PIN or upstream error string is emitted.
func (p *encryptedProbe) restoreHistory(value string) {
	if p.pinAttempted || !pinPattern.MatchString(value) {
		emit(map[string]string{"event": "error", "code": "pin_attempt_not_allowed"})
		return
	}
	p.pinAttempted = true
	p.historyMutex.Lock()
	previous := p.history
	p.historyMutex.Unlock()
	if previous != nil {
		status := "already_restored"
		if previous.ID == "" {
			status = "enrollment_unconfirmed"
		}
		emit(map[string]string{"event": "history_restored", "status": status})
		return
	}
	ctx, cancel := context.WithTimeout(p.ctx, 90*time.Second)
	defer cancel()
	history := p.meta.GetSecureHistoryClient()
	backup, err := history.GetBackup(ctx)
	if err != nil {
		emit(map[string]string{"event": "error", "code": "backup_query_failed"})
		return
	}
	pin := []byte(value)
	recovery, err := history.RecoverPIN(ctx, backup, pin)
	for i := range pin {
		pin[i] = 0
	}
	if err != nil {
		var recoveryErr *securehistory.RecoveryError
		count := -1
		if errors.As(err, &recoveryErr) && recoveryErr.AttemptsRemaining != nil {
			count = *recoveryErr.AttemptsRemaining
		}
		emit(map[string]any{"event": "history_restored", "status": "pin_recovery_failed", "count": count})
		return
	}
	device, err := history.GetVirtualDevice(ctx, backup, p.meta.GetCookies().GetUserID(), recovery.Code)
	for i := range recovery.Code {
		recovery.Code[i] = 0
	}
	if err != nil {
		emit(map[string]string{"event": "error", "code": "history_device_failed"})
		return
	}
	epochs, err := device.DeriveEpochs()
	if err != nil {
		emit(map[string]string{"event": "error", "code": "history_epochs_failed"})
		return
	}
	enrollment, err := device.PrepareDevice(backup.ID, history.RegistrationID, p.client.Store.IdentityKey, epochs)
	if err != nil {
		emit(map[string]string{"event": "error", "code": "history_enrollment_prepare_failed"})
		return
	}
	p.historyMutex.Lock()
	p.history = enrollment.Device
	p.historyMutex.Unlock()
	p.checkpoint()
	enrolled, err := history.AddDevice(ctx, enrollment)
	if err != nil {
		emit(map[string]string{"event": "error", "code": "history_enrollment_unconfirmed"})
		return
	}
	p.historyMutex.Lock()
	p.history = enrolled
	p.historyMutex.Unlock()
	p.checkpoint()
	emit(map[string]any{"event": "history_restored", "status": "passed", "encrypted": true})
}

func (p *encryptedProbe) fetchHistory(alias string) {
	p.mutex.Lock()
	target, ok := p.targets[alias]
	p.mutex.Unlock()
	p.historyMutex.Lock()
	device := p.history
	p.historyMutex.Unlock()
	if !ok || device == nil || device.ID == "" {
		emit(map[string]string{"event": "error", "code": "history_not_ready"})
		return
	}
	ctx, cancel := context.WithTimeout(context.Background(), 45*time.Second)
	defer cancel()
	archive := p.meta.GetSecureHistoryClient()
	page, err := archive.FetchMessages(ctx, device, target.User, true, time.Now().Add(time.Minute).UnixMilli(), 20)
	if err != nil {
		emit(map[string]string{"event": "error", "code": "archive_fetch_failed"})
		return
	}
	updated, err := device.WithEpochs(page.Epochs)
	if err != nil {
		emit(map[string]string{"event": "error", "code": "archive_epochs_failed"})
		return
	}
	p.historyMutex.Lock()
	p.history = updated
	p.historyMutex.Unlock()
	messages := page.Decrypt(ctx, updated, target.User, p.meta.GetCookies().GetUserID(), target.Server == waTypes.GroupServer)
	oldest, newest := int64(0), int64(0)
	payloads := map[string]int{}
	for _, message := range messages {
		if message.Message == nil {
			continue
		}
		ts := message.Message.TimestampMS
		if message.Message.Message != nil {
			var application waMsgApplication.MessageApplication
			if proto.Unmarshal(message.Message.Message.GetEncryptedTransportMessage(), &application) == nil {
				decoded, decodeErr := whatsmeow.DecodeFBApplication(&application)
				if decodeErr == nil {
					content := decoded.GetConsumerApplication().GetPayload().GetContent()
					kind := "other"
					switch {
					case content.GetMessageText() != nil:
						kind = "text"
					case content.GetImageMessage() != nil:
						kind = "image"
					case content.GetAudioMessage() != nil:
						kind = "audio"
					case content.GetVideoMessage() != nil:
						kind = "video"
					case content.GetDocumentMessage() != nil:
						kind = "file"
					}
					payloads[kind]++
					if transport, mediaType, phase, mediaErr := consumerMedia(content); mediaErr == nil && transport != nil {
						metadata := message.Message.Message.GetMetadata()
						// Archive CDN paths can rotate independently from the encrypted payload.
						for _, attachment := range message.Attachments {
							if attachment.ObjectID == transport.GetAncillary().GetObjectID() {
								if strings.HasPrefix(attachment.URL, "/") {
									transport.Integral.DirectPath = proto.String(attachment.URL)
								} else if safeMediaURL(attachment.URL) {
									if u, parseErr := url.Parse(attachment.URL); parseErr == nil {
										transport.Integral.DirectPath = proto.String(u.RequestURI())
									}
								}
							}
						}
						rememberMedia(alias+":"+metadata.GetMessageID(), mediaReceipt{Thread: alias, Kind: targetKind(target), Phase: phase, Self: metadata.GetSenderID() == strconv.FormatInt(p.meta.GetCookies().GetUserID(), 10), Transport: transport, Type: mediaType})
					}
				}
			}
		}
		if oldest == 0 || ts < oldest {
			oldest = ts
		}
		if ts > newest {
			newest = ts
		}
	}
	p.checkpoint()
	for kind, count := range payloads {
		emit(map[string]any{"event": "history_payload", "payloadType": kind, "count": count, "encrypted": true})
	}
	emit(map[string]any{"event": "history_page", "status": "passed", "encrypted": true, "thread": alias,
		"kind": targetKind(target), "count": len(messages), "rows": len(page.Messages), "oldestMs": oldest, "newestMs": newest,
		"phase": "first_page_20", "code": strconv.FormatBool(page.Range.HasMoreBefore != nil && *page.Range.HasMoreBefore)})
}
