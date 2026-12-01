package main

import (
	"context"
	"testing"

	admin "go.mau.fi/whatsmeow/proto/waArmadilloMiTransportAdminMessage"
	"google.golang.org/protobuf/proto"
)

func TestThemeEmojiEventUsesTheCurrentThemeID(t *testing.T) {
	payload, err := proto.Marshal(&admin.MiTransportAdminMessage{
		Content: &admin.MiTransportAdminMessage_XmatThemeColor_{
			XmatThemeColor: &admin.MiTransportAdminMessage_XmatThemeColor{
				ThemeID: proto.String("42"), ThemeEmoji: proto.String("🎪"),
			},
		},
	})
	if err != nil {
		t.Fatal(err)
	}
	if emoji, matches := themeEmojiEvent(payload, "42", "Localized label"); !matches || emoji != "🎪" {
		t.Fatal("the event for the current theme must supply its quick emoji")
	}
	if _, matches := themeEmojiEvent(payload, "43", "Localized label"); matches {
		t.Fatal("must not reuse a previous theme's emoji")
	}
}

func TestConversationThemeUnchangedDoesNotRequestAssets(t *testing.T) {
	// No HTTP transport is needed when the source and cache use the same ID.
	theme := conversationThemeDetails(context.Background(), nil, 42, "42", nil)
	if theme == nil || !theme.Same || theme.ID != "42" || theme.Light != nil || theme.Dark != nil {
		t.Fatal("same theme must reuse cached assets")
	}
	reset := conversationThemeDetails(context.Background(), nil, 0, "42", nil)
	if reset == nil || reset.Same || reset.ID != "0" {
		t.Fatal("reset must clear the old theme")
	}
}

func TestNormalizeThemeUsesLinkedVariantsAndBackgroundGradients(t *testing.T) {
	raw := []byte(`{"id":"42","app_color_mode":"NORMAL","background_gradient_colors":["FFAABBCC","bad"],"gradient_colors":["FF88AAFF","bad"],"fallback_color":"#3344AA","message_text_color":"FFFFFFFF","inbound_message_text_color":"FF000000","inbound_message_gradient_colors":["FFE4FEFF"],"composer_background_color":"FF66849E","composer_input_background_color":"FF516F8A","alternative_themes":[{"id":"43","app_color_mode":"DARK","background_gradient_colors":["FF112233"],"gradient_colors":["FF445566"],"message_text_color":"FF000000","inbound_message_text_color":null,"composer_background_color":"FF000004"}]}`)
	theme := normalizeTheme(context.Background(), raw, "42", nil)
	if theme == nil || theme.Light == nil || theme.Dark == nil ||
		len(theme.Light.Colors) != 1 || theme.Light.Colors[0] != "#AABBCCFF" ||
		len(theme.Dark.Colors) != 1 || theme.Dark.Colors[0] != "#112233FF" {
		t.Fatalf("unexpected normalized theme: %#v", theme)
	}
	if normalizeTheme(context.Background(), raw, "44", nil) != nil {
		t.Fatal("accepted the definition for another theme")
	}
	if theme.Light.Accent != "#3344AAff" || len(theme.Light.BubbleColors) != 1 ||
		theme.Light.BubbleColors[0] != "#88AAFFFF" || len(theme.Dark.BubbleColors) != 1 ||
		theme.Dark.BubbleColors[0] != "#445566FF" {
		t.Fatal("bubble colors and accent must be independent of the background")
	}
	if theme.Light.TextColors.Outgoing != "#FFFFFFFF" || theme.Light.TextColors.Incoming != "#000000FF" ||
		theme.Dark.TextColors.Outgoing != "#000000FF" || theme.Dark.TextColors.Incoming != "" {
		t.Fatal("message text colors must follow the source and mode, with missing colors left unset")
	}
	if len(theme.Light.Surfaces.Incoming) != 1 || theme.Light.Surfaces.Incoming[0] != "#E4FEFFFF" ||
		theme.Light.Surfaces.Composer != "#66849EFF" || theme.Light.Surfaces.Input != "#516F8AFF" ||
		theme.Dark.Surfaces.Composer != "#000004FF" || theme.Dark.Surfaces.Input != "" {
		t.Fatal("incoming and composer surfaces must be parsed separately by mode")
	}
}
