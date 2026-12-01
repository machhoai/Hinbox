package main

import (
	"context"
	"time"

	"go.mau.fi/mautrix-meta/pkg/messagix"
	"go.mau.fi/mautrix-meta/pkg/messagix/table"
)

type themeThread struct {
	kind table.ThreadType
	id   int64
}

type themeProbe struct {
	threads   map[int64]themeThread
	themes    map[int64]bool
	gradients map[int64]bool
	changes   []*table.LSUpdateThreadTheme
}

func newThemeProbe() *themeProbe {
	return &themeProbe{
		threads:   make(map[int64]themeThread),
		themes:    make(map[int64]bool),
		gradients: make(map[int64]bool),
	}
}

func (p *themeProbe) observe(data *table.LSTable) {
	if data == nil {
		return
	}
	for _, row := range data.LSDeleteThenInsertThread {
		p.threads[row.ThreadKey] = themeThread{row.ThreadType, row.ThemeFbid}
	}
	for _, row := range data.LSUpdateOrInsertThread {
		p.threads[row.ThreadKey] = themeThread{row.ThreadType, row.ThemeFbid}
	}
	for _, row := range data.LSUpsertTheme {
		if row.Fbid > 0 {
			p.themes[row.Fbid] = p.themes[row.Fbid] || safeMediaURL(row.BackgroundUrl)
		}
	}
	for _, row := range data.LSUpsertGradientColor {
		if row.ThemeFbid > 0 {
			p.gradients[row.ThemeFbid] = true
		}
	}
	p.changes = append(p.changes, data.LSUpdateThreadTheme...)
}

type themeThreadCounts struct {
	Observed   int `json:"observed"`
	ThemeID    int `json:"themeId"`
	Definition int `json:"definition"`
	Background int `json:"background"`
	Gradient   int `json:"gradient"`
}

func (p *themeProbe) report(stage string) {
	counts := make(map[string]*themeThreadCounts)
	for _, row := range p.threads {
		var kind string
		switch row.kind {
		case table.ONE_TO_ONE:
			kind = "ordinaryUser"
		case table.GROUP_THREAD:
			kind = "ordinaryGroup"
		case table.ENCRYPTED_OVER_WA_ONE_TO_ONE:
			kind = "encryptedUser"
		case table.ENCRYPTED_OVER_WA_GROUP:
			kind = "encryptedGroup"
		default:
			continue
		}
		count := counts[kind]
		if count == nil {
			count = &themeThreadCounts{}
			counts[kind] = count
		}
		count.Observed++
		if row.id <= 0 {
			continue
		}
		count.ThemeID++
		if background, known := p.themes[row.id]; known {
			count.Definition++
			if background {
				count.Background++
			}
		}
		if p.gradients[row.id] {
			count.Gradient++
		}
	}
	firstMatches, secondMatches := 0, 0
	for _, change := range p.changes {
		if row, ok := p.threads[change.ThreadKey]; ok && row.id > 0 {
			if row.id == change.Unknown1 {
				firstMatches++
			}
			if row.id == change.Unknown2 {
				secondMatches++
			}
		}
	}
	emit(map[string]any{
		"stage": stage, "threads": counts, "definitions": len(p.themes),
		"themesWithGradient": len(p.gradients), "changeRows": len(p.changes),
		"changeMatchesField1": firstMatches, "changeMatchesField2": secondMatches,
	})
}

func probeThemes(ctx context.Context, client *messagix.Client, bootstrap *table.LSTable, duration time.Duration) {
	probe := newThemeProbe()
	probe.observe(bootstrap)
	probe.report("bootstrap")
	ctx, cancel := context.WithTimeout(ctx, duration)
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
			probe.observe(data)
			if len(data.LSUpdateThreadTheme) > 0 || len(data.LSUpsertTheme) > 0 || len(data.LSUpsertGradientColor) > 0 {
				probe.report("theme_transaction")
			}
		case <-ctx.Done():
			probe.report("with_socket")
			return
		}
	}
}
