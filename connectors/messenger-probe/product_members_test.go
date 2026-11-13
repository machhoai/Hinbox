package main

import (
	"testing"

	"go.mau.fi/mautrix-meta/pkg/messagix/lightspeed"
	"go.mau.fi/mautrix-meta/pkg/messagix/table"
)

func TestProductMemberRowsKeepThreadScopeAndDistinguishMissingNickname(t *testing.T) {
	host := productHost{catalog: newCatalog()}
	host.catalog.contacts[5] = "Original"
	host.catalog.threads[10] = conversation{Type: table.GROUP_THREAD}
	host.catalog.threads[20] = conversation{Type: table.GROUP_THREAD}
	host.catalog.threads[30] = conversation{Type: table.ENCRYPTED_OVER_WA_ONE_TO_ONE, JID: 50}
	data := &table.LSTable{
		LSRemoveParticipantFromThread: []*table.LSRemoveParticipantFromThread{
			{ThreadKey: 10, ParticipantId: 6},
		},
	}
	decoder := lightspeed.NewLightSpeedDecoder(lightspeed.DependencyMap{"member": "LSAddParticipantIdToGroupThread"}, data)
	for _, row := range [][]any{
		{int64(10), int64(5), nil, nil, nil, "Group nickname"},
		{int64(20), int64(5), nil, nil, nil, nil},
		{int64(30), int64(5), nil, nil, nil, "Encrypted nickname"},
		{int64(10), int64(5), nil, nil, nil, ""},
	} {
		decoder.Decode(append([]any{float64(lightspeed.CALL_STORED_PROCEDURE), "member"}, row...))
	}
	rows := host.memberRows(data)
	if len(rows) != 5 || rows[0].ThreadID != "10" || rows[0].SourceID != "5" ||
		rows[0].Name != "Original" || rows[0].Nickname == nil || *rows[0].Nickname != "Group nickname" ||
		rows[1].ThreadID != "20" || rows[1].Nickname != nil ||
		rows[2].ThreadID != "50@msgr" || rows[2].Nickname == nil || *rows[2].Nickname != "Encrypted nickname" ||
		rows[4].ThreadID != "10" || rows[4].SourceID != "6" || !rows[4].Removed {
		t.Fatal("invalid member updates")
	}
	if _, preservesPresence := any(data.LSAddParticipantIdToGroupThread[3].Nickname).(*string); preservesPresence &&
		(rows[3].Nickname == nil || *rows[3].Nickname != "") {
		t.Fatal("an explicit nickname removal was lost")
	}
}
