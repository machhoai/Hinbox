package main

import (
	"encoding/json"
	"fmt"
	"net/url"
	"regexp"
	"strings"
	"unicode"

	"go.mau.fi/mautrix-meta/pkg/messagix/table"
	"go.mau.fi/whatsmeow"
	"go.mau.fi/whatsmeow/proto/armadilloutil"
	"go.mau.fi/whatsmeow/proto/waArmadilloApplication"
	"go.mau.fi/whatsmeow/proto/waArmadilloMiTransportAdminMessage"
	"go.mau.fi/whatsmeow/proto/waArmadilloXMA"
	"go.mau.fi/whatsmeow/proto/waCommon"
	"go.mau.fi/whatsmeow/proto/waMediaTransport"
	"google.golang.org/protobuf/proto"
)

type productLinkPreview struct {
	URL          string `json:"url"`
	Title        string `json:"title"`
	Description  string `json:"description"`
	ThumbnailKey string `json:"thumbnailKey,omitempty"`
}

func displayText(text string, limit int) string {
	chars := []rune(strings.TrimSpace(text))
	if len(chars) > limit {
		chars = chars[:limit]
	}
	return string(chars)
}

func webLink(raw string) string {
	raw = strings.TrimSpace(raw)
	for depth := 0; depth < 2; depth++ {
		if len(raw) > 2048 || strings.ContainsFunc(raw, unicode.IsControl) {
			return ""
		}
		link, err := url.Parse(raw)
		if err != nil || link.Hostname() == "" || link.User != nil || (link.Scheme != "https" && link.Scheme != "http") {
			return ""
		}
		host := strings.ToLower(link.Hostname())
		if link.Path == "/l.php" && (host == "facebook.com" || host == "messenger.com" || strings.HasSuffix(host, ".facebook.com") || strings.HasSuffix(host, ".messenger.com")) {
			raw = link.Query().Get("u")
			continue
		}
		return link.String()
	}
	return ""
}

type webMessageKey struct {
	thread int64
	id     string
}

type webPreviewRows struct {
	cards []*table.LSInsertXmaAttachment
	ctas  []*table.LSInsertAttachmentCta
}

func indexWebPreviews(data *table.LSTable) map[webMessageKey]*webPreviewRows {
	index := make(map[webMessageKey]*webPreviewRows)
	for _, card := range data.LSInsertXmaAttachment {
		key := webMessageKey{card.ThreadKey, card.MessageId}
		if index[key] == nil {
			index[key] = &webPreviewRows{}
		}
		index[key].cards = append(index[key].cards, card)
	}
	for _, cta := range data.LSInsertAttachmentCta {
		if rows := index[webMessageKey{cta.ThreadKey, cta.MessageId}]; rows != nil {
			rows.ctas = append(rows.ctas, cta)
		}
	}
	return index
}

func (rows *webPreviewRows) previews(remaining int) ([]productLinkPreview, []productAttachment) {
	if rows == nil {
		return nil, nil
	}
	var previews []productLinkPreview
	var thumbs []productAttachment
	seen := make(map[string]bool)
	for _, row := range rows.cards {
		if len(previews) == 4 {
			break
		}
		if row.TitleText == "" && row.SubtitleText == "" && row.DescriptionText == "" && row.PreviewUrl == "" && row.ImageUrl == "" {
			continue
		}
		address := webLink(row.ActionUrl)
		for _, cta := range rows.ctas {
			if (row.AttachmentFbid != "" && cta.AttachmentFbid == row.AttachmentFbid || row.DefaultCtaId != 0 && cta.CtaId == row.DefaultCtaId) &&
				cta.Type_ == "xma_web_url" && cta.TargetId == 0 && cta.NativeUrl == "" {
				if link := webLink(cta.ActionUrl); link != "" {
					address = link
					break
				}
			}
		}
		if address == "" || seen[address] {
			continue
		}
		seen[address] = true
		description := row.DescriptionText
		if description == "" {
			description = row.SubtitleText
		}
		preview := productLinkPreview{URL: address, Title: displayText(row.TitleText, 256), Description: displayText(description, 1024)}
		for _, image := range []string{row.PreviewUrl, row.ImageUrl, row.PreviewUrlFallback, row.ImageUrlFallback} {
			if len(thumbs) < remaining && safeMediaURL(image) {
				preview.ThumbnailKey = fmt.Sprintf("link-preview:%d", row.AttachmentIndex)
				if row.AttachmentFbid != "" && len(row.AttachmentFbid) <= 100 {
					preview.ThumbnailKey = "link-preview:" + row.AttachmentFbid
				}
				for _, existing := range thumbs {
					if existing.SourceKey == preview.ThumbnailKey {
						preview.ThumbnailKey = ""
						break
					}
				}
				if preview.ThumbnailKey != "" {
					thumbs = append(thumbs, productAttachment{SourceKey: preview.ThumbnailKey, Name: "Ảnh xem trước", Kind: "image", Descriptor: map[string]any{"type": "url", "url": image}})
				}
				break
			}
		}
		previews = append(previews, preview)
	}
	return previews, thumbs
}

func encryptedLinkPreview(rawURL, title, description string, images []*waCommon.SubProtocol) (productLinkPreview, []productAttachment) {
	preview := productLinkPreview{URL: webLink(rawURL), Title: displayText(title, 256), Description: displayText(description, 1024)}
	if preview.URL == "" {
		return preview, nil
	}
	for _, raw := range images {
		if raw == nil || (raw.GetVersion() != 1 && raw.GetVersion() != 2) {
			continue
		}
		image, err := armadilloutil.Unmarshal(&waMediaTransport.ImageTransport{}, raw, raw.GetVersion())
		if err != nil {
			continue
		}
		transport := image.GetIntegral().GetTransport()
		if transport.GetIntegral().GetDirectPath() == "" || transport.GetAncillary().GetFileLength() > maxMediaBytes {
			continue
		}
		preview.ThumbnailKey = "link-preview:0"
		return preview, []productAttachment{{SourceKey: preview.ThumbnailKey, Name: "Ảnh xem trước", Kind: "image",
			Descriptor: map[string]any{"type": "encrypted", "transport": downloadTransport(transport), "mediaType": string(whatsmeow.MediaImage)}}}
	}
	return preview, nil
}

var callClock = regexp.MustCompile(`^\d{1,4}:[0-5]\d(?::[0-5]\d)?$`)

func messengerCallDuration(card *waArmadilloXMA.ExtendedContentMessage) string {
	raw := card.GetXmaDataclass()
	var data struct {
		Content struct {
			Template struct {
				Seconds int64 `json:"call_duration_sec"`
			} `json:"custom_template_data"`
		} `json:"content"`
	}
	if len(raw) <= 65536 && json.Unmarshal([]byte(raw), &data) == nil {
		seconds := data.Content.Template.Seconds
		if seconds >= 3600 {
			return fmt.Sprintf("%d:%02d:%02d", seconds/3600, seconds/60%60, seconds%60)
		}
		if seconds > 0 {
			return fmt.Sprintf("%d:%02d", seconds/60, seconds%60)
		}
	}
	for _, detail := range []string{card.GetSubtitleText(), card.GetMessageText(), card.GetTitleText()} {
		if detail = strings.TrimSpace(detail); callClock.MatchString(detail) {
			return detail
		}
	}
	return ""
}

func messengerCall(card *waArmadilloXMA.ExtendedContentMessage) string {
	var label string
	switch card.GetTargetType() {
	case waArmadilloXMA.ExtendedContentMessage_RTC_AUDIO_CALL, waArmadilloXMA.ExtendedContentMessage_RTC_GROUP_AUDIO_CALL:
		label = "Cuộc gọi thoại"
	case waArmadilloXMA.ExtendedContentMessage_RTC_VIDEO_CALL, waArmadilloXMA.ExtendedContentMessage_RTC_GROUP_VIDEO_CALL:
		label = "Cuộc gọi video"
	case waArmadilloXMA.ExtendedContentMessage_RTC_MISSED_AUDIO_CALL, waArmadilloXMA.ExtendedContentMessage_RTC_MISSED_GROUP_AUDIO_CALL:
		return "Cuộc gọi thoại nhỡ"
	case waArmadilloXMA.ExtendedContentMessage_RTC_MISSED_VIDEO_CALL, waArmadilloXMA.ExtendedContentMessage_RTC_MISSED_GROUP_VIDEO_CALL:
		return "Cuộc gọi video nhỡ"
	case waArmadilloXMA.ExtendedContentMessage_RTC_ONGOING_AUDIO_CALL:
		return "Cuộc gọi thoại đang diễn ra"
	case waArmadilloXMA.ExtendedContentMessage_RTC_ONGOING_VIDEO_CALL:
		return "Cuộc gọi video đang diễn ra"
	default:
		return ""
	}
	if duration := messengerCallDuration(card); duration != "" {
		return "Gọi " + strings.TrimPrefix(label, "Cuộc gọi ") + " " + duration
	}
	detail := displayText(card.GetSubtitleText(), 256)
	if detail == "" {
		detail = displayText(card.GetTitleText(), 256)
	}
	if detail != "" && !strings.EqualFold(label, detail) {
		return label + " · " + detail
	}
	return label
}

func encryptedCard(content *waArmadilloApplication.Armadillo_Content) (body, kind string, previews []productLinkPreview, attachments []productAttachment) {
	card := content.GetExtendedContentMessage()
	if body = messengerCall(card); body != "" {
		return body, "call", nil, nil
	}
	switch card.GetTargetType() {
	case waArmadilloXMA.ExtendedContentMessage_MSG_EXTERNAL_LINK_SHARE,
		waArmadilloXMA.ExtendedContentMessage_MSG_RECEIVER_FETCH,
		waArmadilloXMA.ExtendedContentMessage_FB_FEED_SHARE,
		waArmadilloXMA.ExtendedContentMessage_FB_EVENT:
	default:
		return "", "", nil, nil
	}
	images := card.GetPreviews()
	if image := card.GetHeaderImage(); image != nil {
		images = append(append([]*waCommon.SubProtocol(nil), images...), image)
	}
	for _, cta := range card.GetCtas() {
		for _, address := range []string{cta.GetNativeURL(), cta.GetActionURL()} {
			preview, thumbs := encryptedLinkPreview(address, card.GetTitleText(), card.GetSubtitleText(), images)
			if preview.URL == "" {
				continue
			}
			body = displayText(card.GetMessageText(), 8000)
			if body == "" {
				body = preview.URL
			}
			return body, "text", []productLinkPreview{preview}, thumbs
		}
	}
	return "", "", nil, nil
}

func messengerAdminText(payload []byte, actor string, name func(string) string) string {
	var event waArmadilloMiTransportAdminMessage.MiTransportAdminMessage
	if len(payload) == 0 || len(payload) > 65536 || proto.Unmarshal(payload, &event) != nil {
		return ""
	}
	theme := func(value string) string {
		if value = displayText(value, 256); value != "" {
			return actor + " đã đổi chủ đề thành “" + value + "”."
		}
		return actor + " đã cập nhật chủ đề cuộc trò chuyện."
	}
	nickname := func(target, value string) string {
		person := name(target)
		if value = displayText(value, 256); value != "" {
			return actor + " đã đặt biệt danh cho " + person + " là “" + value + "”."
		}
		return actor + " đã xóa biệt danh của " + person + "."
	}
	switch {
	case event.GetChatThemeChanged() != nil:
		return theme(event.GetChatThemeChanged().GetThemeName())
	case event.GetXmatThemeColor() != nil:
		themeName := event.GetXmatThemeColor().GetThemeNameWithSubtitle()
		if themeName == "" {
			themeName = event.GetXmatThemeColor().GetAccessibilityLabel()
		}
		return theme(themeName)
	case event.GetNicknameChanged() != nil:
		change := event.GetNicknameChanged()
		return nickname(change.GetTargetUserID(), change.GetNickname())
	case event.GetXmatThreadNickname() != nil:
		change := event.GetXmatThreadNickname()
		return nickname(fmt.Sprint(change.GetParticipantID()), change.GetNickname())
	case event.GetGroupNameChanged() != nil:
		if name := displayText(event.GetGroupNameChanged().GetGroupName(), 256); name != "" {
			return actor + " đã đổi tên nhóm thành “" + name + "”."
		}
	case event.GetMessagePinned() != nil:
		switch event.GetMessagePinned().GetAction() {
		case waArmadilloMiTransportAdminMessage.MiTransportAdminMessage_MessagePinned_PINNED:
			return actor + " đã ghim một tin nhắn."
		case waArmadilloMiTransportAdminMessage.MiTransportAdminMessage_MessagePinned_UNPINNED:
			return actor + " đã bỏ ghim một tin nhắn."
		}
	}
	return ""
}
