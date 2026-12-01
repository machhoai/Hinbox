package main

import (
	"bytes"
	"encoding/json"
	"io"
	"strconv"
	"strings"

	"golang.org/x/net/html"
)

// The E2EE web bootstrap includes a named theme_fbid in thread properties.
// Refer only to the row linked to the requested JID in the same payload.
func e2eeBootstrapTheme(body []byte, jid string) (threadTheme, bool) {
	if len(body) > 12*1024*1024 {
		return threadTheme{}, false
	}
	tokenizer := html.NewTokenizer(bytes.NewReader(body))
	for {
		token := tokenizer.Next()
		if token == html.ErrorToken {
			return threadTheme{}, false
		}
		if token != html.StartTagToken {
			continue
		}
		if name, _ := tokenizer.TagName(); string(name) != "script" || tokenizer.Next() != html.TextToken {
			continue
		}
		text := tokenizer.Text()
		if !bytes.Contains(text, []byte("lightspeed_web_request")) || !bytes.Contains(text, []byte("theme_fbid")) {
			continue
		}
		var root any
		if json.Unmarshal(text, &root) == nil {
			if theme, found := bootstrapThemePayload(root, jid, 0); found {
				return theme, true
			}
		}
	}
}

func bootstrapThemePayload(value any, jid string, depth int) (threadTheme, bool) {
	if depth > 35 {
		return threadTheme{}, false
	}
	switch object := value.(type) {
	case map[string]any:
		if request, ok := object["lightspeed_web_request"].(map[string]any); ok {
			if payload, ok := request["payload"].(string); ok {
				if theme, found := themeFromLightSpeed(payload, jid); found {
					return theme, true
				}
			}
		}
		for _, child := range object {
			if theme, found := bootstrapThemePayload(child, jid, depth+1); found {
				return theme, true
			}
		}
	case []any:
		for _, child := range object {
			if theme, found := bootstrapThemePayload(child, jid, depth+1); found {
				return theme, true
			}
		}
	}
	return threadTheme{}, false
}

func themeFromLightSpeed(payload, jid string) (threadTheme, bool) {
	if !strings.Contains(payload, jid) || !strings.Contains(payload, "theme_fbid") {
		return threadTheme{}, false
	}
	decoder := json.NewDecoder(strings.NewReader(payload))
	decoder.UseNumber()
	var root struct{ Step any }
	if decoder.Decode(&root) != nil {
		return threadTheme{}, false
	}
	if decoder.Decode(new(any)) != io.EOF {
		return threadTheme{}, false
	}
	linked := make(map[string]bool)
	themes := make(map[string]threadTheme)
	conflicting := make(map[string]bool)
	var scan func(any, int)
	scan = func(value any, depth int) {
		row, ok := value.([]any)
		if !ok || depth > 35 {
			return
		}
		if len(row) >= 4 {
			op, _ := row[1].(string)
			switch op {
			case "verifyHybridThreadExists":
				if decodedThemeKey(row[3]) == jid {
					linked[decodedThemeKey(row[2])] = true
				}
			case "updateThreadAuthorityAndMappingWithOTIDFromJID":
				if decodedThemeKey(row[2]) == jid {
					linked[decodedThemeKey(row[3])] = true
				}
			case "updateOrInsertThread":
				if len(row) > 110 {
					key := decodedThemeKey(row[9])
					props, _ := row[110].(string)
					var metadata struct {
						Theme *string `json:"theme_fbid"`
						Emoji string  `json:"custom_emoji"`
					}
					if key != "" && json.Unmarshal([]byte(props), &metadata) == nil && metadata.Theme != nil {
						if id, err := strconv.ParseInt(*metadata.Theme, 10, 64); err == nil && id >= 0 {
							// The operation and opcode precede the indexed arguments.
							emoji, _ := row[36].(string)
							if emoji == "" {
								emoji = metadata.Emoji
							}
							emojiImage, _ := row[37].(string)
							meta := threadTheme{id, emoji, emojiImage}
							if old, exists := themes[key]; exists && old.id != id {
								conflicting[key] = true
							}
							themes[key] = meta
						}
					}
				}
			}
		}
		for _, child := range row {
			scan(child, depth+1)
		}
	}
	scan(root.Step, 0)
	var result threadTheme
	found := false
	for key := range linked {
		if key == "" {
			continue
		}
		if conflicting[key] {
			return threadTheme{}, false
		}
		if theme, ok := themes[key]; ok {
			if found && result.id != theme.id {
				return threadTheme{}, false
			}
			if !found || result.emoji == "" {
				result = theme
			}
			found = true
		}
	}
	return result, found
}

func decodedThemeKey(value any) string {
	if pair, ok := value.([]any); ok && len(pair) == 2 && pair[0] == json.Number("19") {
		value = pair[1]
	}
	s, _ := value.(string)
	if n, err := strconv.ParseInt(s, 10, 64); err != nil || n <= 0 {
		return ""
	}
	return s
}
