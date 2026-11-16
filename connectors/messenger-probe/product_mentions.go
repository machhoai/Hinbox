package main

import (
	"sort"
	"strconv"
	"strings"
	"unicode"
	"unicode/utf16"
	"unicode/utf8"

	"go.mau.fi/mautrix-meta/pkg/messagix/socket"
	"go.mau.fi/whatsmeow/proto/waCommon"
	waTypes "go.mau.fi/whatsmeow/types"
	"google.golang.org/protobuf/proto"
)

type productMention struct {
	UID string `json:"uid"`
	Pos int    `json:"pos"`
	Len int    `json:"len"`
}

func mentionID(value string) (int64, bool) {
	id, err := strconv.ParseInt(value, 10, 64)
	return id, err == nil && id > 0 && strconv.FormatInt(id, 10) == value
}

func validProductMentions(units []uint16, rows []productMention) bool {
	if len(rows) > 100 {
		return false
	}
	end := 0
	for _, row := range rows {
		_, validID := mentionID(row.UID)
		if (!validID && row.UID != "-1") || row.Pos < end || row.Pos >= len(units) ||
			row.Len < 2 || row.Len > len(units)-row.Pos || units[row.Pos] != '@' {
			return false
		}
		end = row.Pos + row.Len
		if end < len(units) && units[end] >= 0xdc00 && units[end] <= 0xdfff {
			return false
		}
	}
	return true
}

func webTextMentions(body string, rows []productMention, thread, own int64) (*socket.MentionData, bool) {
	if len(rows) == 0 {
		return nil, true
	}
	if !validProductMentions(utf16.Encode([]rune(body)), rows) {
		return nil, false
	}
	mentions := make(socket.Mentions, 0, len(rows))
	for _, row := range rows {
		id, _ := mentionID(row.UID)
		kind := socket.MentionTypePerson
		if row.UID == "-1" {
			id, kind = thread, socket.MentionTypeThread
		} else if id == own {
			return nil, false
		}
		mentions = append(mentions, socket.Mention{ID: id, Offset: row.Pos, Length: row.Len, Type: kind})
	}
	return mentions.ToData(), true
}

func webReceivedMentions(body string, data socket.MentionData, thread int64) []productMention {
	rows, err := data.Parse()
	if err != nil || len(rows) > 100 {
		return nil
	}
	result := make([]productMention, 0, len(rows))
	for _, row := range rows {
		switch {
		case row.Type == socket.MentionTypePerson && row.ID > 0:
			result = append(result, productMention{strconv.FormatInt(row.ID, 10), row.Offset, row.Length})
		case row.Type == socket.MentionTypeThread && row.ID == thread:
			result = append(result, productMention{"-1", row.Offset, row.Length})
		}
	}
	if !validProductMentions(utf16.Encode([]rune(body)), result) {
		return nil
	}
	return result
}

func encryptedTextMentions(body string, rows []productMention, own int64) (*waCommon.MessageText, bool) {
	units := utf16.Encode([]rune(body))
	if !validProductMentions(units, rows) {
		return nil, false
	}
	text := &waCommon.MessageText{}
	var wire strings.Builder
	previous := 0
	seen := make(map[string]bool)
	for _, row := range rows {
		id, ok := mentionID(row.UID)
		if !ok || id == own {
			return nil, false
		}
		jid := waTypes.NewJID(row.UID, waTypes.MessengerServer).String()
		if !seen[jid] {
			text.MentionedJID = append(text.MentionedJID, jid)
			seen[jid] = true
		}
		wire.WriteString(string(utf16.Decode(units[previous:row.Pos])))
		wire.WriteString("@" + jid)
		previous = row.Pos + row.Len
	}
	wire.WriteString(string(utf16.Decode(units[previous:])))
	if wire.Len() > 32000 {
		return nil, false
	}
	text.Text = proto.String(wire.String())
	return text, true
}

func encryptedReceivedMentions(text *waCommon.MessageText) []productMention {
	body := text.GetText()
	units := utf16.Encode([]rune(body))
	var rows []productMention
	seen := make(map[string]bool)
	for _, raw := range text.GetMentionedJID() {
		jid, err := waTypes.ParseJID(raw)
		_, numeric := mentionID(jid.User)
		if err != nil || jid.Server != waTypes.MessengerServer || !numeric || raw != waTypes.NewJID(jid.User, waTypes.MessengerServer).String() || seen[raw] {
			continue
		}
		seen[raw] = true
		token := "@" + raw
		offset := 0
		for {
			at := strings.Index(body[offset:], token)
			if at < 0 {
				break
			}
			at += offset
			offset = at + len(token)
			following, _ := utf8.DecodeRuneInString(body[offset:])
			if unicode.IsLetter(following) || unicode.IsNumber(following) || following == '@' || following == '_' {
				continue
			}
			rows = append(rows, productMention{jid.User, len(utf16.Encode([]rune(body[:at]))), len(token)})
			if len(rows) > 100 {
				return nil
			}
		}
	}
	for _, command := range text.GetCommands() {
		if command != nil && command.CommandType != nil && command.GetCommandType() == waCommon.Command_EVERYONE &&
			command.Offset != nil && command.Length != nil {
			rows = append(rows, productMention{"-1", int(command.GetOffset()), int(command.GetLength())})
		}
	}
	sort.Slice(rows, func(i, j int) bool { return rows[i].Pos < rows[j].Pos })
	if !validProductMentions(units, rows) {
		return nil
	}
	return rows
}
