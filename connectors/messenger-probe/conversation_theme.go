package main

import (
	"bytes"
	"context"
	"encoding/base64"
	"encoding/json"
	"net/http"
	"regexp"
	"strconv"
	"strings"
	"time"

	"github.com/google/go-querystring/query"
	"go.mau.fi/mautrix-meta/pkg/messagix"
	"go.mau.fi/mautrix-meta/pkg/messagix/httpclient"
	"go.mau.fi/mautrix-meta/pkg/messagix/securehistory"
	"go.mau.fi/mautrix-meta/pkg/messagix/socket"
	"go.mau.fi/mautrix-meta/pkg/messagix/table"
	"go.mau.fi/mautrix-meta/pkg/messagix/types"
	admin "go.mau.fi/whatsmeow/proto/waArmadilloMiTransportAdminMessage"
	waTypes "go.mau.fi/whatsmeow/types"
	"google.golang.org/protobuf/proto"
)

type themeVariant struct {
	Colors       []string        `json:"colors"`
	Image        string          `json:"image,omitempty"`
	BubbleColors []string        `json:"bubbleColors"`
	Accent       string          `json:"accent,omitempty"`
	TextColors   themeTextColors `json:"textColors"`
	Surfaces     themeSurfaces   `json:"surfaces"`
}

type themeSurfaces struct {
	Incoming []string `json:"incoming"`
	Composer string   `json:"composer,omitempty"`
	Input    string   `json:"input,omitempty"`
}

type themeTextColors struct {
	Outgoing string `json:"outgoing,omitempty"`
	Incoming string `json:"incoming,omitempty"`
}

type conversationTheme struct {
	Light      *themeVariant `json:"light"`
	Dark       *themeVariant `json:"dark"`
	ID         string        `json:"themeId"`
	Same       bool          `json:"unchanged,omitempty"`
	QuickEmoji string        `json:"quickEmoji,omitempty"`
	QuickImage string        `json:"quickImage,omitempty"`
	label      string
}

type threadTheme struct {
	id         int64
	emoji      string
	emojiImage string
}

type themeDefinition struct {
	ID                      string            `json:"id"`
	Mode                    string            `json:"app_color_mode"`
	Colors                  []string          `json:"background_gradient_colors"`
	BubbleColors            []string          `json:"gradient_colors"`
	FallbackColor           string            `json:"fallback_color"`
	ThemeEmoji              string            `json:"theme_emoji"`
	Label                   string            `json:"accessibility_label"`
	MessageTextColor        json.RawMessage   `json:"message_text_color"`
	InboundMessageTextColor json.RawMessage   `json:"inbound_message_text_color"`
	InboundMessageColors    []string          `json:"inbound_message_gradient_colors"`
	ComposerBackground      json.RawMessage   `json:"composer_background_color"`
	ComposerInputBackground json.RawMessage   `json:"composer_input_background_color"`
	Asset                   themeAsset        `json:"background_asset"`
	Alternatives            []themeDefinition `json:"alternative_themes"`
}

type themeAsset struct {
	Image struct {
		URI string `json:"uri"`
	} `json:"image"`
}

var themeARGB = regexp.MustCompile(`^[a-fA-F0-9]{8}$`)
var themeRGB = regexp.MustCompile(`^[a-fA-F0-9]{6}$`)

func (h *productHost) themeChanges(data *table.LSTable) {
	targets := make(map[string]bool)
	h.catalog.mutex.Lock()
	for _, change := range data.LSUpdateThreadTheme {
		if change.ThreadKey <= 0 {
			continue
		}
		targets[strconv.FormatInt(change.ThreadKey, 10)] = true
		thread := h.catalog.threads[change.ThreadKey]
		if thread.Type.IsWhatsApp() && thread.JID > 0 {
			server := waTypes.MessengerServer
			if !thread.Type.IsOneToOne() {
				server = waTypes.GroupServer
			}
			targets[waTypes.NewJID(strconv.FormatInt(thread.JID, 10), server).String()] = true
		}
	}
	h.catalog.mutex.Unlock()
	batch := make([]string, 0, 100)
	for target := range targets {
		batch = append(batch, target)
		if len(batch) == 100 {
			h.commit("messenger_theme_changed", map[string]any{"threads": batch})
			batch = make([]string, 0, 100)
		}
	}
	if len(batch) > 0 {
		h.commit("messenger_theme_changed", map[string]any{"threads": batch})
	}
}

func themeColors(values []string) []string {
	colors := make([]string, 0, min(len(values), 12))
	for _, raw := range values {
		if !themeARGB.MatchString(raw) || len(colors) == 12 {
			continue
		}
		// Messenger sends AARRGGBB. CSS uses RRGGBBAA.
		colors = append(colors, "#"+raw[2:]+raw[:2])
	}
	return colors
}

func themeColor(raw string) string {
	value := strings.TrimPrefix(raw, "#")
	if themeRGB.MatchString(value) {
		return "#" + value + "ff"
	}
	if themeARGB.MatchString(value) {
		return "#" + value[2:] + value[:2]
	}
	return ""
}

func themeTextColor(raw json.RawMessage) string {
	var color string
	if json.Unmarshal(raw, &color) != nil {
		return ""
	}
	return themeColor(color)
}

func themeImage(ctx context.Context, uri string, gate *faultDialer, limit int64) string {
	if uri == "" || gate == nil {
		return ""
	}
	image, err := downloadOpenLimited(ctx, uri, gate, limit)
	mime := http.DetectContentType(image)
	if err != nil || (mime != "image/png" && mime != "image/jpeg" && mime != "image/webp") {
		return ""
	}
	return "data:" + mime + ";base64," + base64.StdEncoding.EncodeToString(image)
}

func findConversationTheme(data *table.LSTable, key int64) (threadTheme, bool) {
	for i := len(data.LSUpdateOrInsertThread) - 1; i >= 0; i-- {
		row := data.LSUpdateOrInsertThread[i]
		if row.ThreadKey == key {
			return threadTheme{row.ThemeFbid, row.CustomEmoji, row.CustomEmojiImageUrl}, true
		}
	}
	for i := len(data.LSDeleteThenInsertThread) - 1; i >= 0; i-- {
		row := data.LSDeleteThenInsertThread[i]
		if row.ThreadKey == key {
			return threadTheme{row.ThemeFbid, row.CustomEmoji, row.CustomEmojiImageUrl}, true
		}
	}
	return threadTheme{}, false
}

func fetchConversationTheme(ctx context.Context, client *messagix.Client, bootstrap *table.LSTable, thread, knownID string, gate *faultDialer) *conversationTheme {
	ctx, cancel := context.WithTimeout(ctx, 19*time.Second)
	defer cancel()
	key, _ := strconv.ParseInt(thread, 10, 64)
	encrypted := key <= 0
	if key <= 0 {
		jid, err := waTypes.ParseJID(thread)
		if err != nil || (jid.Server != waTypes.MessengerServer && jid.Server != waTypes.GroupServer) {
			return nil
		}
		if n, err := strconv.ParseInt(jid.User, 10, 64); err != nil || n <= 0 || strconv.FormatInt(n, 10) != jid.User {
			return nil
		}
		if meta, found := readE2EETheme(ctx, client, jid.User); found {
			return conversationThemeWithEmoji(ctx, client.GetHTTP(), meta, knownID, gate)
		}
		catalog := newCatalog()
		catalog.observe(bootstrap)
		for _, row := range catalog.threads {
			server := waTypes.MessengerServer
			if !row.Type.IsOneToOne() {
				server = waTypes.GroupServer
			}
			if row.Type.IsWhatsApp() && row.JID > 0 && waTypes.NewJID(strconv.FormatInt(row.JID, 10), server) == jid {
				if key != 0 && key != row.ID {
					return nil
				}
				key = row.ID
			}
		}
		if key <= 0 {
			return nil
		}
	}
	meta, found := findConversationTheme(bootstrap, key)
	if !found {
		updates := mailboxUpdates(client)
		if client.Connect(ctx) != nil || client.WaitUntilCanSendMessages(ctx, 7*time.Second) != nil {
			return nil
		}
		defer client.Disconnect()
		data, err := client.ExecuteTasks(ctx, &socket.CreateThreadTask{ThreadFBID: key, SyncGroup: 1, MetadataOnly: 1})
		if err != nil {
			return nil
		}
		for {
			if data != nil {
				meta, found = findConversationTheme(data, key)
				if found {
					break
				}
			}
			select {
			case data = <-updates:
			case <-ctx.Done():
				return nil
			}
		}
	}
	if encrypted && meta.id == 0 {
		return nil
	}
	return conversationThemeWithEmoji(ctx, client.GetHTTP(), meta, knownID, gate)
}

func conversationThemeWithEmoji(ctx context.Context, transport *httpclient.HTTPClient, meta threadTheme, knownID string, gate *faultDialer) *conversationTheme {
	theme := conversationThemeDetails(ctx, transport, meta.id, knownID, gate)
	if theme == nil {
		return nil
	}
	if emoji := displayText(meta.emoji, 32); emoji != "" {
		theme.QuickEmoji = emoji
	}
	if meta.emoji != "" {
		theme.QuickImage = themeImage(ctx, meta.emojiImage, gate, 32_000)
	}
	return theme
}

func conversationThemeDetails(ctx context.Context, transport *httpclient.HTTPClient, id int64, knownID string, gate *faultDialer) *conversationTheme {
	if id < 0 {
		return nil
	}
	key := strconv.FormatInt(id, 10)
	if key == knownID {
		return &conversationTheme{ID: key, Same: true}
	}
	if id == 0 {
		return &conversationTheme{ID: key}
	}
	return fetchThemeDefinition(ctx, transport, key, gate, false)
}

func readE2EETheme(ctx context.Context, client *messagix.Client, jid string) (threadTheme, bool) {
	var meta threadTheme
	var found bool
	request, cancel := context.WithTimeout(ctx, 7*time.Second)
	defer cancel()
	parser := httpclient.NewModuleParser(client, client.GetHTTP(), httpclient.NewConfigs(client))
	parser.InspectPage = func(body []byte) error {
		meta, found = e2eeBootstrapTheme(body, jid)
		return nil
	}
	if parser.Load(request, "https://www.facebook.com/messages/e2ee/t/"+jid) != nil {
		return threadTheme{}, false
	}
	return meta, found
}

func readEncryptedThemeEmoji(ctx context.Context, client *messagix.Client, thread string, device *securehistory.Device, theme *conversationTheme) string {
	if device == nil || device.ID == "" {
		return ""
	}
	target, err := waTypes.ParseJID(thread)
	if err != nil || (target.Server != waTypes.MessengerServer && target.Server != waTypes.GroupServer) {
		return ""
	}
	ctx, cancel := context.WithTimeout(ctx, 8*time.Second)
	defer cancel()
	page, err := client.GetSecureHistoryClient().FetchMessages(ctx, device, target.User, true, time.Now().Add(time.Minute).UnixMilli(), 60)
	if err != nil || page == nil || page.Exception != nil || page.DeleteMailbox {
		return ""
	}
	updated, err := device.WithEpochs(page.Epochs)
	if err != nil {
		return ""
	}
	var latest int64
	var emoji string
	for _, row := range page.Decrypt(ctx, updated, target.User, client.GetCookies().GetUserID(), target.Server == waTypes.GroupServer) {
		if row.Message == nil || row.Message.TimestampMS <= latest {
			continue
		}
		if payload := row.Message.Message.GetMiTransportAdminMessage().GetPayload(); len(payload) > 0 {
			if value, matches := themeEmojiEvent(payload, theme.ID, theme.label); matches {
				latest, emoji = row.Message.TimestampMS, value
			}
		}
	}
	return emoji
}

func themeEmojiEvent(payload []byte, id, label string) (string, bool) {
	var event admin.MiTransportAdminMessage
	if len(payload) > 65536 || proto.Unmarshal(payload, &event) != nil {
		return "", false
	}
	if change := event.GetXmatThemeColor(); change != nil {
		return displayText(change.GetThemeEmoji(), 32), change.GetThemeID() == id
	}
	if change := event.GetChatThemeChanged(); change != nil && label != "" {
		return displayText(change.GetThemeEmoji(), 32), strings.EqualFold(strings.TrimSpace(change.GetThemeName()), label)
	}
	return "", false
}

func fetchThemeDefinition(ctx context.Context, transport *httpclient.HTTPClient, id string, gate *faultDialer, report bool) *conversationTheme {
	const name = "MWPThreadThemeProviderQuery"
	form := transport.NewHTTPQuery()
	form.FbAPICallerClass, form.FbAPIReqFriendlyName = "RelayModern", name
	form.DocID, form.ServerTimestamps = "27838938182397954", "true"
	variables, _ := json.Marshal(map[string]string{"id": id})
	form.Variables = string(variables)
	fields, err := query.Values(form)
	if err != nil {
		return nil
	}
	headers := transport.BuildHeaders(true, false)
	headers.Set("origin", "https://www.facebook.com")
	headers.Set("referer", "https://www.facebook.com/messages/")
	headers.Set("x-fb-friendly-name", name)
	headers.Set("x-fb-lsd", form.Lsd)
	headers.Set("sec-fetch-dest", "empty")
	headers.Set("sec-fetch-mode", "cors")
	headers.Set("sec-fetch-site", "same-origin")
	response, body, err := transport.MakeRequestOnceNoRedirect(ctx, "https://www.facebook.com/api/graphql/", http.MethodPost, headers, []byte(fields.Encode()), types.FORM)
	if report && response != nil {
		emit(map[string]any{"http": response.StatusCode, "bytes": len(body)})
	}
	if err != nil || response == nil || response.StatusCode != http.StatusOK || len(body) > 1024*1024 {
		return nil
	}
	var payload struct {
		Data struct {
			Theme json.RawMessage `json:"messenger_thread_theme"`
		} `json:"data"`
		Errors []json.RawMessage `json:"errors"`
	}
	decode := json.NewDecoder(bytes.NewReader(bytes.TrimSpace(bytes.TrimPrefix(body, httpclient.AntiJSPrefix))))
	if decode.Decode(&payload) != nil || len(payload.Errors) != 0 {
		if report {
			emit(map[string]any{"graphqlErrors": len(payload.Errors)})
		}
		return nil
	}
	if report {
		var root themeDefinition
		_ = json.Unmarshal(payload.Data.Theme, &root)
		emit(map[string]any{"responseTheme": root.ID != "", "sameID": root.ID == id, "mode": root.Mode == "NORMAL" || root.Mode == "DARK"})
	}
	return normalizeTheme(ctx, payload.Data.Theme, id, gate)
}

func normalizeTheme(ctx context.Context, raw json.RawMessage, id string, gate *faultDialer) *conversationTheme {
	var root themeDefinition
	if json.Unmarshal(raw, &root) != nil || root.ID != id {
		return nil
	}
	result := &conversationTheme{ID: id, QuickEmoji: displayText(root.ThemeEmoji, 32), label: strings.TrimSpace(root.Label)}
	add := func(definition themeDefinition) {
		if definition.ID == "" {
			return
		}
		var target **themeVariant
		switch definition.Mode {
		case "NORMAL":
			target = &result.Light
		case "DARK":
			target = &result.Dark
		}
		if target == nil || *target != nil {
			return
		}
		if result.QuickEmoji == "" {
			result.QuickEmoji = displayText(definition.ThemeEmoji, 32)
		}
		variant := &themeVariant{
			Colors:       themeColors(definition.Colors),
			BubbleColors: themeColors(definition.BubbleColors),
			Accent:       themeColor(definition.FallbackColor),
			TextColors: themeTextColors{
				Outgoing: themeTextColor(definition.MessageTextColor),
				Incoming: themeTextColor(definition.InboundMessageTextColor),
			},
			Surfaces: themeSurfaces{
				Incoming: themeColors(definition.InboundMessageColors),
				Composer: themeTextColor(definition.ComposerBackground),
				Input:    themeTextColor(definition.ComposerInputBackground),
			},
		}
		// Both variants fit in the native reader's 8 MiB response.
		variant.Image = themeImage(ctx, definition.Asset.Image.URI, gate, 2_500_000)
		*target = variant
	}
	add(root)
	for _, alternative := range root.Alternatives {
		add(alternative)
	}
	return result
}
