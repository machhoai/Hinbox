package main

import (
	"context"
	"time"

	"go.mau.fi/mautrix-meta/pkg/messagix"
	"go.mau.fi/mautrix-meta/pkg/messagix/table"
)

type muteProbeRow struct {
	kind    table.ThreadType
	expires int64
}

type muteProbeCounts struct {
	Observed int `json:"observed"`
	Timed    int `json:"timed"`
	Forever  int `json:"forever"`
}

func observeMuteRows(threads map[int64]muteProbeRow, data *table.LSTable) {
	if data == nil {
		return
	}
	for _, row := range data.LSDeleteThenInsertThread {
		threads[row.ThreadKey] = muteProbeRow{row.ThreadType, row.MuteExpireTimeMs}
	}
	for _, row := range data.LSUpdateOrInsertThread {
		threads[row.ThreadKey] = muteProbeRow{row.ThreadType, row.MuteExpireTimeMs}
	}
}

func muteProbeSummary(threads map[int64]muteProbeRow, nowMS int64) map[string]muteProbeCounts {
	labels := map[table.ThreadType]string{
		table.ONE_TO_ONE: "ordinaryUser", table.GROUP_THREAD: "ordinaryGroup",
		table.ENCRYPTED_OVER_WA_ONE_TO_ONE: "encryptedUser", table.ENCRYPTED_OVER_WA_GROUP: "encryptedGroup",
	}
	counts := make(map[string]muteProbeCounts)
	for _, row := range threads {
		label := labels[row.kind]
		if label == "" {
			label = "other"
		}
		count := counts[label]
		count.Observed++
		if row.expires < 0 {
			count.Forever++
		} else if row.expires > nowMS {
			count.Timed++
		}
		counts[label] = count
	}
	return counts
}

func probeMute(ctx context.Context, client *messagix.Client, bootstrap *table.LSTable) {
	threads := make(map[int64]muteProbeRow)
	observeMuteRows(threads, bootstrap)
	emit(map[string]any{"stage": "bootstrap", "threads": muteProbeSummary(threads, time.Now().UnixMilli())})
	ctx, cancel := context.WithTimeout(ctx, 45*time.Second)
	defer cancel()
	defer client.Disconnect()
	updates := mailboxUpdates(client)
	if client.Connect(ctx) != nil || client.WaitUntilCanSendMessages(ctx, 12*time.Second) != nil {
		emit(map[string]string{"stage": "socket_unavailable"})
		return
	}
	emit(map[string]string{"stage": "watching"})
	for {
		select {
		case data := <-updates:
			observeMuteRows(threads, data)
			for _, change := range data.LSUpdateThreadMuteSetting {
				row, known := threads[change.ThreadKey]
				if known {
					row.expires = change.MuteExpireTimeMS
					threads[change.ThreadKey] = row
				}
				state := "inactive"
				if change.MuteExpireTimeMS < 0 {
					state = "forever"
				} else if change.MuteExpireTimeMS > time.Now().UnixMilli() {
					state = "timed"
				}
				emit(map[string]any{"stage": "mute_update", "knownThread": known, "state": state})
			}
		case <-ctx.Done():
			emit(map[string]any{"stage": "finished", "threads": muteProbeSummary(threads, time.Now().UnixMilli())})
			return
		}
	}
}
