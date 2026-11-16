package main

import (
	"encoding/json"
	"reflect"
	"testing"
	"unicode/utf16"

	"go.mau.fi/mautrix-meta/pkg/messagix/socket"
	"go.mau.fi/mautrix-meta/pkg/messagix/table"
	"go.mau.fi/whatsmeow/proto/waCommon"
	"google.golang.org/protobuf/proto"
)

func TestProductMessengerMentionsMapToTheCorrectTransport(t *testing.T) {
	const body = "😀 @Ánh🚀 @An @Mọi người"
	people := []productMention{{"101", 3, 6}, {"102", 10, 3}}
	all := append(append([]productMention(nil), people...), productMention{"-1", 14, 10})
	web, ok := webTextMentions(body, all, 200, 999)
	if !ok || web == nil || web.MentionIDs != "101,102,200" || web.MentionTypes != "p,p,t" {
		t.Fatalf("unexpected Messenger payload: %+v", web)
	}
	if got := webReceivedMentions(body, *web, 200); !reflect.DeepEqual(got, all) {
		t.Fatalf("web mentions changed: %+v", got)
	}
	if got := webReceivedMentions(body, *web, 201); !reflect.DeepEqual(got, people) {
		t.Fatalf("an everyone mention for a different thread was accepted: %+v", got)
	}
	if _, ok := webTextMentions(body, people, 200, 101); ok {
		t.Fatal("self mention accepted")
	}
	encrypted, ok := encryptedTextMentions(body, people, 999)
	if !ok || encrypted.GetText() != "😀 @101@msgr @102@msgr @Mọi người" || len(encrypted.GetMentionedJID()) != 2 {
		t.Fatalf("unexpected encrypted payload: %v", encrypted)
	}
	wantEncrypted := []productMention{{"101", 3, 9}, {"102", 13, 9}}
	if got := encryptedReceivedMentions(encrypted); !reflect.DeepEqual(got, wantEncrypted) {
		t.Fatalf("encrypted mentions changed: %+v", got)
	}
	if _, ok := encryptedTextMentions(body, all, 999); ok {
		t.Fatal("encrypted everyone send accepted without a verified contract")
	}
}

func TestMessengerMentionDataSurvivesTaskAndHistoryShapes(t *testing.T) {
	const body = "😀 @Ánh🚀 @An @Mọi người"
	fixture := socket.Mentions{
		{ID: 101, Offset: 3, Length: 6, Type: socket.MentionTypePerson},
		{ID: 102, Offset: 10, Length: 3, Type: socket.MentionTypePerson},
		{ID: 200, Offset: 14, Length: 10, Type: socket.MentionTypeThread},
	}
	data := fixture.ToData()
	wire, err := json.Marshal(socket.SendMessageTask{Text: body, MentionData: data})
	if err != nil {
		t.Fatal(err)
	}
	var task struct {
		MentionData *socket.MentionData `json:"mention_data"`
	}
	if err := json.Unmarshal(wire, &task); err != nil {
		t.Fatal(err)
	}
	if task.MentionData == nil || *task.MentionData != *data {
		t.Fatal("mention columns changed during task serialization")
	}
	history := (&table.LSUpsertMessage{
		Text: body, MentionIds: data.MentionIDs, MentionOffsets: data.MentionOffsets,
		MentionLengths: data.MentionLengths, MentionTypes: data.MentionTypes,
	}).ToInsert()
	received, err := (&socket.MentionData{
		MentionIDs: history.MentionIds, MentionOffsets: history.MentionOffsets,
		MentionLengths: history.MentionLengths, MentionTypes: history.MentionTypes,
	}).Parse()
	if err != nil || len(received) != len(fixture) {
		t.Fatalf("invalid mention round trip: %v", err)
	}
	units := utf16.Encode([]rune(history.Text))
	labels := []string{"@Ánh🚀", "@An", "@Mọi người"}
	for index, row := range received {
		if row != fixture[index] {
			t.Fatalf("mention %d changed: %+v", index, row)
		}
		if got := string(utf16.Decode(units[row.Offset : row.Offset+row.Length])); got != labels[index] {
			t.Fatalf("mention %d points to %q, want %q", index, got, labels[index])
		}
	}
}

func TestMessengerEncryptedMentionFieldsSurviveProtobuf(t *testing.T) {
	message := &waCommon.MessageText{
		Text:         proto.String("😀 @101@msgr @102@msgr @everyone"),
		MentionedJID: []string{"101@msgr", "102@msgr"},
		Commands: []*waCommon.Command{{
			CommandType: waCommon.Command_EVERYONE.Enum(),
			Offset:      proto.Uint32(23), Length: proto.Uint32(9),
		}},
		Mentions: []*waCommon.Mention{{
			MentionedJID: proto.String("101@msgr"),
			Offset:       proto.Uint32(3), Length: proto.Uint32(9),
		}},
	}
	encoded, err := proto.Marshal(message)
	if err != nil {
		t.Fatal(err)
	}
	var decoded waCommon.MessageText
	if err := proto.Unmarshal(encoded, &decoded); err != nil {
		t.Fatal(err)
	}
	if !proto.Equal(message, &decoded) {
		t.Fatal("encrypted text mention fields changed during protobuf round trip")
	}
}
