use crate::{
    AppState,
    database::Database,
    domain::check_version,
    error::{AppError, CoreError},
    media_store::unix_seconds,
};
use rusqlite::{OptionalExtension, params};
use serde::{Deserialize, Serialize};
use serde_json::{Value, json};

#[derive(Clone, Copy, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum RequestDirection {
    Incoming,
    Outgoing,
}

impl RequestDirection {
    fn key(self) -> &'static str {
        match self {
            Self::Incoming => "incoming",
            Self::Outgoing => "outgoing",
        }
    }
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields, rename_all = "camelCase")]
pub(crate) struct RequestProfile {
    source_id: String,
    display_name: String,
    profile_name: String,
    message: String,
    source_time: Option<i64>,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct FriendRequest {
    contact_id: String,
    name: String,
    message: String,
    source_time: Option<i64>,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct RequestList {
    requests: Vec<FriendRequest>,
    sync_state: String,
    last_success: Option<i64>,
}

impl Database {
    pub(crate) fn queue_zalo_directory_refresh(
        &self,
        account: &str,
        refresh_contacts: bool,
    ) -> Result<bool, CoreError> {
        if !matches!(
            self.directory_account(account)?,
            (crate::domain::Platform::Zalo, true)
        ) {
            return Err(CoreError::Invalid);
        }
        self.expire_friend_requests(account)?;
        self.expire_contacts(account)?;
        let syncing: bool = self.connection.query_row(
            "SELECT EXISTS(SELECT 1 FROM friend_request_sync WHERE account_id=?1 AND state='syncing')
                OR (?2 AND EXISTS(SELECT 1 FROM contact_sync WHERE account_id=?1 AND state='syncing'))",
            params![account, refresh_contacts],
            |row| row.get(0),
        )?;
        if syncing {
            return Ok(false);
        }
        if refresh_contacts {
            self.queue_contact_sync(account, true)?;
        }
        self.queue_friend_requests(account, RequestDirection::Incoming)?;
        self.queue_friend_requests(account, RequestDirection::Outgoing)?;
        Ok(true)
    }
    fn expire_friend_requests(&self, account: &str) -> Result<(), CoreError> {
        self.connection.execute(
            "UPDATE friend_request_sync SET state='failed'
             WHERE account_id=?1 AND state IN ('queued','syncing') AND updated_at<?2",
            params![account, unix_seconds() - 120],
        )?;
        Ok(())
    }

    pub(crate) fn interrupt_friend_requests(&self, account: &str) -> Result<(), CoreError> {
        self.connection.execute(
            "UPDATE friend_request_sync SET state='failed'
             WHERE account_id=?1 AND state IN ('queued','syncing')",
            [account],
        )?;
        Ok(())
    }

    fn queue_friend_requests(
        &self,
        account: &str,
        direction: RequestDirection,
    ) -> Result<(), CoreError> {
        if !self.directory_account(account)?.1 {
            return Err(CoreError::Invalid);
        }
        self.expire_friend_requests(account)?;
        self.connection.execute(
            "INSERT INTO friend_request_sync(account_id,direction,request_id,state,updated_at)
             VALUES(?1,?2,?3,'queued',?4)
             ON CONFLICT(account_id,direction) DO UPDATE SET
               request_id=excluded.request_id,state='queued',updated_at=excluded.updated_at
             WHERE friend_request_sync.state NOT IN ('queued','syncing')",
            params![
                account,
                direction.key(),
                uuid::Uuid::new_v4().to_string(),
                unix_seconds()
            ],
        )?;
        Ok(())
    }

    pub(crate) fn claim_friend_requests(&self, account: &str) -> Result<Option<Value>, CoreError> {
        self.expire_friend_requests(account)?;
        let run: Option<(String, String)> = self
            .connection
            .query_row(
                "SELECT request_id,direction FROM friend_request_sync
             WHERE account_id=?1 AND state='queued' AND NOT EXISTS
             (SELECT 1 FROM friend_request_sync running WHERE running.account_id=?1 AND running.state='syncing')
             AND NOT EXISTS(SELECT 1 FROM contact_sync WHERE account_id=?1 AND state='syncing')
             ORDER BY updated_at,direction LIMIT 1",
                [account],
                |r| Ok((r.get(0)?, r.get(1)?)),
            )
            .optional()?;
        let Some((request, direction)) = run else {
            return Ok(None);
        };
        self.connection.execute(
            "UPDATE friend_request_sync SET state='syncing',updated_at=?2 WHERE request_id=?1",
            params![request, unix_seconds()],
        )?;
        Ok(Some(
            json!({"version":2,"kind":"friend_requests_sync","requestId":request,"direction":direction}),
        ))
    }

    pub(crate) fn ingest_friend_requests(
        &mut self,
        account: &str,
        request: &str,
        direction: RequestDirection,
        rows: Option<&[RequestProfile]>,
    ) -> Result<(), CoreError> {
        if uuid::Uuid::parse_str(request).is_err() {
            return Err(CoreError::Protocol);
        }
        self.directory_account(account)?;
        let direction = direction.key();
        let tx = self.connection.transaction()?;
        let now = unix_seconds();
        let valid: bool = tx.query_row(
            "SELECT EXISTS(SELECT 1 FROM friend_request_sync
             WHERE account_id=?1 AND direction=?2 AND request_id=?3 AND state='syncing' AND updated_at>=?4)",
            params![account,direction,request,now - 120], |r| r.get(0),
        )?;
        if !valid {
            return Ok(());
        }
        if let Some(rows) = rows {
            let mut seen = std::collections::HashSet::new();
            if rows.len() > 5000
                || rows.iter().any(|row| {
                    row.source_id.is_empty()
                        || row.source_id.len() > 128
                        || row.source_id.starts_with('0')
                        || !row.source_id.bytes().all(|b| b.is_ascii_digit())
                        || row.display_name.len() > 4096
                        || row.profile_name.len() > 4096
                        || row.message.len() > 16384
                        || row.source_time.is_some_and(|time| time < 0)
                        || !seen.insert(&row.source_id)
                })
            {
                return Err(CoreError::Protocol);
            }
            tx.execute(
                "DELETE FROM friend_requests WHERE direction=?2 AND contact_id IN
                 (SELECT id FROM contacts WHERE account_id=?1)",
                params![account, direction],
            )?;
            for row in rows {
                tx.execute(
                    "INSERT INTO contacts(id,account_id,source_id,display_name,profile_name,search_name,present)
                     VALUES(?1,?2,?3,'','','',0) ON CONFLICT(account_id,source_id) DO NOTHING",
                    params![uuid::Uuid::new_v4().to_string(),account,row.source_id],
                )?;
                tx.execute(
                    "INSERT INTO friend_requests(contact_id,direction,display_name,profile_name,message,source_time)
                     SELECT id,?3,?4,?5,?6,?7 FROM contacts WHERE account_id=?1 AND source_id=?2",
                    params![account,row.source_id,direction,row.display_name,row.profile_name,row.message,row.source_time],
                )?;
            }
        }
        tx.execute(
            "UPDATE friend_request_sync SET state=CASE WHEN ?2 THEN 'ready' ELSE 'failed' END,
             updated_at=?3,last_success=CASE WHEN ?2 THEN ?3 ELSE last_success END WHERE request_id=?1",
            params![request,rows.is_some(),now],
        )?;
        tx.commit()?;
        Ok(())
    }

    fn friend_requests(
        &self,
        account: &str,
        direction: RequestDirection,
    ) -> Result<RequestList, CoreError> {
        let (platform, _) = self.directory_account(account)?;
        self.expire_friend_requests(account)?;
        let direction = direction.key();
        let (sync_state, last_success) = self.connection.query_row(
            "SELECT state,last_success FROM friend_request_sync WHERE account_id=?1 AND direction=?2",
            params![account,direction], |r| Ok((r.get(0)?,r.get(1)?)),
        ).optional()?.unwrap_or(("idle".into(),None));
        let mut query = self.connection.prepare(
            "SELECT c.id,coalesce(nullif(f.display_name,''),nullif(f.profile_name,''),?3),
             f.message,f.source_time FROM friend_requests f JOIN contacts c ON c.id=f.contact_id
             WHERE c.account_id=?1 AND f.direction=?2 ORDER BY f.source_time DESC,2,c.id",
        )?;
        let requests = query
            .query_map(
                params![
                    account,
                    direction,
                    if platform == crate::domain::Platform::Zalo {
                        "Người dùng Zalo"
                    } else {
                        "Người dùng Messenger"
                    }
                ],
                |r| {
                    Ok(FriendRequest {
                        contact_id: r.get(0)?,
                        name: r.get(1)?,
                        message: r.get(2)?,
                        source_time: r.get(3)?,
                    })
                },
            )?
            .collect::<Result<_, _>>()?;
        Ok(RequestList {
            requests,
            sync_state,
            last_success,
        })
    }
}

#[tauri::command]
pub fn get_friend_requests(
    version: u8,
    account_id: String,
    direction: RequestDirection,
    state: tauri::State<'_, AppState>,
) -> Result<RequestList, AppError> {
    check_version(version)?;
    state
        .db
        .lock()
        .map_err(|_| CoreError::Storage)?
        .friend_requests(&account_id, direction)
        .map_err(Into::into)
}

#[tauri::command]
pub fn refresh_friend_requests(
    version: u8,
    account_id: String,
    direction: RequestDirection,
    state: tauri::State<'_, AppState>,
) -> Result<(), AppError> {
    check_version(version)?;
    let platform = state
        .db
        .lock()
        .map_err(|_| CoreError::Storage)?
        .directory_account(&account_id)?
        .0;
    let connector = if platform == crate::domain::Platform::Zalo {
        &state.live
    } else {
        &state.messenger
    };
    if connector.status(&state.vault)?.phase != "connected" {
        return Err(CoreError::Connector.into());
    }
    state
        .db
        .lock()
        .map_err(|_| CoreError::Storage)?
        .queue_friend_requests(&account_id, direction)
        .map_err(Into::into)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    #[ignore = "read-only live Messenger probe; requires HINBOX_G42_VAULT and a built sidecar"]
    fn messenger_contact_limits_live() {
        run_messenger_probe(
            "--g42-contacts",
            &[
                "coverage",
                "limit",
                "uniqueContacts",
                "explicitFriends",
                "unknownRelationships",
                "relationship",
                "conflictingRelationships",
                "insertRows",
                "verifyRows",
                "overlapWithFirst",
            ],
        );
    }

    #[test]
    #[ignore = "read-only live Facebook web probe; requires HINBOX_G42_VAULT and a built sidecar"]
    fn facebook_friend_pages_live() {
        run_messenger_probe(
            "--g42-friends-web",
            &[
                "page",
                "statusCode",
                "bytes",
                "loginForm",
                "friendingModules",
                "requestListModule",
                "friendListModule",
                "relationshipField",
                "paginationField",
                "connections",
                "rows",
                "total",
                "hasNext",
                "hasCursor",
                "id",
                "name",
                "url",
                "profile_picture",
                "friendship_status",
                "target",
                "requester",
                "profile",
                "query",
                "assets",
                "document",
                "argument",
                "expression",
                "errorCode",
                "pages",
                "duplicates",
                "invalidRows",
                "ordinary",
                "encrypted",
                "terminal",
                "users",
                "restricted",
                "nullNodes",
                "opaqueIds",
            ],
        );
    }

    #[test]
    #[ignore = "read-only product invitation reader; requires HINBOX_G42_VAULT and a built sidecar"]
    fn messenger_request_reader_live() {
        run_messenger_probe("--g42-request-reader", &["rows"]);
    }

    #[test]
    #[ignore = "read-only product friends reader; requires HINBOX_G42_VAULT and a built sidecar"]
    fn messenger_friends_reader_live() {
        run_messenger_probe("--g42-friends-reader", &["rows"]);
    }

    #[test]
    #[ignore = "read-only recipient mapping probe; requires HINBOX_G42_VAULT and a built sidecar"]
    fn messenger_chat_targets_live() {
        run_messenger_probe(
            "--g42-chat-targets",
            &["candidates", "profileMatches", "nameMatches", "jidMatches"],
        );
    }

    fn run_messenger_probe(argument: &str, allowed_fields: &[&str]) {
        use std::{
            io::Write,
            process::{Command, Stdio},
        };
        let vault = crate::vault::Vault::new(
            std::env::var_os("HINBOX_G42_VAULT")
                .expect("Set HINBOX_G42_VAULT")
                .into(),
        )
        .unwrap();
        let (_, session) = vault
            .restore("messenger-primary")
            .unwrap()
            .expect("Messenger session missing");
        let input = zeroize::Zeroizing::new(
            serde_json::to_vec(&json!({"cookies": session["cookies"]})).unwrap(),
        );
        let binary = std::path::Path::new(env!("CARGO_MANIFEST_DIR"))
            .join("../connectors/messenger-probe/bin/messenger-g2.exe");
        let mut process = Command::new(binary)
            .arg(argument)
            .stdin(Stdio::piped())
            .stdout(Stdio::piped())
            .stderr(Stdio::null())
            .spawn()
            .unwrap();
        let mut stdin = process.stdin.take().unwrap();
        stdin.write_all(&input).unwrap();
        stdin.write_all(b"\n").unwrap();
        drop(stdin);
        let output = process.wait_with_output().unwrap();
        assert!(output.status.success());
        assert!(!output.stdout.is_empty());
        for line in String::from_utf8(output.stdout).unwrap().lines() {
            let evidence: Value = serde_json::from_str(line).expect("Invalid probe output");
            let fields = evidence.as_object().expect("Invalid probe output");
            for (key, value) in fields {
                assert!(
                    ["event", "state", "code"].contains(&key.as_str())
                        || allowed_fields.contains(&key.as_str())
                );
                assert!(
                    value.is_number()
                        || value.as_str().is_some_and(|s| {
                            match key.as_str() {
                                "query" => {
                                    s.starts_with("FriendingComet") || s.starts_with("CometFriends")
                                }
                                "document" => s.bytes().all(|b| b.is_ascii_digit()),
                                "argument" => {
                                    s.bytes().all(|b| b.is_ascii_alphanumeric() || b == b'_')
                                }
                                _ => s.bytes().all(|b| b.is_ascii_lowercase() || b == b'_'),
                            }
                        })
                );
            }
            println!("{evidence}");
        }
    }

    #[test]
    fn zalo_directory_refresh_waits_for_running_reads_and_queues_both_directions() {
        let temp = tempfile::tempdir().unwrap();
        let mut db = Database::open(&temp.path().join("db.sqlite3")).unwrap();
        let zalo = db.provider_account("zalo", "100", "Zalo").unwrap();
        let messenger = db
            .provider_account("messenger", "200", "Messenger")
            .unwrap();
        assert!(db.queue_zalo_directory_refresh(&messenger, true).is_err());

        assert!(db.queue_zalo_directory_refresh(&zalo, false).unwrap());
        let incoming = db.claim_friend_requests(&zalo).unwrap().unwrap();
        assert_eq!(incoming["direction"], "incoming");
        assert!(!db.queue_zalo_directory_refresh(&zalo, true).unwrap());
        db.ingest_friend_requests(
            &zalo,
            incoming["requestId"].as_str().unwrap(),
            RequestDirection::Incoming,
            Some(&[]),
        )
        .unwrap();

        assert!(db.queue_zalo_directory_refresh(&zalo, true).unwrap());
        for direction in [RequestDirection::Incoming, RequestDirection::Outgoing] {
            assert_eq!(
                db.friend_requests(&zalo, direction).unwrap().sync_state,
                "queued"
            );
        }
        let contact_state: String = db
            .connection
            .query_row(
                "SELECT state FROM contact_sync WHERE account_id=?1",
                [&zalo],
                |row| row.get(0),
            )
            .unwrap();
        assert_eq!(contact_state, "queued");
        assert!(db.claim_friend_requests(&messenger).unwrap().is_none());
    }

    #[test]
    fn messenger_requests_are_account_scoped_and_open_local_peer_targets() {
        let temp = tempfile::tempdir().unwrap();
        let mut db = Database::open(&temp.path().join("db.sqlite3")).unwrap();
        let zalo = db.provider_account("zalo", "100", "Zalo").unwrap();
        let messenger = db
            .provider_account("messenger", "300", "Messenger")
            .unwrap();
        let begin = |db: &Database, account: &str| {
            db.queue_friend_requests(account, RequestDirection::Incoming)
                .unwrap();
            db.claim_friend_requests(account).unwrap().unwrap()["requestId"]
                .as_str()
                .unwrap()
                .to_owned()
        };
        let run = begin(&db, &messenger);
        db.queue_friend_requests(&messenger, RequestDirection::Outgoing)
            .unwrap();
        assert!(db.claim_friend_requests(&messenger).unwrap().is_none());
        let rows = [RequestProfile {
            source_id: "200".into(),
            display_name: "Messenger request".into(),
            profile_name: "".into(),
            message: "".into(),
            source_time: None,
        }];
        db.ingest_friend_requests(&zalo, &run, RequestDirection::Incoming, Some(&rows))
            .unwrap();
        assert!(
            db.friend_requests(&zalo, RequestDirection::Incoming)
                .unwrap()
                .requests
                .is_empty()
        );
        db.ingest_friend_requests(&messenger, &run, RequestDirection::Incoming, Some(&rows))
            .unwrap();
        let list = db
            .friend_requests(&messenger, RequestDirection::Incoming)
            .unwrap();
        assert_eq!(list.requests.len(), 1);
        assert_eq!(list.sync_state, "ready");
        assert!(db.open_contact(&list.requests[0].contact_id).is_ok());
        assert_eq!(db.contact_page(&messenger, "", 0).unwrap().total, 0);
        assert!(db.claim_friend_requests(&messenger).unwrap().is_some());
        db.interrupt_friend_requests(&messenger).unwrap();
        assert_eq!(
            db.friend_requests(&messenger, RequestDirection::Outgoing)
                .unwrap()
                .sync_state,
            "failed"
        );
        assert_eq!(
            db.friend_requests(&messenger, RequestDirection::Incoming)
                .unwrap()
                .requests
                .len(),
            1
        );
        let accounts = serde_json::to_value(db.contact_accounts().unwrap()).unwrap();
        assert!(
            accounts
                .as_array()
                .unwrap()
                .iter()
                .any(|a| a["platform"] == "messenger")
        );
    }

    #[test]
    fn snapshots_are_directional_and_failure_preserves_cache_and_chat_identity() {
        let temp = tempfile::tempdir().unwrap();
        let mut db = Database::open(&temp.path().join("db.sqlite3")).unwrap();
        let account = db.provider_account("zalo", "100", "Zalo").unwrap();
        let incoming = RequestDirection::Incoming;
        let outgoing = RequestDirection::Outgoing;
        let claim = |db: &Database, direction| {
            db.queue_friend_requests(&account, direction).unwrap();
            db.claim_friend_requests(&account).unwrap().unwrap()["requestId"]
                .as_str()
                .unwrap()
                .to_owned()
        };
        let first = claim(&db, incoming);
        let row = RequestProfile {
            source_id: "200".into(),
            display_name: "Bạn mới".into(),
            profile_name: "".into(),
            message: "Xin chào".into(),
            source_time: None,
        };
        db.ingest_friend_requests(&account, &first, incoming, Some(&[row]))
            .unwrap();
        let list = db.friend_requests(&account, incoming).unwrap();
        assert_eq!(list.sync_state, "ready");
        assert_eq!(list.requests[0].name, "Bạn mới");
        let contact = &list.requests[0].contact_id;
        let chat = serde_json::to_value(db.open_contact(contact).unwrap()).unwrap();
        assert_eq!(chat["conversation"]["title"], "Bạn mới");
        assert_eq!(chat["conversation"]["unread"], 0);
        assert!(
            serde_json::to_value(&list).unwrap()["requests"][0]
                .get("sourceId")
                .is_none()
        );
        assert_eq!(
            serde_json::to_value(db.contact_page(&account, "", 0).unwrap()).unwrap()["total"],
            0
        );

        let other = claim(&db, outgoing);
        db.ingest_friend_requests(&account, &other, outgoing, Some(&[]))
            .unwrap();
        assert_eq!(
            db.friend_requests(&account, outgoing)
                .unwrap()
                .requests
                .len(),
            0
        );
        let failure = claim(&db, incoming);
        db.ingest_friend_requests(&account, &first, incoming, Some(&[]))
            .unwrap();
        db.ingest_friend_requests(&account, &failure, incoming, None)
            .unwrap();
        let failed = db.friend_requests(&account, incoming).unwrap();
        assert_eq!(failed.sync_state, "failed");
        assert_eq!(failed.requests[0].contact_id, *contact);
        assert_eq!(failed.last_success, list.last_success);
        assert_eq!(
            serde_json::to_value(db.open_contact(contact).unwrap()).unwrap()["conversation"]["id"],
            chat["conversation"]["id"]
        );
        let empty = claim(&db, incoming);
        db.ingest_friend_requests(&account, &empty, incoming, Some(&[]))
            .unwrap();
        assert!(db.open_contact(contact).is_err());
    }
}
