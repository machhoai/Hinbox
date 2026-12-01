package main

import (
	"context"
	"crypto/hmac"
	"crypto/rand"
	"crypto/sha256"
	"database/sql"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"sync"
	"time"

	"go.mau.fi/mautrix-meta/pkg/messagix"
	"go.mau.fi/mautrix-meta/pkg/messagix/securehistory"
	"go.mau.fi/whatsmeow"
	"go.mau.fi/whatsmeow/proto/waCommon"
	"go.mau.fi/whatsmeow/proto/waConsumerApplication"
	"go.mau.fi/whatsmeow/store/sqlstore"
	waTypes "go.mau.fi/whatsmeow/types"
	"go.mau.fi/whatsmeow/types/events"
	"google.golang.org/protobuf/proto"
	_ "modernc.org/sqlite"
)

type serializer interface {
	Serialize() ([]byte, error)
	Deserialize([]byte) error
}

func memoryDB(ctx context.Context, snapshot []byte) (*sql.DB, error) {
	db, err := sql.Open("sqlite", ":memory:")
	if err != nil {
		return nil, err
	}
	db.SetMaxOpenConns(1)
	if len(snapshot) > 0 {
		conn, connErr := db.Conn(ctx)
		if connErr != nil {
			db.Close()
			return nil, connErr
		}
		err = conn.Raw(func(value any) error {
			raw, ok := value.(serializer)
			if !ok {
				return errors.New("serializer_unavailable")
			}
			return raw.Deserialize(snapshot)
		})
		conn.Close()
	}
	if err == nil {
		_, err = db.ExecContext(ctx, "PRAGMA foreign_keys = ON")
	}
	if err != nil {
		db.Close()
		return nil, err
	}
	return db, nil
}

func snapshotDB(ctx context.Context, db *sql.DB) ([]byte, error) {
	conn, err := db.Conn(ctx)
	if err != nil {
		return nil, err
	}
	defer conn.Close()
	var result []byte
	err = conn.Raw(func(value any) error {
		raw, ok := value.(serializer)
		if !ok {
			return errors.New("serializer_unavailable")
		}
		var serialErr error
		result, serialErr = raw.Serialize()
		return serialErr
	})
	return result, err
}

type encryptedProbe struct {
	client          *whatsmeow.Client
	meta            *messagix.Client
	db              *sql.DB
	ctx             context.Context
	cancel          context.CancelFunc
	mutex           sync.Mutex
	checkpointMutex sync.Mutex
	targets         map[string]waTypes.JID
	key             [32]byte
	historyMutex    sync.Mutex
	history         *securehistory.Device
	pinAttempted    bool
}

func startEncrypted(ctx context.Context, meta *messagix.Client, userID int64, snapshot []byte, history *securehistory.Device, gate *faultDialer, configure func(*encryptedProbe)) (*encryptedProbe, error) {
	db, err := memoryDB(ctx, snapshot)
	if err != nil {
		return nil, err
	}
	container := sqlstore.NewWithDB(db, "sqlite", nil)
	if err = container.Upgrade(ctx); err != nil {
		db.Close()
		return nil, err
	}
	device, err := container.GetFirstDevice(ctx)
	if err != nil {
		db.Close()
		return nil, err
	}
	meta.SetDevice(device)
	if device.ID == nil {
		registerCtx, registerCancel := context.WithTimeout(ctx, 60*time.Second)
		err = meta.RegisterE2EE(registerCtx, userID)
		registerCancel()
		if err == nil {
			err = device.Save(ctx)
		}
		if err != nil {
			db.Close()
			return nil, err
		}
	} else if device.ID.User != fmt.Sprint(userID) {
		db.Close()
		return nil, errors.New("device_account_mismatch")
	}
	emit(map[string]any{"event": "e2ee_device", "restored": len(snapshot) > 0})
	client, err := meta.PrepareE2EEClient()
	if err != nil {
		db.Close()
		return nil, err
	}
	client.SetSOCKSProxy(gate)
	localCtx, cancel := context.WithCancel(ctx)
	result := &encryptedProbe{client: client, meta: meta, db: db, ctx: localCtx, cancel: cancel,
		targets: make(map[string]waTypes.JID), history: history}
	_, _ = rand.Read(result.key[:])
	client.AddEventHandler(result.event)
	if configure != nil {
		configure(result)
	}
	result.checkpoint()
	if err = client.Connect(); err != nil {
		result.close()
		return nil, err
	}
	emit(map[string]any{"event": "e2ee_ready", "status": "connected", "encrypted": true})
	go func() {
		ticker := time.NewTicker(15 * time.Second)
		defer ticker.Stop()
		for {
			select {
			case <-localCtx.Done():
				return
			case <-ticker.C:
				result.checkpoint()
			}
		}
	}()
	return result, nil
}

func (p *encryptedProbe) checkpoint() {
	p.checkpointMutex.Lock()
	defer p.checkpointMutex.Unlock()
	ctx, cancel := context.WithTimeout(context.Background(), 10*time.Second)
	defer cancel()
	snapshot, err := snapshotDB(ctx, p.db)
	if err != nil {
		emit(map[string]string{"event": "error", "code": "checkpoint_failed"})
		return
	}
	// PRIVATE IPC record. Node encrypts it with DPAPI; never forward it to evidence.
	p.historyMutex.Lock()
	defer p.historyMutex.Unlock()
	emit(map[string]any{"event": "private_checkpoint", "cookies": p.meta.GetCookies().GetAll(), "deviceStore": snapshot, "historyDevice": p.history})
}

func (p *encryptedProbe) event(value any) {
	switch evt := value.(type) {
	case *events.FBMessage:
		alias := p.registerTarget(evt.Info.Chat)
		kind := "user"
		if evt.Info.IsGroup {
			kind = "group"
		}
		// Operator target identification only, not evidence.
		emit(map[string]any{"event": "private_target", "alias": alias, "id": evt.Info.Chat.String(), "kind": kind})
		content := evt.GetConsumerApplication().GetPayload().GetContent()
		phase := "other"
		switch {
		case content.GetMessageText() != nil:
			phase = "text"
		case content.GetImageMessage() != nil:
			phase = "image"
		case content.GetAudioMessage() != nil:
			phase = "audio"
		case content.GetVideoMessage() != nil:
			phase = "video"
		case content.GetDocumentMessage() != nil:
			phase = "file"
		}
		if transport, mediaType, mediaPhase, err := consumerMedia(content); err == nil && transport != nil {
			rememberMedia(alias+":"+string(evt.Info.ID), mediaReceipt{Thread: alias, Phase: mediaPhase, Transport: transport, Type: mediaType, Self: evt.Info.IsFromMe, Kind: kind})
		}
		emit(map[string]any{"event": "encrypted_message", "thread": alias, "kind": kind, "self": evt.Info.IsFromMe,
			"encrypted": true, "phase": phase, "sourceTimeMs": evt.Info.Timestamp.UnixMilli(),
			"markerMatched": content.GetMessageText().GetText() == "G0-NETWORK"})
	case *events.Connected:
		emit(map[string]any{"event": "e2ee_connected", "encrypted": true})
	case *events.Disconnected:
		emit(map[string]any{"event": "e2ee_disconnected", "encrypted": true})
	default:
		emit(map[string]any{"event": "e2ee_event", "kind": fmt.Sprintf("%T", value)})
	}
}

func (p *encryptedProbe) registerTarget(jid waTypes.JID) string {
	hash := hmac.New(sha256.New, p.key[:])
	_, _ = hash.Write([]byte(jid.String()))
	alias := "t" + hex.EncodeToString(hash.Sum(nil))[:12]
	p.mutex.Lock()
	p.targets[alias] = jid
	p.mutex.Unlock()
	return alias
}

func (p *encryptedProbe) command(data []byte) {
	var command struct {
		Op      string `json:"op"`
		Alias   string `json:"alias"`
		Text    string `json:"text"`
		PIN     string `json:"pin"`
		Fixture string `json:"fixture"`
	}
	if json.Unmarshal(data, &command) != nil {
		emit(map[string]string{"event": "error", "code": "invalid_command"})
		return
	}
	if command.Op == "media-send" {
		p.sendMedia(command.Alias, command.Fixture)
		return
	}
	if command.Op == "restore-history" {
		p.restoreHistory(command.PIN)
		command.PIN = ""
		return
	}
	if command.Op == "history" {
		p.fetchHistory(command.Alias)
		return
	}
	if command.Op != "send" || command.Text == "" {
		emit(map[string]string{"event": "error", "code": "unsupported_command"})
		return
	}
	p.mutex.Lock()
	target, exists := p.targets[command.Alias]
	p.mutex.Unlock()
	if !exists {
		emit(map[string]string{"event": "error", "code": "unknown_target"})
		return
	}
	message := &waConsumerApplication.ConsumerApplication{
		Payload: &waConsumerApplication.ConsumerApplication_Payload{
			Payload: &waConsumerApplication.ConsumerApplication_Payload_Content{
				Content: &waConsumerApplication.ConsumerApplication_Content{
					Content: &waConsumerApplication.ConsumerApplication_Content_MessageText{
						MessageText: &waCommon.MessageText{Text: proto.String(command.Text)},
					},
				},
			},
		},
	}
	sendCtx, cancel := context.WithTimeout(p.ctx, 30*time.Second)
	defer cancel()
	_, err := p.client.SendFBMessage(sendCtx, target, message, nil)
	if err != nil {
		emit(map[string]any{"event": "send_unknown", "status": "unknown", "thread": command.Alias, "kind": targetKind(target)})
	} else {
		emit(map[string]any{"event": "send_accepted", "status": "accepted", "thread": command.Alias, "kind": targetKind(target)})
	}
}

func targetKind(jid waTypes.JID) string {
	if jid.Server == waTypes.GroupServer {
		return "group"
	}
	return "user"
}

func (p *encryptedProbe) close() {
	p.cancel()
	p.client.Disconnect()
	p.checkpoint()
	p.db.Close()
}
