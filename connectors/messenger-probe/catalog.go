package main

import (
	"context"
	"crypto/hmac"
	"crypto/rand"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"fmt"
	"strconv"
	"strings"
	"sync"
	"time"
	"unicode"

	"go.mau.fi/mautrix-meta/pkg/messagix"
	"go.mau.fi/mautrix-meta/pkg/messagix/methods"
	"go.mau.fi/mautrix-meta/pkg/messagix/socket"
	"go.mau.fi/mautrix-meta/pkg/messagix/table"
	waTypes "go.mau.fi/whatsmeow/types"
	"golang.org/x/text/unicode/norm"
)

type conversation struct {
	Avatar   string
	Activity int64
	Snippet  string
	ID       int64
	Name     string
	Type     table.ThreadType
	JID      int64
}
type threadCatalog struct {
	avatars      map[int64]string
	mutex        sync.Mutex
	threads      map[int64]conversation
	contacts     map[int64]string
	participants map[int64]map[int64]bool
	selected     map[string]conversation
	selfID       int64
	key          [32]byte
}

func newCatalog() *threadCatalog {
	c := &threadCatalog{threads: map[int64]conversation{}, contacts: map[int64]string{}, participants: map[int64]map[int64]bool{}, selected: map[string]conversation{}}
	_, _ = rand.Read(c.key[:])
	c.avatars = map[int64]string{}
	return c
}

func (c *threadCatalog) observe(data *table.LSTable) {
	if data == nil {
		return
	}
	c.mutex.Lock()
	defer c.mutex.Unlock()
	for _, contact := range data.LSDeleteThenInsertContact {
		c.contacts[contact.Id] = contact.Name
		image := contact.ProfilePictureUrl
		if image == "" {
			image = contact.GetAvatarURL()
		}
		c.avatars[contact.Id] = image
	}
	for _, contact := range data.LSVerifyContactRowExists {
		c.contacts[contact.ContactId] = contact.Name
		if image := contact.GetAvatarURL(); image != "" {
			c.avatars[contact.ContactId] = image
		}
	}
	for _, thread := range data.LSDeleteThenInsertThread {
		previous := c.threads[thread.ThreadKey]
		c.threads[thread.ThreadKey] = conversation{ID: thread.ThreadKey, Name: thread.ThreadName, Type: thread.ThreadType, JID: previous.JID, Activity: thread.LastActivityTimestampMs, Snippet: thread.Snippet, Avatar: thread.ThreadPictureUrl}
	}
	for _, thread := range data.LSUpdateOrInsertThread {
		previous := c.threads[thread.ThreadKey]
		c.threads[thread.ThreadKey] = conversation{ID: thread.ThreadKey, Name: thread.ThreadName, Type: thread.ThreadType, JID: previous.JID, Activity: thread.LastActivityTimestampMs, Snippet: thread.Snippet, Avatar: thread.ThreadPictureUrl}
	}
	for _, thread := range data.LSVerifyThreadExists {
		previous := c.threads[thread.ThreadKey]
		previous.ID = thread.ThreadKey
		if previous.Type == table.UNKNOWN_THREAD_TYPE {
			previous.Type = thread.ThreadType
		}
		c.threads[thread.ThreadKey] = previous
	}
	for _, thread := range data.LSVerifyHybridThreadExists {
		previous := c.threads[thread.ThreadKey]
		previous.ID = thread.ThreadKey
		previous.JID = thread.ThreadJID
		previous.Type = thread.ThreadType
		c.threads[thread.ThreadKey] = previous
	}
	for _, thread := range data.LSUpdateThreadAuthorityAndMappingWithOTIDFromJID {
		previous := c.threads[thread.ThreadKey]
		previous.ID = thread.ThreadKey
		previous.JID = thread.ThreadJID
		c.threads[thread.ThreadKey] = previous
	}
	for _, member := range data.LSAddParticipantIdToGroupThread {
		if c.participants[member.ThreadKey] == nil {
			c.participants[member.ThreadKey] = map[int64]bool{}
		}
		c.participants[member.ThreadKey][member.ContactId] = true
	}
	for _, member := range data.LSRemoveParticipantFromThread {
		delete(c.participants[member.ThreadKey], member.ParticipantId)
	}
}

func foldName(name string) string {
	return strings.Map(func(r rune) rune {
		if unicode.Is(unicode.Mn, r) {
			return -1
		}
		if r == 'đ' || r == 'Đ' {
			return 'd'
		}
		return unicode.ToLower(r)
	}, norm.NFD.String(strings.TrimSpace(name)))
}

func (c *threadCatalog) lookup(data []byte, encrypted *encryptedProbe) bool {
	var command struct {
		Op     string `json:"op"`
		Name   string `json:"name"`
		Kind   string `json:"kind"`
		Folded bool   `json:"folded"`
		ID     string `json:"id"`
	}
	if json.Unmarshal(data, &command) != nil || command.Op != "lookup" {
		return false
	}
	c.mutex.Lock()
	defer c.mutex.Unlock()
	matches := []map[string]any{}
	for _, thread := range c.threads {
		kind := "group"
		if thread.Type.IsOneToOne() {
			kind = "user"
		}
		name := thread.Name
		if name == "" && kind == "user" {
			name = c.contacts[thread.ID]
			if name == "" && thread.JID != 0 {
				name = c.contacts[thread.JID]
			}
			if name == "" {
				for member := range c.participants[thread.ID] {
					if member != c.selfID {
						name = c.contacts[member]
						break
					}
				}
			}
		}
		matchesName := strings.TrimSpace(name) == strings.TrimSpace(command.Name)
		if command.Folded {
			matchesName = foldName(name) == foldName(command.Name)
		}
		if command.ID != "" {
			matchesName = fmt.Sprint(thread.ID) == command.ID
		}
		if !matchesName || command.Kind != kind {
			continue
		}
		alias := ""
		if encrypted != nil && thread.Type.IsWhatsApp() && thread.JID != 0 {
			server := waTypes.MessengerServer
			if kind == "group" {
				server = waTypes.GroupServer
			}
			jid := waTypes.NewJID(fmt.Sprint(thread.JID), server)
			alias = encrypted.registerTarget(jid)
		} else if thread.Type == table.ONE_TO_ONE || thread.Type == table.GROUP_THREAD {
			hash := hmac.New(sha256.New, c.key[:])
			hash.Write([]byte(fmt.Sprint(thread.ID)))
			alias = "o" + hex.EncodeToString(hash.Sum(nil))[:12]
			c.selected[alias] = thread
		}
		matches = append(matches, map[string]any{"name": name, "id": fmt.Sprint(thread.ID), "kind": kind,
			"encrypted": thread.Type.IsWhatsApp(), "alias": alias})
	}
	// PRIVATE response: Node shows only explicit exact-name results, not the catalogue.
	emit(map[string]any{"event": "private_lookup", "matches": matches})
	return true
}

func (c *threadCatalog) message(data *table.LSTable) {
	if data == nil {
		return
	}
	c.mutex.Lock()
	defer c.mutex.Unlock()
	for _, msg := range data.LSInsertMessage {
		thread, ok := c.threads[msg.ThreadKey]
		kind := "unknown"
		if ok {
			kind = "group"
			if thread.Type.IsOneToOne() {
				kind = "user"
			}
		}
		h := hmac.New(sha256.New, c.key[:])
		h.Write([]byte(fmt.Sprint(msg.ThreadKey)))
		alias := "o" + hex.EncodeToString(h.Sum(nil))[:12]
		phase := "other"
		if msg.Text != "" {
			phase = "text"
		}
		emit(map[string]any{"event": "message_open", "thread": alias, "kind": kind, "self": msg.SenderId == c.selfID, "phase": phase, "encrypted": false, "markerMatched": msg.Text == "G0-NETWORK", "sourceTimeMs": msg.TimestampMs})
	}
}

func (c *threadCatalog) markers(data *table.LSTable) {
	if data == nil {
		return
	}
	all := append([]*table.LSInsertMessage{}, data.LSInsertMessage...)
	for _, msg := range data.LSUpsertMessage {
		all = append(all, msg.ToInsert())
	}
	c.mutex.Lock()
	defer c.mutex.Unlock()
	for _, msg := range all {
		if msg.Text != "G0-NETWORK" && msg.Text != "G0-OFFLINE" {
			continue
		}
		kind := "unknown"
		if thread, ok := c.threads[msg.ThreadKey]; ok {
			kind = "group"
			if thread.Type.IsOneToOne() {
				kind = "user"
			}
		}
		emit(map[string]any{"event": "history_marker", "phase": "bootstrap_after_reconnect", "markerMatched": true, "sourceTimeMs": msg.TimestampMs, "kind": kind, "self": msg.SenderId == c.selfID})
	}
}

func (c *threadCatalog) sendOpen(ctx context.Context, client *messagix.Client, data []byte) bool {
	var command struct {
		Op    string `json:"op"`
		Alias string `json:"alias"`
		Text  string `json:"text"`
	}
	if json.Unmarshal(data, &command) != nil || command.Op != "send" || !strings.HasPrefix(command.Alias, "o") {
		return false
	}
	c.mutex.Lock()
	target, ok := c.selected[command.Alias]
	c.mutex.Unlock()
	if !ok || command.Text == "" {
		emit(map[string]string{"event": "error", "code": "unknown_target"})
		return true
	}
	kind := "group"
	if target.Type.IsOneToOne() {
		kind = "user"
	}
	requestID := methods.GenerateEpochID()
	sendCtx, cancel := context.WithTimeout(ctx, 30*time.Second)
	defer cancel()
	if client.WaitUntilCanSendMessages(sendCtx, 10*time.Second) != nil {
		emit(map[string]string{"event": "error", "code": "not_connected"})
		return true
	}
	response, err := client.ExecuteTasks(sendCtx, &socket.SendMessageTask{ThreadId: target.ID, Otid: requestID, Text: command.Text, Source: table.MESSENGER_INBOX_IN_THREAD, InitiatingSource: table.FACEBOOK_INBOX, SendType: table.TEXT, SyncGroup: 1})
	accepted := false
	if err == nil && response != nil {
		for _, replacement := range response.LSReplaceOptimsiticMessage {
			if replacement.OfflineThreadingId == strconv.FormatInt(requestID, 10) && replacement.MessageId != "" {
				accepted = true
			}
		}
	}
	if accepted {
		emit(map[string]any{"event": "send_accepted", "status": "accepted", "kind": kind, "thread": command.Alias})
	} else {
		emit(map[string]any{"event": "send_unknown", "status": "unknown", "kind": kind, "thread": command.Alias})
	}
	return true
}
