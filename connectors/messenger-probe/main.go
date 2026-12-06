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
	if len(os.Args) > 1 && (os.Args[1] == "--g49-themes" || os.Args[1] == "--g49-theme-watch" || os.Args[1] == "--g49-read-theme" || os.Args[1] == "--g49-theme-sample" || os.Args[1] == "--mute-watch") {
		zerolog.SetGlobalLevel(zerolog.Disabled)
	}
	if len(os.Args) > 1 && os.Args[1] == "--g2" {
		runProduct()
		return
	}
	if len(os.Args) > 1 && os.Args[1] == "--self-check" {
		emit(map[string]any{"event": "self_check", "status": "passed", "matrixRequiredForLoadMessagesPage": false,
			"e2eeTested": false, "networkUsed": false})
		return
	}
	if len(os.Args) > 1 && (os.Args[1] == "--g47-mailboxes" || os.Args[1] == "--g47-mailbox-pages" || os.Args[1] == "--g47-mailbox-routes" || os.Args[1] == "--g47-pending-pages" || os.Args[1] == "--g47-read-pending" || os.Args[1] == "--g47-read-spam" || os.Args[1] == "--g47-spam-pages" || os.Args[1] == "--g47-read-archived" || os.Args[1] == "--g47-archived-pages" || os.Args[1] == "--g47-mailbox-history") {
		zerolog.SetGlobalLevel(zerolog.Disabled)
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
		Folder        string                            `json:"folder"`
		Thread        string                            `json:"thread"`
		KnownThemeID  string                            `json:"knownThemeId"`
		Before        *mailboxHistoryCursor             `json:"before"`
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
	if len(os.Args) > 1 && os.Args[1] == "--mute-watch" {
		probeMute(ctx, client, table)
		return
	}
	if len(os.Args) > 1 && (os.Args[1] == "--g49-themes" || os.Args[1] == "--g49-theme-watch") {
		duration := 22 * time.Second
		if os.Args[1] == "--g49-theme-watch" {
			duration = 150 * time.Second
		}
		probeThemes(ctx, client, table, duration)
		return
	}
	if len(os.Args) > 1 && os.Args[1] == "--g49-read-theme" {
		theme := fetchConversationTheme(ctx, client, table, auth.Thread, auth.KnownThemeID, gate)
		if theme != nil && !theme.Same && theme.ID != "0" && theme.QuickEmoji == "" {
			theme.QuickEmoji = readEncryptedThemeEmoji(ctx, client, auth.Thread, auth.HistoryDevice, theme)
		}
		emit(theme)
		return
	}
	if len(os.Args) > 1 && os.Args[1] == "--g49-theme-sample" {
		probe := newThemeProbe()
		probe.observe(table)
		for _, row := range probe.threads {
			if row.id > 0 {
				definition := fetchThemeDefinition(ctx, client.GetHTTP(), fmt.Sprint(row.id), gate, true)
				if definition == nil {
					emit(map[string]bool{"matched": false})
					continue
				}
				emit(map[string]bool{"matched": true, "light": definition.Light != nil, "dark": definition.Dark != nil,
					"background": definition.Light != nil && (len(definition.Light.Colors) != 0 || definition.Light.Image != "") ||
						definition.Dark != nil && (len(definition.Dark.Colors) != 0 || definition.Dark.Image != "")})
			}
		}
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
	if len(os.Args) > 1 && os.Args[1] == "--g47-mailboxes" {
		emit(observeMailboxes(table))
		return
	}
	if len(os.Args) > 1 && os.Args[1] == "--g47-mailbox-history" {
		defer client.Disconnect()
		var folder mailboxFolder
		switch auth.Folder {
		case "archived":
			folder = archivedFolder
		case "spam":
			folder = spamFolder
		case "pending":
			folder = pendingFolder
		default:
			emit(nil)
			return
		}
		if auth.Before != nil && (auth.Before.Time <= 0 || auth.Before.ID == "" || len(auth.Before.ID) > 512) {
			emit(nil)
			return
		}
		updates := mailboxUpdates(client)
		mailbox := readMailboxOnConnection(ctx, client, table, folder, nil, updates)
		for _, row := range mailbox.Threads {
			if row.ID == auth.Thread && !row.Encrypted {
				emit(fetchMailboxHistory(ctx, client, row.ID, auth.Before, updates))
				return
			}
		}
		emit(nil)
		return
	}
	if len(os.Args) > 1 && os.Args[1] == "--g47-mailbox-pages" {
		probeMailboxPages(ctx, client, table)
		return
	}
	if len(os.Args) > 1 && (os.Args[1] == "--g47-pending-pages" || os.Args[1] == "--g47-spam-pages" || os.Args[1] == "--g47-archived-pages") {
		folder := pendingFolder
		switch os.Args[1] {
		case "--g47-spam-pages":
			folder = spamFolder
		case "--g47-archived-pages":
			folder = archivedFolder
		}
		mailbox := readMailbox(ctx, client, table, folder, func(page map[string]any) { emit(page) })
		encrypted, withText := 0, 0
		for _, thread := range mailbox.Threads {
			if thread.Encrypted {
				encrypted++
			}
			if len(thread.Messages) > 0 || thread.Preview != "" {
				withText++
			}
		}
		emit(map[string]any{"complete": mailbox.Complete, "threads": len(mailbox.Threads), "encrypted": encrypted, "withText": withText})
		return
	}
	if len(os.Args) > 1 && os.Args[1] == "--g47-read-pending" {
		emit(readMailbox(ctx, client, table, pendingFolder, nil))
		return
	}
	if len(os.Args) > 1 && os.Args[1] == "--g47-read-spam" {
		emit(readMailbox(ctx, client, table, spamFolder, nil))
		return
	}
	if len(os.Args) > 1 && os.Args[1] == "--g47-read-archived" {
		emit(readMailbox(ctx, client, table, archivedFolder, nil))
		return
	}
	if len(os.Args) > 1 && os.Args[1] == "--g47-mailbox-routes" {
		probeMailboxRoutes(ctx, client)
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
	encrypted, encryptedErr := startEncrypted(ctx, client, jar.GetUserID(), auth.DeviceStore, auth.HistoryDevice, gate, nil)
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
