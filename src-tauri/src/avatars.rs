use crate::{
    AppState,
    database::Database,
    domain::check_version,
    error::{AppError, CoreError},
    media_store::unix_seconds,
};
use base64::Engine;
use rusqlite::{OptionalExtension, params};
use serde::{Deserialize, Serialize};
use serde_json::{Value, json};
use sha2::{Digest, Sha256};

#[cfg(debug_assertions)]
pub fn diagnostics(db: &Database) {
    static LAST: std::sync::atomic::AtomicI64 = std::sync::atomic::AtomicI64::new(0);
    let now = unix_seconds();
    if LAST.swap(now, std::sync::atomic::Ordering::Relaxed) == now {
        return;
    }
    let rows = (|| -> Result<Vec<Value>, CoreError> {
        let mut query=db.connection.prepare("SELECT a.platform,v.kind,v.state,v.error_code,count(*) FROM avatar_cache v JOIN accounts a ON a.id=v.account_id GROUP BY a.platform,v.kind,v.state,v.error_code")?;
        Ok(query.query_map([],|r|Ok(json!({"platform":r.get::<_,String>(0)?,"kind":r.get::<_,String>(1)?,"state":r.get::<_,String>(2)?,"reason":r.get::<_,Option<String>>(3)?,"count":r.get::<_,i64>(4)?})))?.collect::<Result<Vec<_>,_>>()?)
    })();
    let value = match rows {
        Ok(rows) => json!({"pid":std::process::id(),"at":now,"storageError":false,"states":rows}),
        Err(_) => json!({"pid":std::process::id(),"at":now,"storageError":true}),
    };
    let _ = std::fs::write(
        std::path::Path::new(env!("CARGO_MANIFEST_DIR")).join("../.g2/avatar-runtime.json"),
        value.to_string(),
    );
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct AvatarView {
    pub id: Option<String>,
    pub file_id: Option<String>,
    pub state: String,
    pub reason: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    group: Option<GroupAvatar>,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct GroupAvatar {
    total: u16,
    members: Vec<GroupAvatarMember>,
    loading: bool,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct GroupAvatarMember {
    name: String,
    file_id: Option<String>,
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields, rename_all = "camelCase")]
pub struct Identity {
    pub source_id: String,
    pub kind: String,
}

impl Database {
    pub fn avatar(
        &mut self,
        conversation: &str,
        message: Option<&str>,
        refresh: bool,
    ) -> Result<AvatarView, CoreError> {
        if conversation.len() > 128 || message.is_some_and(|m| m.len() > 128) {
            return Err(CoreError::Invalid);
        }
        let (account, mut source, mut kind, fixture, zalo): (String, String, String, bool, bool) =
            self.connection.query_row(
                "SELECT c.account_id,c.source_id,c.kind,c.fixture,a.platform='zalo'
                 FROM conversations c JOIN accounts a ON a.id=c.account_id WHERE c.id=?1",
                [conversation],
                |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?, r.get(3)?, r.get(4)?)),
            )?;
        if fixture {
            return Ok(AvatarView {
                id: None,
                file_id: None,
                state: "unavailable".into(),
                reason: Some("invalid_identity".into()),
                group: None,
            });
        }
        if let Some(message) = message {
            let (sender, own): (String, bool) = self.connection.query_row(
                "SELECT sender_source,self_sent FROM messages WHERE id=?1 AND conversation_id=?2",
                params![message, conversation],
                |r| Ok((r.get(0)?, r.get(1)?)),
            )?;
            if own {
                source = self.connection.query_row(
                    "SELECT source_id FROM accounts WHERE id=?1",
                    [&account],
                    |r| r.get(0),
                )?;
            } else if !sender.is_empty() {
                source = sender;
            } else if kind == "group" {
                return Ok(AvatarView {
                    id: None,
                    file_id: None,
                    state: "unavailable".into(),
                    reason: Some("invalid_identity".into()),
                    group: None,
                });
            }
            kind = "user".into();
        }
        let mut avatar = self.avatar_identity(&account, &source, &kind, refresh)?;
        if zalo && kind == "group" && avatar.file_id.is_none() && avatar.reason.is_some() {
            avatar.group = self.zalo_group_avatar(&account, &source)?;
        }
        Ok(avatar)
    }

    fn zalo_group_avatar(
        &mut self,
        account: &str,
        thread: &str,
    ) -> Result<Option<GroupAvatar>, CoreError> {
        let total: Option<u16> = self
            .connection
            .query_row(
                "SELECT total FROM zalo_group_member_counts WHERE account_id=?1 AND thread_id=?2",
                params![account, thread],
                |row| row.get(0),
            )
            .optional()?;
        let Some(total) = total else { return Ok(None) };
        let limit = if total > 4 { 3 } else { total };
        let selected = {
            let mut query = self.connection.prepare(
                "SELECT m.source_id,coalesce(nullif(m.name,''),nullif(c.profile_name,''),c.display_name,'')
                 FROM conversation_members m
                 LEFT JOIN contacts c ON c.account_id=m.account_id AND c.source_id=m.source_id
                 WHERE m.account_id=?1 AND m.thread_id=?2 AND m.kind='group'
                 ORDER BY m.source_id LIMIT ?3",
            )?;
            query
                .query_map(params![account, thread, limit], |row| {
                    Ok((row.get::<_, String>(0)?, row.get::<_, String>(1)?))
                })?
                .collect::<Result<Vec<_>, _>>()?
        };
        if selected.is_empty() {
            return Ok(None);
        }
        let mut group = GroupAvatar {
            total,
            members: Vec::with_capacity(usize::from(limit)),
            loading: false,
        };
        for (source, name) in selected {
            let avatar = self.avatar_identity(account, &source, "user", false)?;
            group.loading |=
                avatar.file_id.is_none() && matches!(avatar.state.as_str(), "pending" | "fetching");
            group.members.push(GroupAvatarMember {
                name,
                file_id: avatar.file_id,
            });
        }
        Ok(Some(group))
    }

    pub(crate) fn avatar_identity(
        &mut self,
        account: &str,
        source: &str,
        kind: &str,
        refresh: bool,
    ) -> Result<AvatarView, CoreError> {
        let now = unix_seconds();
        self.connection.execute(
            "INSERT OR IGNORE INTO avatar_cache(id,account_id,source_id,kind) VALUES(?1,?2,?3,?4)",
            params![uuid::Uuid::new_v4().to_string(), account, source, kind],
        )?;
        let (id, mut file, checked, retry, state, requested):(String,Option<String>,i64,i64,String,i64)=self.connection.query_row("SELECT id,file_id,checked_at,retry_after,state,requested_at FROM avatar_cache WHERE account_id=?1 AND source_id=?2 AND kind=?3",params![account,source,kind],|r|Ok((r.get(0)?,r.get(1)?,r.get(2)?,r.get(3)?,r.get(4)?,r.get(5)?)))?;
        if let Some(file_id) = &file
            && !self
                .media_store
                .as_ref()
                .is_some_and(|s| s.path(file_id).is_ok_and(|p| p.is_file()))
        {
            file = None;
            self.connection.execute(
                "UPDATE avatar_cache SET file_id=NULL,checked_at=0 WHERE id=?1",
                [&id],
            )?;
        }
        let active = state == "fetching" && now - requested < 75;
        let stale = checked == 0
            || now - checked >= 3600
            || (file.is_none() && state == "ready")
            || (state == "unavailable" && retry <= now);
        // Refresh an image that failed to render at most once per five minutes.
        let due = stale || (refresh && now - checked >= 300);
        let state = if !active && retry <= now && due {
            self.connection.execute(
                "UPDATE avatar_cache SET state='pending',request_id=NULL WHERE id=?1",
                [&id],
            )?;
            "pending".into()
        } else {
            state
        };
        Ok(AvatarView {
            id: Some(id.clone()),
            file_id: file,
            state,
            reason: self.connection.query_row(
                "SELECT error_code FROM avatar_cache WHERE id=?1",
                [&id],
                |r| r.get(0),
            )?,
            group: None,
        })
    }
    pub fn claim_avatar(&self, account: &str) -> Result<Option<Value>, CoreError> {
        let now = unix_seconds();
        let count:i64=self.connection.query_row("SELECT count(*) FROM avatar_cache WHERE account_id=?1 AND state='fetching' AND requested_at>?2",params![account,now-75],|r|r.get(0))?;
        if count >= 4 {
            return Ok(None);
        }
        let item:Option<(String,String,String)>=self.connection.query_row("SELECT id,source_id,kind FROM avatar_cache WHERE account_id=?1 AND state='pending' ORDER BY requested_at,id LIMIT 1",[account],|r|Ok((r.get(0)?,r.get(1)?,r.get(2)?))).optional()?;
        let Some((id, source, kind)) = item else {
            return Ok(None);
        };
        let request = uuid::Uuid::new_v4().to_string();
        self.connection.execute(
            "UPDATE avatar_cache SET state='fetching',request_id=?2,requested_at=?3 WHERE id=?1",
            params![id, request, now],
        )?;
        Ok(Some(
            json!({"version":2,"kind":"avatar","id":id,"requestId":request,"sourceId":source,"scope":kind}),
        ))
    }
    #[cfg(test)]
    pub fn finish_avatar(
        &mut self,
        account: &str,
        id: &str,
        request: &str,
        data: Option<&str>,
    ) -> Result<(), CoreError> {
        self.finish_avatar_result(account, id, request, data, None)
    }
    pub fn finish_avatar_result(
        &mut self,
        account: &str,
        id: &str,
        request: &str,
        data: Option<&str>,
        reason: Option<&str>,
    ) -> Result<(), CoreError> {
        let current:Option<Option<String>>=self.connection.query_row("SELECT file_id FROM avatar_cache WHERE id=?1 AND account_id=?2 AND request_id=?3 AND state='fetching'",params![id,account,request],|r|r.get(0)).optional()?;
        let Some(current) = current else {
            return Ok(());
        }; // Late result from a previous connection/identity.
        let now = unix_seconds();
        let result = (|| -> Result<Option<String>, CoreError> {
            let Some(data) = data else { return Ok(None) };
            if data.len() > 2_800_000 {
                return Err(CoreError::Protocol);
            }
            let bytes = base64::engine::general_purpose::STANDARD
                .decode(data)
                .map_err(|_| CoreError::Protocol)?;
            if bytes.len() > 2 * 1024 * 1024 || bytes.is_empty() {
                return Err(CoreError::Protocol);
            }
            let bytes = crate::image_decode::browser_image(&bytes)?;
            let (mime, kind) = crate::media_store::detect(&bytes, "avatar");
            if kind != "image"
                || !["image/png", "image/jpeg", "image/webp", "image/gif"].contains(&mime.as_str())
            {
                return Err(CoreError::Protocol);
            }
            let hash = format!("{:x}", Sha256::digest(&bytes));
            if let Some(current) = &current {
                let same: bool = self.connection.query_row(
                    "SELECT EXISTS(SELECT 1 FROM media_files WHERE id=?1 AND sha256=?2)",
                    params![current, hash],
                    |r| r.get(0),
                )?;
                if same {
                    return Ok(Some(current.clone()));
                }
            }
            let store = self.media_store.clone().ok_or(CoreError::Storage)?;
            Ok(Some(store.stage(self, "avatar", &bytes, "cache")?.id))
        })();
        let error_code = match &result {
            Ok(Some(_)) => None,
            Ok(None) => Some(
                reason
                    .filter(|r| {
                        [
                            "missing_metadata",
                            "no_photo",
                            "invalid_identity",
                            "invalid_url",
                            "metadata_failed",
                            "download_failed",
                            "rate_limited",
                        ]
                        .contains(r)
                    })
                    .unwrap_or("download_failed"),
            ),
            Err(CoreError::Protocol) => Some("invalid_image"),
            Err(CoreError::DiskFull) => Some("disk_full"),
            Err(_) => Some("storage_failed"),
        };
        let file = result.ok().flatten();
        self.connection.execute("UPDATE avatar_cache SET file_id=COALESCE(?2,file_id),checked_at=?3,retry_after=?4,state=?5,request_id=NULL,error_code=?6 WHERE id=?1",params![id,file,now,if file.is_some(){0}else{now+300},if file.is_some(){"ready"}else{"unavailable"},error_code])?;
        Ok(())
    }
    pub fn clear_avatar(&self, account: &str, id: &str, request: &str) -> Result<(), CoreError> {
        self.connection.execute("UPDATE avatar_cache SET file_id=NULL WHERE account_id=?1 AND id=?2 AND request_id=?3 AND state='fetching'",params![account,id,request])?;
        Ok(())
    }
    pub fn invalidate_avatars(
        &self,
        account: &str,
        identities: &[Identity],
    ) -> Result<(), CoreError> {
        if identities.len() > 200
            || identities.iter().any(|i| {
                i.source_id.is_empty()
                    || i.source_id.len() > 128
                    || !["user", "group"].contains(&i.kind.as_str())
            })
        {
            return Err(CoreError::Protocol);
        }
        for i in identities {
            self.connection.execute("UPDATE avatar_cache SET checked_at=0,retry_after=0,state='idle',request_id=NULL WHERE account_id=?1 AND source_id=?2 AND kind=?3",params![account,i.source_id,i.kind])?;
        }
        Ok(())
    }
}

#[tauri::command]
pub async fn get_avatar(
    version: u8,
    conversation_id: String,
    message_id: Option<String>,
    reader_key: Option<String>,
    refresh: Option<bool>,
    state: tauri::State<'_, AppState>,
) -> Result<AvatarView, AppError> {
    check_version(version)?;
    let db = state.db.clone();
    tauri::async_runtime::spawn_blocking(move || {
        let mut db = db.lock().map_err(|_| CoreError::Storage)?;
        let refresh = refresh.unwrap_or(false);
        let result = if let Some(key) = reader_key {
            let reader = db
                .messenger_read_markers(&conversation_id)?
                .into_iter()
                .find(|reader| reader.reader_key == key)
                .ok_or(CoreError::Invalid)?;
            db.avatar_identity(&reader.account, &reader.avatar_source, "user", refresh)
        } else {
            db.avatar(&conversation_id, message_id.as_deref(), refresh)
        };
        #[cfg(debug_assertions)]
        diagnostics(&db);
        result
    })
    .await
    .map_err(|_| CoreError::Storage)?
    .map_err(Into::into)
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::database::{LiveConversation, LiveMessage};
    fn setup() -> (tempfile::TempDir, Database, String, String, String) {
        let temp = tempfile::tempdir().unwrap();
        let mut db = Database::open(&temp.path().join("inbox.sqlite3")).unwrap();
        let account = db.provider_account("zalo", "owner", "Same name").unwrap();
        let other = db
            .provider_account("messenger", "owner", "Same name")
            .unwrap();
        for account in [&account, &other] {
            db.ingest_conversations(
                account,
                &[LiveConversation {
                    thread_id: "123".into(),
                    kind: "group".into(),
                    title: "Same name".into(),
                    source_time: 100,
                    preview: String::new(),
                }],
            )
            .unwrap();
        }
        let conversation: String = db
            .connection
            .query_row(
                "SELECT id FROM conversations WHERE account_id=?1",
                [&account],
                |r| r.get(0),
            )
            .unwrap();
        for id in ["one", "two", "unknown"] {
            db.ingest_live(
                &account,
                &uuid::Uuid::new_v4().to_string(),
                &[LiveMessage {
                    thread_id: "123".into(),
                    kind: "group".into(),
                    title: "Same name".into(),
                    source_id: id.into(),
                    body: "Test".into(),
                    sender_name: "Same name".into(),
                    source_time: 100,
                    self_sent: false,
                    historical: true,
                    content_type: "text".into(),
                }],
            )
            .unwrap();
        }
        db.connection
            .execute(
                "UPDATE messages SET sender_source='456' WHERE source_id!='unknown'",
                [],
            )
            .unwrap();
        (temp, db, account, other, conversation)
    }
    fn message(db: &Database, source: &str) -> String {
        db.connection
            .query_row(
                "SELECT id FROM messages WHERE source_id=?1",
                [source],
                |r| r.get(0),
            )
            .unwrap()
    }
    const PNG: &str = "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRZkAAAAASUVORK5CYII=";

    #[test]
    fn migration_from_eight_keeps_history_and_foreign_keys() {
        let (temp, db, _account, _other, _conversation) = setup();
        let count: i64 = db
            .connection
            .query_row("SELECT count(*) FROM messages", [], |r| r.get(0))
            .unwrap();
        db.connection
            .execute_batch("DROP TABLE message_link_previews; DROP TABLE messenger_themes; DROP TABLE conversation_members; DROP TABLE zalo_aliases; DROP TABLE friend_actions; DROP TABLE friend_requests; DROP TABLE friend_request_sync; DROP TABLE contact_staging; DROP TABLE contact_sync; DROP TABLE contacts; DROP TABLE avatar_cache; PRAGMA user_version=8;")
            .unwrap();
        drop(db);
        let db = Database::open(&temp.path().join("inbox.sqlite3")).unwrap();
        assert_eq!(
            db.stored_version().unwrap(),
            crate::database::SCHEMA_VERSION
        );
        assert_eq!(
            db.connection
                .query_row("SELECT count(*) FROM messages", [], |r| r.get::<_, i64>(0))
                .unwrap(),
            count
        );
        assert_eq!(
            db.connection
                .query_row("SELECT count(*) FROM pragma_foreign_key_check", [], |r| r
                    .get::<_, i64>(
                    0
                ))
                .unwrap(),
            0
        );
    }

    #[test]
    fn identity_cache_is_scoped_and_sender_is_not_group_or_name() {
        let (_temp, mut db, account, other, conversation) = setup();
        let one = message(&db, "one");
        let two = message(&db, "two");
        let unknown = message(&db, "unknown");
        let group = db.avatar(&conversation, None, false).unwrap();
        let sender = db.avatar(&conversation, Some(&one), false).unwrap();
        assert_ne!(group.id, sender.id);
        assert_eq!(
            sender.id,
            db.avatar(&conversation, Some(&two), false).unwrap().id
        );
        assert!(
            db.avatar(&conversation, Some(&unknown), false)
                .unwrap()
                .id
                .is_none()
        );
        let other_chat: String = db
            .connection
            .query_row(
                "SELECT id FROM conversations WHERE account_id=?1",
                [&other],
                |r| r.get(0),
            )
            .unwrap();
        assert_ne!(group.id, db.avatar(&other_chat, None, false).unwrap().id);
        assert!(db.avatar(&other_chat, Some(&one), false).is_err());
        let command = db.claim_avatar(&account).unwrap().unwrap();
        assert!(db.claim_avatar(&other).unwrap().is_some());
        assert!(["123", "456"].contains(&command["sourceId"].as_str().unwrap()));
    }
    #[test]
    fn zalo_group_avatar_uses_reported_total_and_queues_only_visible_members() {
        let (_temp, mut db, account, other, conversation) = setup();
        let snapshot = serde_json::from_value(json!({
            "threadId": "123",
            "complete": false,
            "totalMember": 11,
            "members": (1..=4).map(|id| json!({"sourceId": id.to_string(), "name": format!("Member {id}")})).collect::<Vec<_>>(),
        })).unwrap();
        db.ingest_zalo_member_snapshot(&account, &snapshot).unwrap();
        assert!(
            db.avatar(&conversation, None, false)
                .unwrap()
                .group
                .is_none()
        );
        let command = db.claim_avatar(&account).unwrap().unwrap();
        db.finish_avatar_result(
            &account,
            command["id"].as_str().unwrap(),
            command["requestId"].as_str().unwrap(),
            None,
            Some("no_photo"),
        )
        .unwrap();
        let group = db
            .avatar(&conversation, None, false)
            .unwrap()
            .group
            .unwrap();
        assert_eq!(group.total, 11);
        assert_eq!(group.members.len(), 3);
        assert_eq!(group.members[2].name, "Member 3");
        assert!(group.loading);
        let mut queued = Vec::new();
        while let Some(command) = db.claim_avatar(&account).unwrap() {
            assert_eq!(command["scope"], "user");
            queued.push(command["sourceId"].as_str().unwrap().to_owned());
        }
        queued.sort();
        assert_eq!(queued, ["1", "2", "3"]);
        assert!(db.claim_avatar(&other).unwrap().is_none());
    }

    #[test]
    fn transient_errors_keep_photo_but_explicit_removal_clears_it() {
        let (_temp, mut db, account, other, conversation) = setup();
        db.avatar(&conversation, None, false).unwrap();
        let cmd = db.claim_avatar(&account).unwrap().unwrap();
        db.finish_avatar(
            &account,
            cmd["id"].as_str().unwrap(),
            cmd["requestId"].as_str().unwrap(),
            Some(PNG),
        )
        .unwrap();
        let original = db.avatar(&conversation, None, false).unwrap().file_id;
        for clear in [false, true] {
            db.invalidate_avatars(
                &account,
                &[Identity {
                    source_id: "123".into(),
                    kind: "group".into(),
                }],
            )
            .unwrap();
            db.avatar(&conversation, None, false).unwrap();
            let cmd = db.claim_avatar(&account).unwrap().unwrap();
            let id = cmd["id"].as_str().unwrap();
            let request = cmd["requestId"].as_str().unwrap();
            db.clear_avatar(&other, id, request).unwrap();
            assert_eq!(
                db.avatar(&conversation, None, false).unwrap().file_id,
                original
            );
            if clear {
                db.clear_avatar(&account, id, request).unwrap();
            }
            db.finish_avatar(&account, id, request, None).unwrap();
            assert_eq!(
                db.avatar(&conversation, None, false).unwrap().file_id,
                if clear { None } else { original.clone() }
            );
        }
    }
    #[test]
    fn persist_image_reject_late_results_and_recover_cache_cleanup() {
        let (temp, mut db, account, other, conversation) = setup();
        let view = db.avatar(&conversation, None, false).unwrap();
        let command = db.claim_avatar(&account).unwrap().unwrap();
        let id = command["id"].as_str().unwrap();
        let request = command["requestId"].as_str().unwrap();
        db.finish_avatar(&other, id, request, Some(PNG)).unwrap();
        assert!(
            db.avatar(&conversation, None, false)
                .unwrap()
                .file_id
                .is_none()
        );
        db.finish_avatar(&account, id, "old-request", Some(PNG))
            .unwrap();
        db.finish_avatar(&account, id, request, Some(PNG)).unwrap();
        let cached = db.avatar(&conversation, None, false).unwrap();
        assert_eq!(cached.state, "ready");
        let file = cached.file_id.unwrap();
        let store = db.media_store.clone().unwrap();
        assert_eq!(
            store
                .prepare_read(&db, &file)
                .unwrap()
                .response(None)
                .unwrap()
                .status(),
            200
        );
        assert!(db.claim_avatar(&account).unwrap().is_none());
        drop(db);
        let mut db = Database::open(&temp.path().join("inbox.sqlite3")).unwrap();
        assert_eq!(
            db.avatar(&conversation, None, false)
                .unwrap()
                .file_id
                .as_deref(),
            Some(file.as_str())
        );
        db.invalidate_avatars(
            &account,
            &[Identity {
                source_id: "123".into(),
                kind: "group".into(),
            }],
        )
        .unwrap();
        assert_eq!(db.avatar(&conversation, None, false).unwrap().id, view.id);
        let cmd = db.claim_avatar(&account).unwrap().unwrap();
        db.invalidate_avatars(
            &account,
            &[Identity {
                source_id: "123".into(),
                kind: "group".into(),
            }],
        )
        .unwrap();
        db.finish_avatar(&account, id, cmd["requestId"].as_str().unwrap(), Some(PNG))
            .unwrap();
        assert_eq!(
            db.avatar(&conversation, None, false).unwrap().state,
            "pending"
        );
        store.cleanup(&mut db, true).unwrap();
        assert!(
            db.avatar(&conversation, None, false)
                .unwrap()
                .file_id
                .is_none()
        );
    }
    #[test]
    fn invalid_content_has_negative_cache_and_download_concurrency_is_bounded() {
        let (_temp, mut db, account, _other, conversation) = setup();
        for i in 0..8 {
            db.connection.execute("INSERT INTO avatar_cache(id,account_id,source_id,kind) VALUES(?1,?2,?3,'user')",params![uuid::Uuid::new_v4().to_string(),account,i.to_string()]).unwrap();
        }
        for _ in 0..4 {
            assert!(db.claim_avatar(&account).unwrap().is_some());
        }
        assert!(db.claim_avatar(&account).unwrap().is_none());
        db.connection
            .execute("DELETE FROM avatar_cache", [])
            .unwrap();
        db.avatar(&conversation, None, false).unwrap();
        let cmd = db.claim_avatar(&account).unwrap().unwrap();
        db.finish_avatar(
            &account,
            cmd["id"].as_str().unwrap(),
            cmd["requestId"].as_str().unwrap(),
            Some(&base64::engine::general_purpose::STANDARD.encode(b"<svg onload='bad'/>")),
        )
        .unwrap();
        let view = db.avatar(&conversation, None, false).unwrap();
        assert_eq!(view.state, "unavailable");
        assert!(view.file_id.is_none());
        assert!(db.claim_avatar(&account).unwrap().is_none());
    }
}
