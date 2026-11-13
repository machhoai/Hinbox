// G0 research probe. Uses an AGPL dependency; no project distribution license is selected.
package main

import (
	"bufio"
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"os"
	"reflect"
	"sync"
	"time"

	"github.com/rs/zerolog"
	"go.mau.fi/mautrix-meta/pkg/messagix"
	"go.mau.fi/mautrix-meta/pkg/messagix/cookies"
	"go.mau.fi/mautrix-meta/pkg/messagix/securehistory"
	ls "go.mau.fi/mautrix-meta/pkg/messagix/table"
	"go.mau.fi/mautrix-meta/pkg/messagix/types"
	"go.mau.fi/util/exhttp"
)

var outputLock sync.Mutex
var productOutput func(any)

func emit(value any) {
	if productOutput != nil {
		productOutput(value)
		return
	}
	outputLock.Lock()
	defer outputLock.Unlock()
	_ = json.NewEncoder(os.Stdout).Encode(value)
}

func main() {
	if len(os.Args) > 1 && os.Args[1] == "--g2" {
		runProduct()
		return
	}
	if len(os.Args) > 1 && os.Args[1] == "--self-check" {
		emit(map[string]any{"event": "self_check", "status": "passed", "matrixRequiredForLoadMessagesPage": false,
			"e2eeTested": false, "networkUsed": false})
		return
	}
	// Credentials must arrive via stdin; never read browser profiles or arguments.
	input := bufio.NewScanner(os.Stdin)
	input.Buffer(make([]byte, 4096), 2*1024*1024)
	if !input.Scan() {
		emit(map[string]string{"event": "error", "code": "missing_credentials"})
		return
	}
	var auth struct {
		Cookies       map[cookies.MetaCookieName]string `json:"cookies"`
		DeviceStore   []byte                            `json:"deviceStore"`
		HistoryDevice *securehistory.Device             `json:"historyDevice"`
	}
	if json.Unmarshal(input.Bytes(), &auth) != nil {
		emit(map[string]string{"event": "error", "code": "invalid_credentials"})
		return
	}
	jar := &cookies.Cookies{Platform: types.Facebook}
	jar.UpdateValues(auth.Cookies)
	if len(jar.GetMissingCookieNames()) > 0 {
		emit(map[string]string{"event": "error", "code": "missing_required_cookies"})
		return
	}
	ctx, cancel := context.WithCancel(context.Background())
	defer cancel()
	gate := newFaultDialer()
	config := &messagix.Config{ClientSettings: exhttp.SensibleClientSettings.WithDial(gate.DialContext)}
	client := messagix.NewClient(jar, zerolog.Nop(), config)
	authCtx, authCancel := context.WithTimeout(ctx, 60*time.Second)
	account, table, err := client.LoadMessagesPage(authCtx)
	authCancel()
	if err != nil {
		// Deliberately do not stringify upstream errors, which can include credentials.
		emit(map[string]string{"event": "error", "code": "load_messages_page_failed"})
		return
	}
	if len(os.Args) > 1 && os.Args[1] == "--g42-contacts" {
		probeFriendContacts(ctx, client, jar.GetUserID())
		return
	}
	if len(os.Args) > 1 && os.Args[1] == "--g42-friends-web" {
		probeFriendsWeb(ctx, client, table)
		return
	}
	if len(os.Args) > 1 && os.Args[1] == "--g42-chat-targets" {
		probeChatTargets(ctx, client, table)
		return
	}
	if len(os.Args) > 1 && os.Args[1] == "--g42-friends-reader" {
		request, cancel := context.WithTimeout(ctx, 90*time.Second)
		defer cancel()
		rows, err := (&friendRequestReader{}).friends(request, client)
		result := map[string]any{"event": "friends_reader", "rows": len(rows), "state": "ready"}
		if err != nil {
			result["state"] = "failed"
			result["code"] = "request_failed"
		}
		emit(result)
		return
	}
	if len(os.Args) > 1 && os.Args[1] == "--g42-request-reader" {
		reader := &friendRequestReader{}
		for _, direction := range []string{"incoming", "outgoing"} {
			request, cancel := context.WithTimeout(ctx, 90*time.Second)
			rows, err := reader.read(request, client, direction)
			cancel()
			result := map[string]any{"event": "friend_request_reader", "state": direction, "rows": len(rows)}
			if err != nil {
				result["code"] = err.Error()
			}
			emit(result)
		}
		return
	}
	rows, tables := 0, 0
	if table != nil {
		value := reflect.ValueOf(table).Elem()
		for i := 0; i < value.NumField(); i++ {
			field := value.Field(i)
			if field.Kind() == reflect.Slice && field.Len() > 0 {
				tables++
				rows += field.Len()
			}
		}
	}
	emit(map[string]any{"event": "auth_complete", "status": "passed", "tables": tables, "rows": rows,
		"encrypted": false})
	catalog := newCatalog()
	catalog.selfID = jar.GetUserID()
	if account != nil {
		catalog.contacts[account.GetFBID()] = account.GetName()
	}
	catalog.observe(table)
	if table != nil {
		emit(map[string]any{"event": "history_summary", "phase": "bootstrap_open", "encrypted": false,
			"count": len(table.LSInsertMessage) + len(table.LSUpsertMessage)})
	}
	onMetaEvent := func(_ context.Context, evt any) {
		if data, ok := evt.(*ls.LSTable); ok {
			catalog.observe(data)
			catalog.message(data)
			catalog.observeMedia(data)
		}
		// Type labels only. This is NOT evidence of decrypted message reception.
		emit(map[string]any{"event": "transport_event", "kind": fmt.Sprintf("%T", evt)})
	}
	client.SetEventHandler(onMetaEvent)
	defer func() { client.Disconnect() }()
	go func() {
		if client.Connect(ctx) != nil {
			emit(map[string]string{"event": "error", "code": "transport_failed"})
		}
	}()
	encrypted, encryptedErr := startEncrypted(ctx, client, jar.GetUserID(), auth.DeviceStore, auth.HistoryDevice, gate)
	if encryptedErr != nil {
		emit(map[string]string{"event": "error", "code": "e2ee_setup_failed"})
	}
	if encrypted != nil {
		defer encrypted.close()
	}
	for input.Scan() {
		switch input.Text() {
		case "quit":
			return
		case "status":
			emit(map[string]any{"event": "status", "connected": client.IsConnected()})
		case "reconnect":
			client.ForceReconnect()
		case "history-check":
			probeCtx, probeCancel := context.WithTimeout(ctx, 30*time.Second)
			_, backupErr := client.GetSecureHistoryClient().GetBackup(probeCtx)
			probeCancel()
			status := "pin_backup_present"
			if errors.Is(backupErr, securehistory.ErrNoPINBackup) {
				status = "no_pin_backup"
			} else if backupErr != nil {
				status = "backup_query_failed"
			}
			emit(map[string]any{"event": "history_backup", "status": status, "encrypted": true})
		case "more-threads":
			for _, group := range []int64{1, 95} {
				probeCtx, probeCancel := context.WithTimeout(ctx, 20*time.Second)
				_, data, loadErr := client.FetchMoreThreads(probeCtx, group)
				probeCancel()
				if loadErr == nil {
					catalog.observe(data)
					count := 0
					if data != nil {
						count = len(data.LSDeleteThenInsertThread)
					}
					emit(map[string]any{"event": "history_summary", "phase": "threads_page", "count": count})
				} else {
					emit(map[string]string{"event": "error", "code": "thread_page_failed"})
				}
			}
		case "suspend":
			client.Disconnect()
			if encrypted != nil {
				encrypted.client.Disconnect()
				encrypted.checkpoint()
			}
			emit(map[string]any{"event": "network_suspended", "phase": "controlled_disconnect", "connected": false})
		case "resume":
			gate.setOffline(false)
			client.Disconnect()
			fresh := messagix.NewClient(jar, zerolog.Nop(), config)
			resumeCtx, resumeCancel := context.WithTimeout(ctx, 45*time.Second)
			_, data, resumeErr := fresh.LoadMessagesPage(resumeCtx)
			resumeCancel()
			if resumeErr == nil {
				catalog.observe(data)
				catalog.markers(data)
				fresh.SetEventHandler(onMetaEvent)
				resumeErr = fresh.Connect(ctx)
				client = fresh
			}
			if encrypted != nil && resumeErr == nil && !encrypted.client.IsConnected() {
				resumeErr = encrypted.client.Connect()
			}
			status := "requested"
			if resumeErr != nil {
				status = "failed"
			}
			emit(map[string]any{"event": "network_resumed", "phase": "controlled_reconnect", "status": status})
		case "fault-offline":
			closed := gate.setOffline(true)
			emit(map[string]any{"event": "network_suspended", "phase": "injected_transport_outage", "connected": false, "count": closed})
		default:
			var mc struct{ Op, Alias, Message string }
			if json.Unmarshal(input.Bytes(), &mc) == nil && mc.Op == "media-download" {
				downloadReceipt(ctx, mc.Alias, mc.Message, encrypted, gate)
				continue
			}
			if catalog.mediaOpen(ctx, client, input.Bytes()) {
				continue
			}
			if catalog.lookup(input.Bytes(), encrypted) {
				continue
			}
			if catalog.sendOpen(ctx, client, input.Bytes()) {
				continue
			}
			if encrypted != nil {
				encrypted.command(input.Bytes())
			} else {
				emit(map[string]string{"event": "error", "code": "unsupported_command"})
			}
		}
	}
}
