package main

import (
	"context"
	"encoding/json"
	"go.mau.fi/mautrix-meta/pkg/messagix/table"
	"go.mau.fi/whatsmeow/proto/waCommon"
	"go.mau.fi/whatsmeow/proto/waConsumerApplication"
	waTypes "go.mau.fi/whatsmeow/types"
	"google.golang.org/protobuf/proto"
	"strconv"
	"testing"
	"time"
)

func TestProductMessageIDUsesFacebookEpochFormatAndIsStable(t *testing.T) {
	const id = "b6d058ee-71c5-42b4-af23-400793b74410"
	const timestamp = int64(1793772000123)
	first, e := productMessageID(id, timestamp)
	if e != nil {
		t.Fatal(e)
	}
	second, _ := productMessageID(id, timestamp)
	if first != second {
		t.Fatal("id changed")
	}
	numeric, e := strconv.ParseInt(string(first), 10, 64)
	if e != nil || numeric>>22 != timestamp {
		t.Fatal("invalid Facebook ID layout")
	}
	for _, timestamp := range []int64{0, -1, 2199023255552} {
		if _, e := productMessageID(id, timestamp); e == nil {
			t.Fatal("unsafe timestamp accepted")
		}
	}
	if _, e := productMessageID("invalid", timestamp); e == nil {
		t.Fatal("invalid operation ID accepted")
	}
}
func TestProductAcknowledgedOwnMutationUsesCanonicalTargetAndActor(t *testing.T) {
	called := false
	h := richTestHost(t, func(frame map[string]any) {
		called = true
		if frame["kind"] != "patches" {
			t.Fatal("wrong frame")
		}
		patch := frame["patches"].([]productPatch)[0]
		if patch.Thread != "42@msgr" || patch.Source != "target" || patch.Actor != "99@msgr" || !patch.Mine || patch.Body != "👍" {
			t.Fatal("wrong own patch routing")
		}
	})
	h.catalog.selfID = 99
	h.acceptedOwnPatch(productCommand{Thread: "42@msgr", ThreadKind: "user", TargetMessageID: "target", Operation: "reaction", Body: "👍"}, true, 200)
	if !called {
		t.Fatal("missing acknowledged update")
	}
}
func TestProductPlainStickerKeepsStickerTypeAndPrivateResourceID(t *testing.T) {
	called := false
	h := richTestHost(t, func(frame map[string]any) {
		called = true
		row := frame["messages"].([]map[string]any)[0]
		base := row["message"].(map[string]any)
		if base["contentType"] != "sticker" {
			t.Fatal("sticker downgraded to image")
		}
		context := row["context"].(map[string]any)
		if context["stickerId"] != int64(123) {
			t.Fatal("missing sticker resource")
		}
		if _, exists := base["stickerId"]; exists {
			t.Fatal("private resource exposed in base")
		}
	})
	h.catalog.threads[42] = conversation{ID: 42, JID: 91, Type: table.ONE_TO_ONE, Name: "Synthetic"}
	h.open(&table.LSTable{LSInsertMessage: []*table.LSInsertMessage{{ThreadKey: 42, MessageId: "sticker-message", TimestampMs: 100, SenderId: 91}}, LSInsertStickerAttachment: []*table.LSInsertStickerAttachment{{ThreadKey: 42, MessageId: "sticker-message", TargetId: 123, AttachmentFbid: "asset", ImageUrl: "https://a.fbcdn.net/sticker", ImageUrlMimeType: "image/png"}}}, false)
	if !called {
		t.Fatal("missing sticker")
	}
}

func richTestHost(t *testing.T, check func(map[string]any)) *productHost {
	h := &productHost{ctx: context.Background(), catalog: newCatalog()}
	h.writer = func(frame map[string]any) {
		check(frame)
		if ack, ok := h.acks.Load(frame["id"]); ok {
			close(ack.(chan struct{}))
		}
	}
	return h
}
func TestProductRichReactionDoesNotCreateTimelineMessage(t *testing.T) {
	called := false
	h := richTestHost(t, func(frame map[string]any) {
		called = true
		if frame["kind"] != "patches" {
			t.Fatal("reaction entered timeline")
		}
		rows := frame["patches"].([]productPatch)
		if rows[0].Source != "target" || rows[0].Body != "👍" || rows[0].ActorName != "Thành viên" {
			t.Fatal("wrong reaction")
		}
	})
	h.encryptedContent(waTypes.NewJID("42", waTypes.MessengerServer), "reaction", "Synthetic", time.Now().UnixMilli(), false, false, "91@msgr", &waConsumerApplication.ConsumerApplication_Content{Content: &waConsumerApplication.ConsumerApplication_Content_ReactionMessage{ReactionMessage: &waConsumerApplication.ConsumerApplication_ReactionMessage{Key: &waCommon.MessageKey{ID: proto.String("target")}, Text: proto.String("👍")}}}, "")
	if !called {
		t.Fatal("missing patch")
	}
}
func TestProductOpenAttachmentsDeduplicateAndRejectExternalHosts(t *testing.T) {
	rows := &table.LSTable{LSInsertAttachment: []*table.LSInsertAttachment{{MessageId: "m", AttachmentFbid: "one", Filename: "photo.png", PlayableUrl: "https://a.fbcdn.net/photo", AttachmentMimeType: "image/png"}, {MessageId: "m", AttachmentFbid: "one", PlayableUrl: "https://a.fbcdn.net/photo"}, {MessageId: "m", AttachmentFbid: "two", PlayableUrl: "https://evil.org/private"}}}
	attachments := openAttachments(rows, "m", 0)
	if len(attachments) != 1 || attachments[0].Kind != "image" {
		t.Fatal("wrong attachments")
	}
	h := richTestHost(t, func(frame map[string]any) {
		row := frame["messages"].([]map[string]any)[0]
		base, _ := json.Marshal(row["message"])
		if string(base) == "" {
			t.Fatal("empty base")
		}
		var value map[string]any
		_ = json.Unmarshal(base, &value)
		if _, found := value["descriptor"]; found {
			t.Fatal("private metadata in message")
		}
	})
	h.richMessage("thread", "m", "user", "Synthetic", "[Hình ảnh]", "image", 100, false, false, "Peer", map[string]any{}, attachments, "")
}
