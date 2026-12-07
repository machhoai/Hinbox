package main

import (
	"encoding/json"
	"testing"

	"go.mau.fi/mautrix-meta/pkg/messagix/lightspeed"
	"go.mau.fi/mautrix-meta/pkg/messagix/socket"
	"go.mau.fi/mautrix-meta/pkg/messagix/table"
)

func TestMessengerMuteEventDecodesExactThreadAndExpiry(t *testing.T) {
	const procedure = "updateThreadMuteSetting"
	var rows table.LSTable
	decoder := lightspeed.NewLightSpeedDecoder(table.SPToDepMap([]string{procedure}), &rows)
	decoder.Decode([]any{
		float64(lightspeed.CALL_STORED_PROCEDURE), procedure,
		[]any{float64(lightspeed.I64_FROM_STRING), "9007199254740993"},
		[]any{float64(lightspeed.I64_FROM_STRING), "1700003600000"},
	})
	if len(rows.LSUpdateThreadMuteSetting) != 1 {
		t.Fatalf("expected one mute update, got %d", len(rows.LSUpdateThreadMuteSetting))
	}
	update := rows.LSUpdateThreadMuteSetting[0]
	if update.ThreadKey != 9007199254740993 || update.MuteExpireTimeMS != 1700003600000 {
		t.Fatalf("unexpected mute update: %+v", update)
	}
}

func TestMessengerMuteTaskPayload(t *testing.T) {
	for _, tc := range []struct {
		name    string
		expires int64
		want    string
	}{
		{"timed", 1700003600000, `{"thread_key":9007199254740993,"mailbox_type":0,"mute_expire_time_ms":1700003600000,"sync_group":1}`},
		{"forever", -1, `{"thread_key":9007199254740993,"mailbox_type":0,"mute_expire_time_ms":-1,"sync_group":1}`},
		{"unmuted", 0, `{"thread_key":9007199254740993,"mailbox_type":0,"mute_expire_time_ms":0,"sync_group":1}`},
	} {
		t.Run(tc.name, func(t *testing.T) {
			task := socket.MuteThreadTask{ThreadKey: 9007199254740993, MuteExpireTimeMS: tc.expires, SyncGroup: 1}
			payload, queue := task.Create()
			encoded, err := json.Marshal(payload)
			if err != nil || string(encoded) != tc.want || queue != "9007199254740993" || task.GetLabel() != "144" {
				t.Fatalf("unexpected mute task: %s, queue %q, error %v", encoded, queue, err)
			}
		})
	}
}

func TestMessengerMuteProbeCountsByConversationType(t *testing.T) {
	threads := make(map[int64]muteProbeRow)
	observeMuteRows(threads, &table.LSTable{
		LSDeleteThenInsertThread: []*table.LSDeleteThenInsertThread{
			{ThreadKey: 1, ThreadType: table.ONE_TO_ONE, MuteExpireTimeMs: -1},
			{ThreadKey: 2, ThreadType: table.GROUP_THREAD, MuteExpireTimeMs: 101},
		},
		LSUpdateOrInsertThread: []*table.LSUpdateOrInsertThread{
			{ThreadKey: 3, ThreadType: table.ENCRYPTED_OVER_WA_ONE_TO_ONE, MuteExpireTimeMs: 100},
			{ThreadKey: 4, ThreadType: table.ENCRYPTED_OVER_WA_GROUP, MuteExpireTimeMs: 99},
		},
	})
	got := muteProbeSummary(threads, 100)
	for kind, want := range map[string]muteProbeCounts{
		"ordinaryUser": {Observed: 1, Forever: 1}, "ordinaryGroup": {Observed: 1, Timed: 1},
		"encryptedUser": {Observed: 1}, "encryptedGroup": {Observed: 1},
	} {
		if got[kind] != want {
			t.Errorf("%s: got %+v, want %+v", kind, got[kind], want)
		}
	}
}

func TestMuteUsesTheMappedWebThreadKeyForEncryptedConversations(t *testing.T) {
	host := productHost{catalog: newCatalog()}
	host.catalog.threads[42] = conversation{ID: 42, Type: table.ONE_TO_ONE}
	host.catalog.threads[6001] = conversation{ID: 6001, JID: 42, Type: table.ENCRYPTED_OVER_WA_ONE_TO_ONE}
	if key, group := host.muteThreadRoute(productCommand{Thread: "42", ThreadKind: "user"}); key != 42 || group != 1 {
		t.Fatalf("ordinary route: got key %d, group %d", key, group)
	}
	encrypted := productCommand{Thread: "42@msgr", ThreadKind: "user"}
	if key, group := host.muteThreadRoute(encrypted); key != 6001 || group != 95 {
		t.Fatalf("encrypted route: got key %d, group %d", key, group)
	}
	host.catalog.threads[6002] = conversation{ID: 6002, JID: 42, Type: table.ENCRYPTED_OVER_WA_ONE_TO_ONE}
	if key, group := host.muteThreadRoute(encrypted); key != 0 || group != 0 {
		t.Fatalf("ambiguous encrypted route: got key %d, group %d", key, group)
	}
}
