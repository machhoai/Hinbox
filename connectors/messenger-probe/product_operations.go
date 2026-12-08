package main

import (
	"context"
	"crypto/sha256"
	"encoding/binary"
	"encoding/json"
	"errors"
	"fmt"
	"github.com/google/uuid"
	"go.mau.fi/mautrix-meta/pkg/messagix"
	"go.mau.fi/mautrix-meta/pkg/messagix/httpclient"
	"go.mau.fi/mautrix-meta/pkg/messagix/methods"
	"go.mau.fi/mautrix-meta/pkg/messagix/socket"
	"go.mau.fi/mautrix-meta/pkg/messagix/table"
	"go.mau.fi/whatsmeow"
	"go.mau.fi/whatsmeow/proto/waCommon"
	"go.mau.fi/whatsmeow/proto/waConsumerApplication"
	"go.mau.fi/whatsmeow/proto/waMediaTransport"
	"go.mau.fi/whatsmeow/proto/waMsgApplication"
	waTypes "go.mau.fi/whatsmeow/types"
	"google.golang.org/protobuf/proto"
	"io"
	"os"
	"strconv"
	"syscall"
	"time"
)

type productFile struct {
	Path    string  `json:"path"`
	Name    string  `json:"name"`
	Mime    string  `json:"mime"`
	Kind    string  `json:"kind"`
	Size    int64   `json:"size"`
	Width   uint32  `json:"width"`
	Height  uint32  `json:"height"`
	Seconds float64 `json:"seconds"`
}

// Messenger uses epoch-ms << 22 plus random bits, not UUID or WhatsApp IDs.
// The durable operation timestamp and UUID make this stable across unknown results.
func productMessageID(id string, createdAt int64) (waTypes.MessageID, error) {
	if _, e := uuid.Parse(id); e != nil || createdAt < 1000000000000 || createdAt > 2199023255551 {
		return "", errors.New("invalid_message_id")
	}
	hash := sha256.Sum256([]byte(id))
	value := (createdAt << 22) | (int64(binary.BigEndian.Uint32(hash[:4])) & ((1 << 22) - 1))
	return waTypes.MessageID(strconv.FormatInt(value, 10)), nil
}

// Fetch one page for a burst of activity or sends in the same conversation.
func (h *productHost) refreshRecentHistory(p *encryptedProbe, target waTypes.JID) {
	h.refreshMutex.Lock()
	defer h.refreshMutex.Unlock()
	if h.recentRefresh == nil {
		h.recentRefresh = map[string]*time.Timer{}
	}
	key := target.String()
	if h.recentRefresh[key] != nil {
		return
	}
	h.recentRefresh[key] = time.AfterFunc(1500*time.Millisecond, func() {
		if p.ctx.Err() == nil {
			h.archive(p, productCommand{Thread: key, Quiet: true})
		}
		h.refreshMutex.Lock()
		delete(h.recentRefresh, key)
		h.refreshMutex.Unlock()
	})
}

// Acknowledged own changes are reflected locally; external-client confirmation
// remains a separate acceptance check, just as for acknowledged text sends.
func (h *productHost) acceptedOwnPatch(cmd productCommand, encrypted bool, stamp int64) {
	if cmd.Operation != "reaction" && cmd.Operation != "edit" && cmd.Operation != "recall" {
		return
	}
	actor := fmt.Sprint(h.catalog.selfID)
	if encrypted {
		actor = waTypes.NewJID(actor, waTypes.MessengerServer).String()
	}
	if stamp <= 0 {
		stamp = time.Now().UnixMilli()
	}
	patch := productPatch{Thread: cmd.Thread, Kind: cmd.ThreadKind, Source: cmd.TargetMessageID, Operation: cmd.Operation, ActorName: "Bạn", Mine: true, Body: cmd.Body, Timestamp: stamp}
	if cmd.Operation == "reaction" {
		patch.Actor = actor
	}
	h.commit("patches", map[string]any{"patches": []productPatch{patch}})
}

func readProductFile(path string) ([]byte, error) {
	f, e := os.Open(path)
	if e != nil {
		return nil, e
	}
	defer f.Close()
	info, e := f.Stat()
	if e != nil || !info.Mode().IsRegular() || info.Size() <= 0 || info.Size() > maxMediaBytes {
		return nil, errors.New("invalid_media")
	}
	data, e := io.ReadAll(io.LimitReader(f, maxMediaBytes+1))
	if len(data) > maxMediaBytes {
		return nil, errors.New("too_large")
	}
	return data, e
}
func consumerApplication(c *waConsumerApplication.ConsumerApplication_Content) *waConsumerApplication.ConsumerApplication {
	return &waConsumerApplication.ConsumerApplication{Payload: &waConsumerApplication.ConsumerApplication_Payload{Payload: &waConsumerApplication.ConsumerApplication_Payload_Content{Content: c}}}
}
func productMedia(ctx context.Context, p *encryptedProbe, f productFile, thumbnail string) (*waConsumerApplication.ConsumerApplication_Content, error) {
	data, e := readProductFile(f.Path)
	if e != nil {
		return nil, e
	}
	mt := whatsmeow.MediaDocument
	switch f.Kind {
	case "image":
		mt = whatsmeow.MediaImage
	case "video":
		mt = whatsmeow.MediaVideo
	case "audio":
		mt = whatsmeow.MediaAudio
	}
	uploaded, e := p.client.Upload(ctx, data, mt)
	if e != nil {
		return nil, e
	}
	transport := &waMediaTransport.WAMediaTransport{Integral: &waMediaTransport.WAMediaTransport_Integral{FileSHA256: uploaded.FileSHA256, MediaKey: uploaded.MediaKey, FileEncSHA256: uploaded.FileEncSHA256, DirectPath: &uploaded.DirectPath, MediaKeyTimestamp: proto.Int64(time.Now().Unix())}, Ancillary: &waMediaTransport.WAMediaTransport_Ancillary{FileLength: proto.Uint64(uint64(len(data))), Mimetype: &f.Mime, ObjectID: &uploaded.ObjectID}}
	c := &waConsumerApplication.ConsumerApplication_Content{}
	switch f.Kind {
	case "image":
		m := &waConsumerApplication.ConsumerApplication_ImageMessage{}
		e = m.Set(&waMediaTransport.ImageTransport{Integral: &waMediaTransport.ImageTransport_Integral{Transport: transport}, Ancillary: &waMediaTransport.ImageTransport_Ancillary{Width: &f.Width, Height: &f.Height}})
		c.Content = &waConsumerApplication.ConsumerApplication_Content_ImageMessage{ImageMessage: m}
	case "audio":
		m := &waConsumerApplication.ConsumerApplication_AudioMessage{PTT: proto.Bool(true)}
		e = m.Set(&waMediaTransport.AudioTransport{Integral: &waMediaTransport.AudioTransport_Integral{Transport: transport}, Ancillary: &waMediaTransport.AudioTransport_Ancillary{Seconds: proto.Uint32(uint32(f.Seconds))}})
		c.Content = &waConsumerApplication.ConsumerApplication_Content_AudioMessage{AudioMessage: m}
	case "video":
		thumbData, err := readProductFile(thumbnail)
		if err != nil {
			return nil, err
		}
		thumb, err := p.client.Upload(ctx, thumbData, whatsmeow.MediaImage)
		if err != nil {
			return nil, err
		}
		transport.Ancillary.Thumbnail = &waMediaTransport.WAMediaTransport_Ancillary_Thumbnail{DownloadableThumbnail: &waMediaTransport.WAMediaTransport_Ancillary_Thumbnail_DownloadableThumbnail{FileSHA256: thumb.FileSHA256, FileEncSHA256: thumb.FileEncSHA256, DirectPath: &thumb.DirectPath, MediaKey: thumb.MediaKey, MediaKeyTimestamp: proto.Int64(time.Now().Unix()), ObjectID: &thumb.ObjectID}}
		transport.Ancillary.FileLength = nil
		m := &waConsumerApplication.ConsumerApplication_VideoMessage{}
		e = m.Set(&waMediaTransport.VideoTransport{Integral: &waMediaTransport.VideoTransport_Integral{Transport: transport}, Ancillary: &waMediaTransport.VideoTransport_Ancillary{Width: &f.Width, Height: &f.Height, Seconds: proto.Uint32(uint32(f.Seconds)), Sidecar: uploaded.StreamingSidecar}})
		c.Content = &waConsumerApplication.ConsumerApplication_Content_VideoMessage{VideoMessage: m}
	default:
		m := &waConsumerApplication.ConsumerApplication_DocumentMessage{FileName: &f.Name}
		e = m.Set(&waMediaTransport.DocumentTransport{Integral: &waMediaTransport.DocumentTransport_Integral{Transport: transport}, Ancillary: &waMediaTransport.DocumentTransport_Ancillary{}})
		c.Content = &waConsumerApplication.ConsumerApplication_Content_DocumentMessage{DocumentMessage: m}
	}
	return c, e
}
func (h *productHost) richOperation(ctx context.Context, client *messagix.Client, p *encryptedProbe, gate *faultDialer, cmd productCommand) {
	state, code := "failed", "context_missing"
	var provider any
	defer func() {
		var errorCode any
		if code != "" {
			errorCode = code
		}
		h.commit("g3_result", map[string]any{"operationId": cmd.ID, "state": state, "providerId": provider, "errorCode": errorCode})
	}()
	if _, e := uuid.Parse(cmd.ID); e != nil || len(cmd.Body) > 32000 {
		return
	}
	if cmd.Operation == "read" {
		code = "provider_failed"
		if h.markRead(ctx, client, p, cmd) {
			state = "accepted"
			code = ""
		}
		return
	}
	if cmd.Operation == "download" {
		var descriptor struct {
			openMediaDescriptor
			Transport *waMediaTransport.WAMediaTransport `json:"transport"`
			MediaType whatsmeow.MediaType                `json:"mediaType"`
		}
		if json.Unmarshal(cmd.Descriptor, &descriptor) != nil {
			return
		}
		var data []byte
		var e error
		if descriptor.Type == "url" {
			descriptor.Sticker = descriptor.Sticker || cmd.AttachmentKind == "sticker"
			data, e = fetchMediaVariants(ctx, descriptor.openMediaDescriptor, gate)
			if errors.Is(e, errMediaExpired) || errors.Is(e, errMediaSource) {
				refresh, cancel := context.WithTimeout(ctx, 8*time.Second)
				fresh, found := h.refreshMediaURL(refresh, client, cmd)
				cancel()
				if found {
					data, e = fetchMediaVariants(ctx, fresh, gate)
				}
			}
		} else if p != nil && descriptor.Type == "encrypted" && descriptor.Transport != nil {
			if descriptor.Transport.GetAncillary().GetFileLength() > maxMediaBytes {
				code = "too_large"
				return
			}
			deadline := 50 * time.Second
			if descriptor.Preview || cmd.AttachmentKind == "sticker" {
				deadline = 18 * time.Second
			}
			attempt, cancel := context.WithTimeout(ctx, deadline)
			data, e = p.client.DownloadFB(attempt, descriptor.Transport.GetIntegral(), descriptor.MediaType)
			cancel()
			if errors.Is(e, whatsmeow.ErrMediaDownloadFailedWith403) ||
				errors.Is(e, whatsmeow.ErrMediaDownloadFailedWith404) ||
				errors.Is(e, whatsmeow.ErrMediaDownloadFailedWith410) {
				e = errMediaExpired
			}
			if descriptor.Preview && len(data) > 2*1024*1024 {
				data, e = nil, errMediaTooLarge
			}
		} else {
			return
		}
		code = mediaDownloadError(e)
		if len(data) > maxMediaBytes {
			code = "too_large"
		}
		if e != nil || len(data) == 0 || len(data) > maxMediaBytes {
			if ctx.Err() != nil {
				state = "cancelled"
				code = "cancelled"
			}
			return
		}
		if ctx.Err() != nil {
			state = "cancelled"
			code = "cancelled"
			return
		}
		f, e := os.OpenFile(cmd.Destination, os.O_CREATE|os.O_EXCL|os.O_WRONLY, 0600)
		if e != nil {
			if errors.Is(e, syscall.ENOSPC) || errors.Is(e, syscall.Errno(112)) || errors.Is(e, syscall.Errno(39)) {
				code = "disk_full"
			}
			return
		}
		_, e = f.Write(data)
		if e == nil {
			e = f.Sync()
		}
		closeErr := f.Close()
		if errors.Is(e, syscall.ENOSPC) || errors.Is(e, syscall.Errno(112)) || errors.Is(e, syscall.Errno(39)) || errors.Is(closeErr, syscall.ENOSPC) || errors.Is(closeErr, syscall.Errno(112)) || errors.Is(closeErr, syscall.Errno(39)) {
			code = "disk_full"
		}
		if e == nil && closeErr == nil {
			state = "accepted"
			code = ""
		}
		return
	}
	if cmd.ThreadKind != "user" && cmd.ThreadKind != "group" {
		return
	}
	var contextData struct {
		Sender    string                                                    `json:"sender"`
		Self      bool                                                      `json:"self"`
		StickerID int64                                                     `json:"stickerId"`
		Sticker   *waConsumerApplication.ConsumerApplication_StickerMessage `json:"sticker"`
	}
	if len(cmd.Context) > 0 && string(cmd.Context) != "null" && json.Unmarshal(cmd.Context, &contextData) != nil {
		return
	}
	code = "provider_failed"
	if threadID, e := strconv.ParseInt(cmd.Thread, 10, 64); e == nil {
		h.catalog.mutex.Lock()
		thread, ok := h.catalog.threads[threadID]
		h.catalog.mutex.Unlock()
		if !ok || thread.Type.IsWhatsApp() || (cmd.ThreadKind == "user") != thread.Type.IsOneToOne() {
			return
		}
		if client.WaitUntilCanSendMessages(ctx, 10*time.Second) != nil {
			return
		}
		otid := methods.GenerateEpochID()
		send := &socket.SendMessageTask{ThreadId: threadID, Otid: otid, Text: cmd.Body, Source: table.MESSENGER_INBOX_IN_THREAD, InitiatingSource: table.FACEBOOK_INBOX, SendType: table.TEXT, SyncGroup: 1}
		var task socket.Task = send
		switch cmd.Operation {
		case "album":
			if len(cmd.Files) < 2 || len(cmd.Files) > 10 {
				code = "invalid_media"
				return
			}
			for _, file := range cmd.Files {
				if file.Kind != "image" {
					code = "invalid_media"
					return
				}
				data, err := readProductFile(file.Path)
				if err != nil {
					code = "invalid_media"
					return
				}
				uploaded, err := client.GetHTTP().SendMercuryUploadRequest(ctx, threadID, &httpclient.MercuryUploadMedia{Filename: file.Name, MimeType: file.Mime, MediaData: data})
				if err != nil || uploaded == nil || uploaded.Payload.RealMetadata == nil || uploaded.Payload.RealMetadata.GetFbId() == 0 {
					code = "upload_failed"
					return
				}
				send.AttachmentFBIds = append(send.AttachmentFBIds, uploaded.Payload.RealMetadata.GetFbId())
			}
			send.SendType = table.MEDIA
		case "media":
			data, err := readProductFile(cmd.File.Path)
			if err != nil {
				code = "invalid_media"
				return
			}
			uploaded, err := client.GetHTTP().SendMercuryUploadRequest(ctx, threadID, &httpclient.MercuryUploadMedia{Filename: cmd.File.Name, MimeType: cmd.File.Mime, MediaData: data, IsVoiceClip: cmd.File.Kind == "audio"})
			if err != nil || uploaded == nil || uploaded.Payload.RealMetadata == nil || uploaded.Payload.RealMetadata.GetFbId() == 0 {
				code = "upload_failed"
				return
			}
			send.SendType = table.MEDIA
			send.AttachmentFBIds = []int64{uploaded.Payload.RealMetadata.GetFbId()}
		case "reply":
			sender, _ := strconv.ParseInt(contextData.Sender, 10, 64)
			send.ReplyMetaData = &socket.ReplyMetaData{ReplyMessageId: cmd.TargetMessageID, ReplySourceType: 1, ReplyType: 0, ReplySender: sender}
		case "reaction":
			task = &socket.SendReactionTask{ThreadKey: threadID, MessageID: cmd.TargetMessageID, ActorID: h.catalog.selfID, Reaction: cmd.Body, SyncGroup: 1, SendAttribution: table.MESSENGER_INBOX_IN_THREAD}
		case "edit":
			task = &socket.EditMessageTask{MessageID: cmd.TargetMessageID, Text: cmd.Body}
		case "recall":
			task = &socket.DeleteMessageTask{MessageId: cmd.TargetMessageID}
		case "sticker":
			if contextData.StickerID <= 0 {
				code = "unsupported"
				return
			}
			send.StickerId = contextData.StickerID
		default:
			code = "unsupported"
			return
		}
		state = "unknown"
		reply, err := client.ExecuteTasks(ctx, task)
		if err != nil || reply == nil {
			return
		}
		h.open(reply, false)
		if cmd.Operation == "reaction" || cmd.Operation == "recall" {
			state = "accepted"
			code = ""
			h.acceptedOwnPatch(cmd, false, time.Now().UnixMilli())
			return
		}
		if cmd.Operation == "edit" {
			for _, row := range reply.LSEditMessage {
				if row.MessageID == cmd.TargetMessageID && row.Text == cmd.Body {
					state = "accepted"
					code = ""
					h.acceptedOwnPatch(cmd, false, time.Now().UnixMilli())
				}
			}
			return
		}
		for _, row := range reply.LSReplaceOptimsiticMessage {
			if row.OfflineThreadingId == fmt.Sprint(otid) && row.MessageId != "" {
				state = "accepted"
				provider = row.MessageId
				code = ""
			}
		}
		return
	}
	target, e := waTypes.ParseJID(cmd.Thread)
	if e != nil || (target.Server != waTypes.MessengerServer && target.Server != waTypes.GroupServer) || targetKind(target) != cmd.ThreadKind || p == nil || !p.client.IsConnected() {
		return
	}
	key := &waCommon.MessageKey{RemoteJID: proto.String(target.String()), ID: &cmd.TargetMessageID, FromMe: &contextData.Self}
	if target.Server == waTypes.GroupServer {
		key.Participant = &contextData.Sender
	}
	c := &waConsumerApplication.ConsumerApplication_Content{}
	var metadata *waMsgApplication.MessageApplication_Metadata
	switch cmd.Operation {
	case "media":
		c, e = productMedia(ctx, p, cmd.File, cmd.ThumbnailPath)
		if e != nil {
			code = "upload_failed"
			return
		}
	case "reply":
		c.Content = &waConsumerApplication.ConsumerApplication_Content_MessageText{MessageText: &waCommon.MessageText{Text: &cmd.Body}}
		metadata = &waMsgApplication.MessageApplication_Metadata{QuotedMessage: &waMsgApplication.MessageApplication_Metadata_QuotedMessage{StanzaID: &cmd.TargetMessageID, Participant: &contextData.Sender}}
	case "reaction":
		c.Content = &waConsumerApplication.ConsumerApplication_Content_ReactionMessage{ReactionMessage: &waConsumerApplication.ConsumerApplication_ReactionMessage{Key: key, Text: &cmd.Body, SenderTimestampMS: proto.Int64(time.Now().UnixMilli())}}
	case "edit":
		c.Content = &waConsumerApplication.ConsumerApplication_Content_EditMessage{EditMessage: &waConsumerApplication.ConsumerApplication_EditMessage{Key: key, Message: &waCommon.MessageText{Text: &cmd.Body}, TimestampMS: proto.Int64(time.Now().UnixMilli())}}
	case "recall":
		c = nil
	case "sticker":
		if contextData.Sticker == nil {
			code = "unsupported"
			return
		}
		c.Content = &waConsumerApplication.ConsumerApplication_Content_StickerMessage{StickerMessage: contextData.Sticker}
	default:
		code = "unsupported"
		return
	}
	state = "unknown"
	messageID, idError := productMessageID(cmd.ID, cmd.CreatedAt)
	if idError != nil {
		state = "failed"
		code = "invalid_media"
		return
	}
	provider = string(messageID)
	application := consumerApplication(c)
	if cmd.Operation == "recall" {
		application = &waConsumerApplication.ConsumerApplication{Payload: &waConsumerApplication.ConsumerApplication_Payload{Payload: &waConsumerApplication.ConsumerApplication_Payload_ApplicationData{ApplicationData: &waConsumerApplication.ConsumerApplication_ApplicationData{ApplicationContent: &waConsumerApplication.ConsumerApplication_ApplicationData_Revoke{Revoke: &waConsumerApplication.ConsumerApplication_RevokeMessage{Key: key}}}}}}
	}
	reply, e := p.client.SendFBMessage(ctx, target, application, metadata, whatsmeow.SendRequestExtra{ID: messageID})
	p.checkpoint()
	if reply.ID != "" {
		provider = string(reply.ID)
	}
	if e == nil && reply.ID != "" {
		state = "accepted"
		code = ""
		h.acceptedOwnPatch(cmd, true, reply.Timestamp.UnixMilli())
		if cmd.Operation == "media" || cmd.Operation == "reply" || cmd.Operation == "sticker" {
			h.refreshRecentHistory(p, target)
		}
	}
}
