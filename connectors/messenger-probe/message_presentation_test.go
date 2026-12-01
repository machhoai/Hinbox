package main

import (
	"strings"
	"testing"

	"go.mau.fi/mautrix-meta/pkg/messagix/table"
	"go.mau.fi/whatsmeow/proto/armadilloutil"
	"go.mau.fi/whatsmeow/proto/waArmadilloApplication"
	admin "go.mau.fi/whatsmeow/proto/waArmadilloMiTransportAdminMessage"
	"go.mau.fi/whatsmeow/proto/waArmadilloXMA"
	"go.mau.fi/whatsmeow/proto/waCommon"
	"go.mau.fi/whatsmeow/proto/waMediaTransport"
	"google.golang.org/protobuf/proto"
)

func TestOpenLinkPreviewScopesCTAAndThumbnail(t *testing.T) {
	data := &table.LSTable{
		LSInsertXmaAttachment: []*table.LSInsertXmaAttachment{{
			ThreadKey: 1, MessageId: "message", AttachmentFbid: "preview",
			TitleText: "Bài viết", PreviewUrl: "https://scontent.fbcdn.net/preview.jpg",
		}},
		LSInsertAttachmentCta: []*table.LSInsertAttachmentCta{{
			ThreadKey: 2, MessageId: "message", AttachmentFbid: "preview",
			Type_: "xma_web_url", ActionUrl: "https://example.org/wrong-thread",
		}, {
			ThreadKey: 1, MessageId: "message", AttachmentFbid: "preview",
			Type_: "xma_web_url", ActionUrl: "https://l.facebook.com/l.php?u=https%3A%2F%2Fexample.org%2Fstory",
		}},
	}
	previews, thumbs := indexWebPreviews(data)[webMessageKey{1, "message"}].previews(20)
	if len(previews) != 1 || len(thumbs) != 1 || previews[0].URL != "https://example.org/story" || previews[0].ThumbnailKey != thumbs[0].SourceKey {
		t.Fatalf("unexpected preview: %+v %+v", previews, thumbs)
	}
	if webLink("javascript:alert(1)") != "" || webLink("https://user@example.org") != "" {
		t.Fatal("unusable link accepted")
	}
}

func TestEncryptedCardsAndAdminMessages(t *testing.T) {
	for _, item := range []struct {
		kind   waArmadilloXMA.ExtendedContentMessage_ExtendedContentType
		detail string
		want   string
	}{
		{waArmadilloXMA.ExtendedContentMessage_RTC_MISSED_GROUP_AUDIO_CALL, "", "Cuộc gọi thoại nhỡ"},
		{waArmadilloXMA.ExtendedContentMessage_RTC_VIDEO_CALL, "3 phút 22 giây", "Cuộc gọi video · 3 phút 22 giây"},
	} {
		card := &waArmadilloApplication.Armadillo_Content{Content: &waArmadilloApplication.Armadillo_Content_ExtendedContentMessage{
			ExtendedContentMessage: &waArmadilloXMA.ExtendedContentMessage{TargetType: &item.kind, SubtitleText: proto.String(item.detail)},
		}}
		body, kind, _, _ := encryptedCard(card)
		if kind != "call" || body != item.want {
			t.Fatalf("unexpected call record %q %q", kind, body)
		}
	}
	voice := waArmadilloXMA.ExtendedContentMessage_RTC_AUDIO_CALL
	call := &waArmadilloXMA.ExtendedContentMessage{TargetType: &voice,
		XmaDataclass: proto.String(`{"content":{"custom_template_data":{"call_duration_sec":14}}}`),
	}
	if body := messengerCall(call); body != "Gọi thoại 0:14" {
		t.Fatalf("expected provider duration with call type, got %q", body)
	}
	image, err := armadilloutil.Marshal(&waMediaTransport.ImageTransport{
		Integral: &waMediaTransport.ImageTransport_Integral{Transport: &waMediaTransport.WAMediaTransport{
			Integral: &waMediaTransport.WAMediaTransport_Integral{DirectPath: proto.String("/thumbnail")},
		}},
	}, 2)
	if err != nil {
		t.Fatal(err)
	}
	link, thumbs := encryptedLinkPreview("https://example.org/story", "Bài viết", "", []*waCommon.SubProtocol{image})
	if len(thumbs) != 1 || thumbs[0].SourceKey != link.ThumbnailKey {
		t.Fatalf("preview thumbnail missing: %+v", link)
	}
	shared := waArmadilloXMA.ExtendedContentMessage_MSG_RECEIVER_FETCH
	sharedCard := &waArmadilloApplication.Armadillo_Content{Content: &waArmadilloApplication.Armadillo_Content_ExtendedContentMessage{
		ExtendedContentMessage: &waArmadilloXMA.ExtendedContentMessage{
			TargetType: &shared,
			TitleText:  proto.String("Bài viết được chia sẻ"),
			Ctas:       []*waArmadilloXMA.ExtendedContentMessage_CTA{{NativeURL: proto.String("https://example.org/share")}},
		},
	}}
	if body, kind, previews, images := encryptedCard(sharedCard); body != "https://example.org/share" || kind != "text" ||
		len(previews) != 1 || previews[0].Title != "Bài viết được chia sẻ" || len(images) != 0 {
		t.Fatalf("shared post not rendered: %q %q %+v", body, kind, previews)
	}
	theme := &admin.MiTransportAdminMessage{Content: &admin.MiTransportAdminMessage_ChatThemeChanged_{
		ChatThemeChanged: &admin.MiTransportAdminMessage_ChatThemeChanged{ThemeName: proto.String("The Odyssey")},
	}}
	name := func(string) string { return "An" }
	payload, _ := proto.Marshal(theme)
	if text := messengerAdminText(payload, "Bạn", name); !strings.Contains(text, "The Odyssey") {
		t.Fatalf("theme name missing: %q", text)
	}
	nickname := &admin.MiTransportAdminMessage{Content: &admin.MiTransportAdminMessage_NicknameChanged_{
		NicknameChanged: &admin.MiTransportAdminMessage_NicknameChanged{TargetUserID: proto.String("7")},
	}}
	payload, _ = proto.Marshal(nickname)
	if text := messengerAdminText(payload, "Bạn", name); text != "Bạn đã xóa biệt danh của An." {
		t.Fatalf("nickname removal missing: %q", text)
	}
}
