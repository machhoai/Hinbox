package main

// Protocol shapes follow the pinned mautrix-meta/whatsmeow implementation.
// See media.go and upstream license inventory; private media transports never enter UI DTOs.
import (
	"fmt"
	"go.mau.fi/mautrix-meta/pkg/messagix/table"
	"go.mau.fi/whatsmeow/proto/waCommon"
	"go.mau.fi/whatsmeow/proto/waConsumerApplication"
	"go.mau.fi/whatsmeow/proto/waMediaTransport"
	waTypes "go.mau.fi/whatsmeow/types"
	"go.mau.fi/whatsmeow/types/events"
	"google.golang.org/protobuf/proto"
	"strconv"
	"strings"
	"time"
)

// Inline thumbnails can be larger than the entire IPC descriptor budget.
// DownloadFB only needs the integral transport plus bounded file metadata.
func downloadTransport(source *waMediaTransport.WAMediaTransport) *waMediaTransport.WAMediaTransport {
	ancillary := source.GetAncillary()
	var integral *waMediaTransport.WAMediaTransport_Integral
	if source.GetIntegral() != nil {
		integral = proto.Clone(source.GetIntegral()).(*waMediaTransport.WAMediaTransport_Integral)
	}
	return &waMediaTransport.WAMediaTransport{
		Integral:  integral,
		Ancillary: &waMediaTransport.WAMediaTransport_Ancillary{FileLength: proto.Uint64(ancillary.GetFileLength()), Mimetype: proto.String(ancillary.GetMimetype()), ObjectID: proto.String(ancillary.GetObjectID())},
	}
}

type productAttachment struct {
	SourceKey  string  `json:"sourceKey"`
	Name       string  `json:"name"`
	Kind       string  `json:"kind"`
	Mime       *string `json:"mime"`
	Size       *int64  `json:"size"`
	Descriptor any     `json:"descriptor"`
}
type productPatch struct {
	Thread    string `json:"threadId"`
	Kind      string `json:"kind"`
	Source    string `json:"sourceId"`
	Operation string `json:"operation"`
	Actor     string `json:"actorId"`
	ActorName string `json:"actorName"`
	Mine      bool   `json:"mine"`
	Body      string `json:"body"`
	Timestamp int64  `json:"sourceTime"`
}

func (h *productHost) richMessage(thread, id, kind, title, body, content string, ts int64, self, historical bool, sender string, context any, attachments []productAttachment, reply string) {
	if row := h.richMessageRow(thread, id, kind, title, body, content, ts, self, historical, sender, context, attachments, reply); row != nil {
		h.commit("rich_messages", map[string]any{"messages": []map[string]any{row}})
	}
}

func (h *productHost) richMessageRow(thread, id, kind, title, body, content string, ts int64, self, historical bool, sender string, context any, attachments []productAttachment, reply string) map[string]any {
	if id == "" || ts <= 0 || len(body) > 32000 {
		return nil
	}
	h.messageThreads.Store(id, struct{ Thread, Kind string }{thread, kind})
	if attachments == nil {
		attachments = []productAttachment{}
	}
	var replySource any
	if reply != "" {
		replySource = reply
	}
	return map[string]any{"message": map[string]any{"threadId": thread, "sourceId": id, "kind": kind, "title": title, "body": body, "contentType": content, "sourceTime": ts, "selfSent": self, "historical": historical, "senderName": sender}, "context": context, "attachments": attachments, "replySource": replySource}
}
func mediaLabel(kind string) string {
	switch kind {
	case "image":
		return "[Hình ảnh]"
	case "video":
		return "[Video]"
	case "audio":
		return "[Tin thoại]"
	case "sticker":
		return "[Nhãn dán]"
	default:
		return "[Tệp đính kèm]"
	}
}
func openAttachments(data *table.LSTable, message string) []productAttachment {
	result := []productAttachment{}
	seen := map[string]bool{}
	add := func(id, name, url, mime string, size int64) {
		if id == "" || seen[id] || !safeMediaURL(url) || len(result) >= 20 {
			return
		}
		seen[id] = true
		kind := "file"
		for _, prefix := range []string{"image", "video", "audio"} {
			if strings.HasPrefix(mime, prefix+"/") {
				kind = prefix
			}
		}
		if name == "" {
			name = mediaLabel(kind)
		}
		if size < 0 {
			size = 0
		}
		result = append(result, productAttachment{id, name, kind, &mime, &size, map[string]any{"type": "url", "url": url}})
	}
	for _, a := range data.LSInsertAttachment {
		if a.MessageId == message {
			url := a.PlayableUrl
			if url == "" {
				url = a.PreviewUrl
			}
			add(a.AttachmentFbid, a.Filename, url, a.AttachmentMimeType, a.Filesize)
		}
	}
	for _, a := range data.LSInsertBlobAttachment {
		if a.MessageId == message {
			url := a.PlayableUrl
			if url == "" {
				url = a.PreviewUrl
			}
			add(a.AttachmentFbid, a.Filename, url, a.AttachmentMimeType, a.Filesize)
		}
	}
	for _, a := range data.LSInsertStickerAttachment {
		if a.MessageId != message {
			continue
		}
		url, mime := a.ImageUrl, a.ImageUrlMimeType
		if url == "" {
			url, mime = a.PreviewUrl, a.PreviewUrlMimeType
		}
		if url == "" {
			url, mime = a.PlayableUrl, a.PlayableUrlMimeType
		}
		if mime == "" {
			mime = "image/png"
		}
		id := a.AttachmentFbid
		if id == "" {
			id = "sticker"
		}
		before := len(result)
		add(id, "Nhãn-dán", url, mime, 0)
		if len(result) > before {
			result[len(result)-1].Kind = "sticker"
		}
	}
	return result
}
func (h *productHost) encryptedContent(target waTypes.JID, id, title string, ts int64, self, historical bool, sender string, content *waConsumerApplication.ConsumerApplication_Content, reply string) {
	if content == nil {
		content = &waConsumerApplication.ConsumerApplication_Content{}
	}
	kind := targetKind(target)
	patch := productPatch{Thread: target.String(), Kind: kind, Timestamp: ts, Actor: sender, ActorName: h.senderName(sender), Mine: self}
	if reaction := content.GetReactionMessage(); reaction != nil {
		patch.Operation = "reaction"
		patch.Source = reaction.GetKey().GetID()
		patch.Body = reaction.GetText()
		if reaction.GetSenderTimestampMS() > 0 {
			patch.Timestamp = reaction.GetSenderTimestampMS()
		}
		h.commit("patches", map[string]any{"patches": []productPatch{patch}})
		return
	}
	if edit := content.GetEditMessage(); edit != nil {
		patch.Operation = "edit"
		patch.Source = edit.GetKey().GetID()
		patch.Body = edit.GetMessage().GetText()
		if edit.GetTimestampMS() > 0 {
			patch.Timestamp = edit.GetTimestampMS()
		}
		h.commit("patches", map[string]any{"patches": []productPatch{patch}})
		return
	}

	body := "[Nội dung chưa hỗ trợ]"
	contentType := "unsupported"
	attachments := []productAttachment{}
	context := map[string]any{"sender": sender, "self": self}
	messageText := content.GetMessageText()
	if extended := content.GetExtendedTextMessage(); extended != nil {
		messageText = extended.GetText()
		address := extended.GetCanonicalURL()
		if webLink(address) == "" {
			address = extended.GetMatchedText()
		}
		preview, thumbs := encryptedLinkPreview(address, extended.GetTitle(), extended.GetDescription(), []*waCommon.SubProtocol{extended.GetThumbnail()})
		if preview.URL != "" {
			context["linkPreviews"] = []productLinkPreview{preview}
			attachments = thumbs
			body, contentType = preview.URL, "text"
		}
	}
	if text := messageText; text != nil && text.GetText() != "" {
		body = text.GetText()
		contentType = "text"
		if kind == "group" {
			if mentions := encryptedReceivedMentions(text); len(mentions) > 0 {
				context["mentions"] = mentions
			}
		}
	}
	if transport, mediaType, mediaKind, err := consumerMedia(content); err == nil && transport != nil {
		mime := transport.GetAncillary().GetMimetype()
		size := int64(transport.GetAncillary().GetFileLength())
		name := mediaLabel(mediaKind)
		if doc := content.GetDocumentMessage(); doc != nil && doc.GetFileName() != "" {
			name = doc.GetFileName()
		}
		attachments = append(attachments, productAttachment{"0", name, mediaKind, &mime, &size, map[string]any{"type": "encrypted", "transport": downloadTransport(transport), "mediaType": string(mediaType)}})
		contentType = mediaKind
		body = mediaLabel(mediaKind)
	}
	if sticker := content.GetStickerMessage(); sticker != nil {
		context["sticker"] = sticker
	}
	h.richMessage(target.String(), id, kind, title, body, contentType, ts, self, historical, h.senderName(sender), context, attachments, reply)
}
func (h *productHost) encryptedMessage(evt *events.FBMessage, target waTypes.JID, id, title string, ts int64, self, historical bool, sender string) {
	reply := evt.FBApplication.GetMetadata().GetQuotedMessage().GetStanzaID()
	if body, kind, previews, attachments := encryptedCard(evt.GetArmadillo().GetPayload().GetContent()); kind != "" {
		context := map[string]any{"sender": sender, "self": self}
		if len(previews) > 0 {
			context["linkPreviews"] = previews
		}
		h.richMessage(target.String(), id, targetKind(target), title, body, kind, ts, self, historical, h.senderName(sender), context, attachments, reply)
		return
	}
	h.encryptedContent(target, id, title, ts, self, historical, sender, evt.GetConsumerApplication().GetPayload().GetContent(), reply)
}
func (h *productHost) encryptedRich(evt *events.FBMessage) {
	target := evt.Info.Chat
	name := "Hội thoại Messenger"
	h.catalog.mutex.Lock()
	for _, thread := range h.catalog.threads {
		if fmt.Sprint(thread.JID) == target.User {
			name = h.title(thread)
			break
		}
	}
	h.catalog.mutex.Unlock()
	if revoke := evt.GetConsumerApplication().GetPayload().GetApplicationData().GetRevoke(); revoke != nil {
		h.commit("patches", map[string]any{"patches": []productPatch{{Thread: target.String(), Kind: targetKind(target), Source: revoke.GetKey().GetID(), Operation: "recall", Timestamp: evt.Info.Timestamp.UnixMilli()}}})
		return
	}
	h.encryptedMessage(evt, target, string(evt.Info.ID), name, evt.Info.Timestamp.UnixMilli(), evt.Info.IsFromMe, false, evt.Info.Sender.String())
}
func (h *productHost) openPatches(data *table.LSTable) {
	patches := []productPatch{}
	now := time.Now().UnixMilli()
	scope := func(thread int64) (string, string) {
		kind := "group"
		h.catalog.mutex.Lock()
		t, ok := h.catalog.threads[thread]
		h.catalog.mutex.Unlock()
		if ok && t.Type.IsOneToOne() {
			kind = "user"
		}
		return fmt.Sprint(thread), kind
	}
	for _, r := range data.LSUpsertReaction {
		timestamp := r.TimestampMs
		if timestamp <= 0 {
			timestamp = now
		}
		thread, kind := scope(r.ThreadKey)
		h.catalog.mutex.Lock()
		name := h.catalog.contacts[r.ActorId]
		h.catalog.mutex.Unlock()
		patches = append(patches, productPatch{Thread: thread, Kind: kind, Source: r.MessageId, Operation: "reaction", Actor: fmt.Sprint(r.ActorId), ActorName: name, Mine: r.ActorId == h.catalog.selfID, Body: r.Reaction, Timestamp: timestamp})
	}
	for _, r := range data.LSDeleteReaction {
		thread, kind := scope(r.ThreadKey)
		patches = append(patches, productPatch{Thread: thread, Kind: kind, Source: r.MessageId, Operation: "reaction", Actor: fmt.Sprint(r.ActorId), ActorName: "Thành viên", Mine: r.ActorId == h.catalog.selfID, Timestamp: now})
	}
	for _, r := range data.LSDeleteMessage {
		thread, kind := scope(r.ThreadKey)
		patches = append(patches, productPatch{Thread: thread, Kind: kind, Source: r.MessageId, Operation: "recall", Timestamp: now})
	}
	for _, r := range data.LSEditMessage {
		if value, ok := h.messageThreads.Load(r.MessageID); ok {
			scope := value.(struct{ Thread, Kind string })
			patches = append(patches, productPatch{Thread: scope.Thread, Kind: scope.Kind, Source: r.MessageID, Operation: "edit", Body: r.Text, Timestamp: now})
		}
	}
	for i := 0; i < len(patches); i += 100 {
		end := i + 100
		if end > len(patches) {
			end = len(patches)
		}
		h.commit("patches", map[string]any{"patches": patches[i:end]})
	}
}

func (h *productHost) senderName(sender string) string {
	jid, _ := waTypes.ParseJID(sender)
	id, _ := strconv.ParseInt(jid.User, 10, 64)
	h.catalog.mutex.Lock()
	defer h.catalog.mutex.Unlock()
	if name := h.catalog.contacts[id]; name != "" {
		return name
	}
	return "Thành viên"
}
