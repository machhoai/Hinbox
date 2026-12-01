package main

import (
	"encoding/json"
	"testing"
)

func TestE2EEBootstrapThemeUsesNamedFieldAndExactJID(t *testing.T) {
	int64Value := func(value string) []any { return []any{19, value} }
	thread := make([]any, 111)
	thread[0], thread[1] = 5, "updateOrInsertThread"
	thread[9], thread[39] = int64Value("42"), int64Value("0")
	thread[40] = int64Value("123")
	thread[110] = `{"theme_fbid":"123"}`
	thread[36] = "🌻"
	mapping := []any{5, "verifyHybridThreadExists", int64Value("42"), int64Value("84")}
	encode, _ := json.Marshal(map[string]any{"step": []any{1, thread, mapping}})
	result, ok := themeFromLightSpeed(string(encode), "84")
	if !ok || result.id != 123 || result.emoji != "🌻" {
		t.Fatalf("expected scoped theme 123 and its emoji, got %#v (%v)", result, ok)
	}
	if _, ok := themeFromLightSpeed(string(encode), "42"); ok {
		t.Fatal("selected unrelated thread without a JID mapping")
	}
	thread[110] = `{"theme_fbid":"0"}`
	encode, _ = json.Marshal(map[string]any{"step": []any{1, thread, mapping}})
	if result, ok = themeFromLightSpeed(string(encode), "84"); !ok || result.id != 0 {
		t.Fatal("explicit reset was not preserved")
	}
}
