// Media protocol fields follow the pinned mautrix-meta msgconv implementation
// (Copyright 2026 Tulir Asokan, AGPL-3.0-or-later); see research/upstream-lock.json.
package main

import (
	"context"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"net/url"
	"os"
	"path/filepath"
	"strings"
	"sync"
	"time"

	"go.mau.fi/mautrix-meta/pkg/messagix"
	"go.mau.fi/mautrix-meta/pkg/messagix/httpclient"
	"go.mau.fi/mautrix-meta/pkg/messagix/methods"
	"go.mau.fi/mautrix-meta/pkg/messagix/socket"
	"go.mau.fi/mautrix-meta/pkg/messagix/table"
	"go.mau.fi/whatsmeow"
	"go.mau.fi/whatsmeow/proto/waConsumerApplication"
	"go.mau.fi/whatsmeow/proto/waMediaTransport"
	"google.golang.org/protobuf/proto"
)

const maxMediaBytes = 20 * 1024 * 1024

type mediaFixture struct {
	ID     string `json:"id"`
	File   string `json:"file"`
	Mime   string `json:"mime"`
	SHA256 string `json:"sha256"`
	Bytes  int    `json:"bytes"`
}

func readFixture(id string) (mediaFixture, []byte, error) {
	var manifest struct {
		Fixtures []mediaFixture `json:"fixtures"`
	}
	raw, err := os.ReadFile(filepath.Join(".g0", "media", "fixtures", "manifest.json"))
	if err != nil {
		return mediaFixture{}, nil, err
	}
	if err = json.Unmarshal(raw, &manifest); err != nil {
		return mediaFixture{}, nil, err
	}
	for _, f := range manifest.Fixtures {
		if f.ID != id {
			continue
		}
		if filepath.Base(f.File) != f.File || strings.ContainsAny(f.File, "/\\:") {
			break
		}
		data, err := os.ReadFile(filepath.Join(".g0", "media", "fixtures", f.File))
		if err != nil {
			return f, nil, err
		}
		hash := sha256.Sum256(data)
		if len(data) == 0 || len(data) > maxMediaBytes || hex.EncodeToString(hash[:]) != f.SHA256 {
			break
		}
		return f, data, nil
	}
	return mediaFixture{}, nil, errors.New("invalid_fixture")
}

type mediaReceipt struct {
	Thread, Phase, URL string
	Transport          *waMediaTransport.WAMediaTransport
	Type               whatsmeow.MediaType
	Self               bool
	Kind               string
}

var mediaCache = struct {
	sync.Mutex
	Items map[string]mediaReceipt
	Seen  map[string]bool
	Sent  map[string]bool
	N     int
}{Items: map[string]mediaReceipt{}, Seen: map[string]bool{}, Sent: map[string]bool{}}

func rememberMedia(key string, r mediaReceipt) {
	mediaCache.Lock()
	defer mediaCache.Unlock()
	if mediaCache.Seen[key] || len(mediaCache.Items) >= 200 {
		return
	}
	mediaCache.Seen[key] = true
	mediaCache.N++
	id := fmt.Sprintf("m%d", mediaCache.N)
	mediaCache.Items[id] = r
	emit(map[string]any{"event": "media_received", "message": id, "thread": r.Thread, "phase": r.Phase, "self": r.Self, "kind": r.Kind, "encrypted": r.Transport != nil})
}
func mediaOnce(alias, fixture string) bool {
	mediaCache.Lock()
	defer mediaCache.Unlock()
	k := alias + ":" + fixture
	if mediaCache.Sent[k] {
		return false
	}
	mediaCache.Sent[k] = true
	return true
}
func consumerMedia(c *waConsumerApplication.ConsumerApplication_Content) (*waMediaTransport.WAMediaTransport, whatsmeow.MediaType, string, error) {
	switch {
	case c.GetImageMessage() != nil:
		t, e := c.GetImageMessage().Decode()
		return t.GetIntegral().GetTransport(), whatsmeow.MediaImage, "image", e
	case c.GetDocumentMessage() != nil:
		t, e := c.GetDocumentMessage().Decode()
		return t.GetIntegral().GetTransport(), whatsmeow.MediaDocument, "file", e
	case c.GetVideoMessage() != nil:
		t, e := c.GetVideoMessage().Decode()
		return t.GetIntegral().GetTransport(), whatsmeow.MediaVideo, "video", e
	case c.GetAudioMessage() != nil:
		t, e := c.GetAudioMessage().Decode()
		return t.GetIntegral().GetTransport(), whatsmeow.MediaAudio, "audio", e
	case c.GetStickerMessage() != nil:
		t, e := c.GetStickerMessage().Decode()
		return t.GetIntegral().GetTransport(), whatsmeow.MediaImage, "sticker", e
	}
	return nil, "", "", errors.New("unsupported_media")
}
func (p *encryptedProbe) sendMedia(alias, id string) {
	p.mutex.Lock()
	target, ok := p.targets[alias]
	p.mutex.Unlock()
	f, data, err := readFixture(id)
	if !ok || err != nil || !mediaOnce(alias, id) {
		emit(map[string]string{"event": "error", "code": "media_invalid_or_already_attempted"})
		return
	}
	phase := f.ID
	if phase == "document" {
		phase = "file"
	}
	mt := whatsmeow.MediaDocument
	switch phase {
	case "image":
		mt = whatsmeow.MediaImage
	case "audio":
		mt = whatsmeow.MediaAudio
	case "video":
		mt = whatsmeow.MediaVideo
	}
	ctx, cancel := context.WithTimeout(p.ctx, 90*time.Second)
	defer cancel()
	uploaded, err := p.client.Upload(ctx, data, mt)
	if err != nil {
		emit(map[string]any{"event": "media_upload", "status": "failed", "phase": phase, "fixture": id, "thread": alias})
		return
	}
	transport := &waMediaTransport.WAMediaTransport{Integral: &waMediaTransport.WAMediaTransport_Integral{FileSHA256: uploaded.FileSHA256, MediaKey: uploaded.MediaKey, FileEncSHA256: uploaded.FileEncSHA256, DirectPath: &uploaded.DirectPath, MediaKeyTimestamp: proto.Int64(time.Now().Unix())}, Ancillary: &waMediaTransport.WAMediaTransport_Ancillary{FileLength: proto.Uint64(uint64(len(data))), Mimetype: &f.Mime, ObjectID: &uploaded.ObjectID, Thumbnail: &waMediaTransport.WAMediaTransport_Ancillary_Thumbnail{ThumbnailWidth: proto.Uint32(640), ThumbnailHeight: proto.Uint32(360)}}}
	if phase == "video" {
		_, thumbData, thumbErr := readFixture("image")
		if thumbErr == nil {
			thumb, uploadErr := p.client.Upload(ctx, thumbData, whatsmeow.MediaImage)
			if uploadErr == nil {
				transport.Ancillary.Thumbnail.DownloadableThumbnail = &waMediaTransport.WAMediaTransport_Ancillary_Thumbnail_DownloadableThumbnail{FileSHA256: thumb.FileSHA256, FileEncSHA256: thumb.FileEncSHA256, DirectPath: &thumb.DirectPath, MediaKey: thumb.MediaKey, MediaKeyTimestamp: proto.Int64(time.Now().Unix()), ObjectID: &thumb.ObjectID}
			}
		}
	}
	c := &waConsumerApplication.ConsumerApplication_Content{}
	switch phase {
	case "image":
		m := &waConsumerApplication.ConsumerApplication_ImageMessage{}
		err = m.Set(&waMediaTransport.ImageTransport{Integral: &waMediaTransport.ImageTransport_Integral{Transport: transport}, Ancillary: &waMediaTransport.ImageTransport_Ancillary{Width: proto.Uint32(640), Height: proto.Uint32(360)}})
		c.Content = &waConsumerApplication.ConsumerApplication_Content_ImageMessage{ImageMessage: m}
	case "audio":
		m := &waConsumerApplication.ConsumerApplication_AudioMessage{PTT: proto.Bool(true)}
		err = m.Set(&waMediaTransport.AudioTransport{Integral: &waMediaTransport.AudioTransport_Integral{Transport: transport}, Ancillary: &waMediaTransport.AudioTransport_Ancillary{Seconds: proto.Uint32(2)}})
		c.Content = &waConsumerApplication.ConsumerApplication_Content_AudioMessage{AudioMessage: m}
	case "video":
		transport.Ancillary.FileLength = nil
		m := &waConsumerApplication.ConsumerApplication_VideoMessage{}
		err = m.Set(&waMediaTransport.VideoTransport{Integral: &waMediaTransport.VideoTransport_Integral{Transport: transport}, Ancillary: &waMediaTransport.VideoTransport_Ancillary{Width: proto.Uint32(640), Height: proto.Uint32(360), Seconds: proto.Uint32(2), Sidecar: uploaded.StreamingSidecar}})
		c.Content = &waConsumerApplication.ConsumerApplication_Content_VideoMessage{VideoMessage: m}
	default:
		m := &waConsumerApplication.ConsumerApplication_DocumentMessage{FileName: proto.String("UnifiedInbox-G0-test-" + f.File)}
		err = m.Set(&waMediaTransport.DocumentTransport{Integral: &waMediaTransport.DocumentTransport_Integral{Transport: transport}, Ancillary: &waMediaTransport.DocumentTransport_Ancillary{}})
		c.Content = &waConsumerApplication.ConsumerApplication_Content_DocumentMessage{DocumentMessage: m}
	}
	if err == nil {
		_, err = p.client.SendFBMessage(ctx, target, &waConsumerApplication.ConsumerApplication{Payload: &waConsumerApplication.ConsumerApplication_Payload{Payload: &waConsumerApplication.ConsumerApplication_Payload_Content{Content: c}}}, nil)
	}
	status := "accepted"
	if err != nil {
		status = "unknown"
	}
	emit(map[string]any{"event": "media_send", "status": status, "phase": phase, "fixture": id, "thread": alias, "kind": targetKind(target), "encrypted": true, "bytes": len(data)})
}
func (c *threadCatalog) mediaOpen(ctx context.Context, client *messagix.Client, data []byte) bool {
	var cmd struct{ Op, Alias, Fixture string }
	if json.Unmarshal(data, &cmd) != nil || cmd.Op != "media-send" || !strings.HasPrefix(cmd.Alias, "o") {
		return false
	}
	c.mutex.Lock()
	target, ok := c.selected[cmd.Alias]
	c.mutex.Unlock()
	f, bytes, err := readFixture(cmd.Fixture)
	if !ok || err != nil || !mediaOnce(cmd.Alias, cmd.Fixture) {
		emit(map[string]string{"event": "error", "code": "media_invalid_or_already_attempted"})
		return true
	}
	sendCtx, cancel := context.WithTimeout(ctx, 90*time.Second)
	defer cancel()
	resp, err := client.GetHTTP().SendMercuryUploadRequest(sendCtx, target.ID, &httpclient.MercuryUploadMedia{Filename: "UnifiedInbox-G0-test-" + f.File, MimeType: f.Mime, MediaData: bytes, IsVoiceClip: f.ID == "audio"})
	if err != nil || resp == nil || resp.Payload.RealMetadata == nil || resp.Payload.RealMetadata.GetFbId() == 0 {
		emit(map[string]any{"event": "media_upload", "status": "failed", "fixture": f.ID, "thread": cmd.Alias})
		return true
	}
	otid := methods.GenerateEpochID()
	reply, err := client.ExecuteTasks(sendCtx, &socket.SendMessageTask{ThreadId: target.ID, Otid: otid, Source: table.MESSENGER_INBOX_IN_THREAD, InitiatingSource: table.FACEBOOK_INBOX, SendType: table.MEDIA, SyncGroup: 1, AttachmentFBIds: []int64{resp.Payload.RealMetadata.GetFbId()}})
	accepted := false
	if err == nil && reply != nil {
		for _, r := range reply.LSReplaceOptimsiticMessage {
			if r.OfflineThreadingId == fmt.Sprint(otid) && r.MessageId != "" {
				accepted = true
			}
		}
	}
	status := "unknown"
	if accepted {
		status = "accepted"
	}
	kind := "group"
	if target.Type.IsOneToOne() {
		kind = "user"
	}
	emit(map[string]any{"event": "media_send", "status": status, "fixture": f.ID, "thread": cmd.Alias, "kind": kind, "encrypted": false, "bytes": len(bytes)})
	return true
}
func safeMediaURL(raw string) bool {
	u, e := url.Parse(raw)
	if e != nil || u.Scheme != "https" || u.User != nil || (u.Port() != "" && u.Port() != "443") {
		return false
	}
	for _, d := range []string{"fbcdn.net", "fbsbx.com", "facebook.com", "messenger.com"} {
		if u.Hostname() == d || strings.HasSuffix(u.Hostname(), "."+d) {
			return true
		}
	}
	return false
}
func downloadOpen(ctx context.Context, raw string, gate *faultDialer) ([]byte, error) {
	return downloadOpenLimited(ctx, raw, gate, maxMediaBytes)
}
func downloadOpenLimited(ctx context.Context, raw string, gate *faultDialer, limit int64) ([]byte, error) {
	return downloadMediaURL(ctx, raw, gate, limit, false)
}

var (
	errMediaExpired  = errors.New("media_expired")
	errMediaTooLarge = errors.New("too_large")
	errMediaSource   = errors.New("media_source_blocked")
	errMediaFormat   = errors.New("invalid_media")
)

func externalStickerURL(raw string) bool {
	u, err := url.Parse(raw)
	if err != nil || u.Scheme != "https" || u.User != nil || (u.Port() != "" && u.Port() != "443") {
		return false
	}
	switch u.Hostname() {
	case "media.giphy.com", "media0.giphy.com", "media1.giphy.com", "media2.giphy.com", "media3.giphy.com", "media4.giphy.com", "media.tenor.com":
		return true
	}
	return false
}

func downloadMediaURL(ctx context.Context, raw string, gate *faultDialer, limit int64, sticker bool) ([]byte, error) {
	allowed := func(raw string) bool { return safeMediaURL(raw) || sticker && externalStickerURL(raw) }
	if !allowed(raw) {
		return nil, errMediaSource
	}
	gate.mediaOnce.Do(func() {
		gate.mediaClient = &http.Client{Transport: &http.Transport{
			DialContext: gate.DialContext, ForceAttemptHTTP2: true,
			MaxIdleConns: 16, MaxIdleConnsPerHost: 4, IdleConnTimeout: 60 * time.Second,
			TLSHandshakeTimeout: 10 * time.Second, ResponseHeaderTimeout: 12 * time.Second,
		}, Timeout: 45 * time.Second}
	})
	client := *gate.mediaClient
	external := externalStickerURL(raw)
	client.CheckRedirect = func(req *http.Request, via []*http.Request) error {
		if len(via) > 4 || !allowed(req.URL.String()) {
			return errMediaSource
		}
		external = external || externalStickerURL(req.URL.String())
		return nil
	}
	req, e := http.NewRequestWithContext(ctx, "GET", raw, nil)
	if e != nil {
		return nil, e
	}
	r, e := client.Do(req)
	if e != nil {
		return nil, e
	}
	defer r.Body.Close()
	if r.StatusCode == 401 || r.StatusCode == 403 || r.StatusCode == 404 || r.StatusCode == 410 {
		return nil, errMediaExpired
	}
	if r.ContentLength > limit {
		return nil, errMediaTooLarge
	}
	if r.StatusCode != http.StatusOK {
		return nil, errors.New("invalid_response")
	}
	data, e := io.ReadAll(io.LimitReader(r.Body, limit+1))
	if int64(len(data)) > limit {
		return nil, errMediaTooLarge
	}
	if e == nil && (sticker || external) {
		switch http.DetectContentType(data) {
		case "image/png", "image/jpeg", "image/gif", "image/webp":
		default:
			return nil, errMediaFormat
		}
	}
	return data, e
}
func downloadReceipt(ctx context.Context, alias, id string, p *encryptedProbe, gate *faultDialer) {
	mediaCache.Lock()
	r, ok := mediaCache.Items[id]
	mediaCache.Unlock()
	if !ok || r.Thread != alias {
		emit(map[string]string{"event": "error", "code": "media_target_mismatch"})
		return
	}
	var data []byte
	var err error
	ctx, cancel := context.WithTimeout(ctx, 60*time.Second)
	defer cancel()
	if r.Transport != nil {
		if p == nil || r.Transport.GetAncillary().GetFileLength() > maxMediaBytes {
			return
		}
		data, err = p.client.DownloadFB(ctx, r.Transport.GetIntegral(), r.Type)
	} else {
		data, err = downloadOpen(ctx, r.URL, gate)
	}
	if err != nil || len(data) == 0 || len(data) > maxMediaBytes {
		emit(map[string]any{"event": "media_download", "status": "failed", "message": id, "thread": alias})
		return
	}
	root := filepath.Join(".g0", "media", "received", "messenger")
	err = os.MkdirAll(root, 0700)
	hash := sha256.Sum256(data)
	name := hex.EncodeToString(hash[:])
	if err == nil {
		err = os.WriteFile(filepath.Join(root, name+".bin"), data, 0600)
	}
	status := "passed"
	if err != nil {
		status = "failed"
	}
	emit(map[string]any{"event": "media_download", "status": status, "message": id, "thread": alias, "phase": r.Phase, "kind": r.Kind, "self": r.Self, "encrypted": r.Transport != nil, "bytes": len(data), "sha256": name})
}

func (c *threadCatalog) observeMedia(data *table.LSTable) {
	if data == nil {
		return
	}
	c.mutex.Lock()
	defer c.mutex.Unlock()
	add := func(threadID int64, messageID, attachmentID, raw, mime string) {
		if raw == "" {
			return
		}
		thread, ok := c.threads[threadID]
		if !ok {
			return
		}
		kind := "group"
		if thread.Type.IsOneToOne() {
			kind = "user"
		}
		// Only explicitly selected ordinary conversations enter the media cache.
		alias := ""
		for a, t := range c.selected {
			if t.ID == threadID {
				alias = a
				break
			}
		}
		if alias == "" {
			return
		}
		phase := "file"
		for _, prefix := range []string{"image", "video", "audio"} {
			if strings.HasPrefix(mime, prefix+"/") {
				phase = prefix
			}
		}
		self := false
		foundSender := false
		for _, m := range data.LSInsertMessage {
			if m.MessageId == messageID {
				self = m.SenderId == c.selfID
				foundSender = true
			}
		}
		// Without a sender row, retain the attachment for download but do not count it as a peer receive.
		if !foundSender {
			self = true
		}
		rememberMedia(alias+":"+messageID+":"+attachmentID, mediaReceipt{Thread: alias, Kind: kind, Phase: phase, URL: raw, Self: self})
	}
	for _, a := range data.LSInsertAttachment {
		raw := a.PlayableUrl
		if raw == "" {
			raw = a.PreviewUrl
		}
		add(a.ThreadKey, a.MessageId, a.AttachmentFbid, raw, a.AttachmentMimeType)
	}
	for _, a := range data.LSInsertBlobAttachment {
		raw := a.PlayableUrl
		if raw == "" {
			raw = a.PreviewUrl
		}
		add(a.ThreadKey, a.MessageId, a.AttachmentFbid, raw, a.AttachmentMimeType)
	}
}
