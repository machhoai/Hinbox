use crate::{
    AppState,
    database::Database,
    domain::{Conversation, Platform, check_version},
    error::{AppError, CoreError},
    media_store::unix_seconds,
};
use rusqlite::{OptionalExtension, params};
use serde::{Deserialize, Serialize};
use serde_json::{Value, json};

#[derive(Deserialize)]
#[serde(deny_unknown_fields, rename_all = "camelCase")]
pub(crate) struct FriendProfile {
    pub source_id: String,
    pub display_name: String,
    pub profile_name: String,
}
#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ContactAccount {
    id: String,
    display_name: String,
    active: bool,
    platform: Platform,
}
#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ContactView {
    id: String,
    name: String,
    profile_name: String,
}
#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ContactPage {
    contacts: Vec<ContactView>,
    pub(crate) total: i64,
    next: Option<i64>,
    last_success: Option<i64>,
    sync_state: String,
    error_code: Option<String>,
}
#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct OpenContact {
    conversation: Conversation,
    account_active: bool,
}

impl Database {
    pub(crate) fn directory_account(&self, account: &str) -> Result<(Platform, bool), CoreError> {
        if uuid::Uuid::parse_str(account).is_err() {
            return Err(CoreError::Invalid);
        }
        let (platform, active): (String, bool) = self.connection.query_row(
            "SELECT a.platform,EXISTS(SELECT 1 FROM session_references s
             WHERE s.account_id=a.id AND s.vault_key=a.platform||'-primary')
             FROM accounts a WHERE a.id=?1 AND a.fixture=0 AND a.platform IN ('zalo','messenger')",
            [account],
            |r| Ok((r.get(0)?, r.get(1)?)),
        )?;
        Ok((
            if platform == "zalo" {
                Platform::Zalo
            } else {
                Platform::Messenger
            },
            active,
        ))
    }
    pub(crate) fn contact_account(&self, account: &str) -> Result<bool, CoreError> {
        Ok(self.directory_account(account)?.1)
    }
    pub fn contact_accounts(&self) -> Result<Vec<ContactAccount>, CoreError> {
        let mut q=self.connection.prepare("SELECT a.id,a.display_name,EXISTS(SELECT 1 FROM session_references s WHERE s.account_id=a.id AND s.vault_key=a.platform||'-primary'),a.platform FROM accounts a WHERE a.platform IN ('zalo','messenger') AND a.fixture=0 ORDER BY a.platform,a.display_name,a.id")?;
        Ok(q.query_map([], |r| {
            Ok(ContactAccount {
                id: r.get(0)?,
                display_name: r.get(1)?,
                active: r.get(2)?,
                platform: if r.get::<_, String>(3)? == "zalo" {
                    Platform::Zalo
                } else {
                    Platform::Messenger
                },
            })
        })?
        .collect::<Result<Vec<_>, _>>()?)
    }
    pub fn queue_contact_sync(&self, account: &str, force: bool) -> Result<(), CoreError> {
        if !self.contact_account(account)? {
            return Err(CoreError::Invalid);
        }
        self.expire_contacts(account)?;
        let old: Option<(String, i64)> = self
            .connection
            .query_row(
                "SELECT state,updated_at FROM contact_sync WHERE account_id=?1",
                [account],
                |r| Ok((r.get(0)?, r.get(1)?)),
            )
            .optional()?;
        if let Some((state, at)) = old
            && (["queued", "syncing"].contains(&state.as_str())
                || (!force && unix_seconds() - at < 3600))
        {
            return Ok(());
        }
        let tx = self.connection.unchecked_transaction()?;
        tx.execute("INSERT INTO contact_sync(account_id,request_id,state,updated_at)VALUES(?1,?2,'queued',?3) ON CONFLICT(account_id) DO UPDATE SET request_id=excluded.request_id,state='queued',page=0,error_code=NULL,updated_at=excluded.updated_at",params![account,uuid::Uuid::new_v4().to_string(),unix_seconds()])?;
        tx.execute("DELETE FROM contact_staging WHERE account_id=?1", [account])?;
        tx.commit()?;
        Ok(())
    }
    pub(crate) fn expire_contacts(&self, account: &str) -> Result<(), CoreError> {
        self.connection.execute("UPDATE contact_sync SET state='failed',error_code='interrupted' WHERE account_id=?1 AND state IN ('queued','syncing') AND updated_at<?2",params![account,unix_seconds()-120])?;
        Ok(())
    }
    pub fn interrupt_contacts(&self, account: &str) -> Result<(), CoreError> {
        self.connection.execute("UPDATE contact_sync SET state='failed',error_code='interrupted' WHERE account_id=?1 AND state IN ('queued','syncing')",[account])?;
        self.connection
            .execute("DELETE FROM contact_staging WHERE account_id=?1", [account])?;
        Ok(())
    }
    pub fn claim_contacts(&self, account: &str) -> Result<Option<Value>, CoreError> {
        self.expire_contacts(account)?;
        let run: Option<String> = self
            .connection
            .query_row(
                "SELECT request_id FROM contact_sync WHERE account_id=?1 AND state='queued'
                 AND NOT EXISTS(SELECT 1 FROM friend_request_sync WHERE account_id=?1 AND state='syncing')",
                [account],
                |r| r.get(0),
            )
            .optional()?;
        let Some(run) = run else { return Ok(None) };
        self.connection.execute(
            "UPDATE contact_sync SET state='syncing',updated_at=?2 WHERE account_id=?1",
            params![account, unix_seconds()],
        )?;
        Ok(Some(
            json!({"version":2,"kind":"contacts_sync","requestId":run}),
        ))
    }
    pub(crate) fn ingest_contacts(
        &mut self,
        account: &str,
        request: &str,
        page: u32,
        rows: &[FriendProfile],
        done: bool,
        error: Option<&str>,
    ) -> Result<(), CoreError> {
        let platform = self.directory_account(account)?.0;
        if uuid::Uuid::parse_str(request).is_err()
            || rows.len() > 200
            || page == 0
            || page > 501
            || error.is_some_and(|e| !["request_failed", "limited", "stalled"].contains(&e))
            || rows.iter().any(|r| {
                r.source_id.is_empty()
                    || r.source_id.len() > 128
                    || !r.source_id.bytes().all(|b| b.is_ascii_digit())
                    || r.source_id.starts_with('0')
                    || r.display_name.len() > 4096
                    || r.profile_name.len() > 4096
            })
        {
            return Err(CoreError::Protocol);
        }
        let tx = self.connection.transaction()?;
        let prior:Option<u32>=tx.query_row("SELECT page FROM contact_sync WHERE account_id=?1 AND request_id=?2 AND state='syncing'",params![account,request],|r|r.get(0)).optional()?;
        let Some(prior) = prior else { return Ok(()) }; // stale/replaced request
        if page <= prior {
            return Ok(());
        } // acknowledged page replay
        if page != prior + 1 {
            return Err(CoreError::Protocol);
        }
        if let Some(error) = error {
            if !rows.is_empty() || !done {
                return Err(CoreError::Protocol);
            }
            tx.execute("UPDATE contact_sync SET state='failed',error_code=?2,updated_at=?3 WHERE account_id=?1",params![account,error,unix_seconds()])?;
            tx.execute("DELETE FROM contact_staging WHERE account_id=?1", [account])?;
            tx.commit()?;
            return Ok(());
        }
        if done != (rows.len() < 200) {
            return Err(CoreError::Protocol);
        }
        for row in rows {
            tx.execute("INSERT INTO contact_staging(account_id,source_id,display_name,profile_name) VALUES(?1,?2,?3,?4) ON CONFLICT(account_id,source_id) DO UPDATE SET display_name=excluded.display_name,profile_name=excluded.profile_name",params![account,row.source_id,row.display_name,row.profile_name])?;
        }
        if done {
            let staged = {
                let mut q=tx.prepare("SELECT source_id,display_name,profile_name FROM contact_staging WHERE account_id=?1")?;
                q.query_map([account], |r| {
                    Ok((
                        r.get::<_, String>(0)?,
                        r.get::<_, String>(1)?,
                        r.get::<_, String>(2)?,
                    ))
                })?
                .collect::<Result<Vec<_>, _>>()?
            };
            // Messenger's source omits inaccessible profiles. Its completed
            // fetch can add/update known friends but cannot prove removals.
            if platform == Platform::Zalo {
                tx.execute(
                    "UPDATE contacts SET present=0 WHERE account_id=?1",
                    [account],
                )?;
            }
            for (source, display, profile) in staged {
                let search = format!("{display} {profile}").to_lowercase();
                tx.execute("INSERT INTO contacts(id,account_id,source_id,display_name,profile_name,search_name,present)VALUES(?1,?2,?3,?4,?5,?6,1) ON CONFLICT(account_id,source_id) DO UPDATE SET display_name=excluded.display_name,profile_name=excluded.profile_name,search_name=excluded.search_name,present=1",params![uuid::Uuid::new_v4().to_string(),account,source,display,profile,search])?;
            }
            tx.execute("DELETE FROM contact_staging WHERE account_id=?1", [account])?;
        }
        let now = unix_seconds();
        tx.execute("UPDATE contact_sync SET page=?2,updated_at=?3,state=?4,error_code=NULL,last_success=CASE WHEN ?5 THEN ?3 ELSE last_success END WHERE account_id=?1",params![account,page,now,if done {"ready"}else{"syncing"},done])?;
        tx.commit()?;
        Ok(())
    }
    pub fn contact_page(
        &self,
        account: &str,
        query: &str,
        offset: i64,
    ) -> Result<ContactPage, CoreError> {
        let platform = self.directory_account(account)?.0;
        if query.len() > 1024 || !(0..=100000).contains(&offset) {
            return Err(CoreError::Invalid);
        }
        self.expire_contacts(account)?;
        let query = query.trim().to_lowercase();
        let total: i64 = self.connection.query_row(
            "SELECT count(*) FROM contacts c LEFT JOIN zalo_aliases a USING(account_id,source_id)
             LEFT JOIN conversation_members m ON m.account_id=c.account_id
               AND m.source_id=c.source_id AND m.kind='user'
               AND m.thread_id=CASE WHEN EXISTS(
                   SELECT 1 FROM conversation_members encrypted WHERE encrypted.account_id=c.account_id
                     AND encrypted.thread_id=c.source_id||'@msgr' AND encrypted.kind='user'
                     AND encrypted.source_id=c.source_id AND encrypted.nickname IS NOT NULL
               ) THEN c.source_id||'@msgr' ELSE c.source_id END
             WHERE c.account_id=?1 AND c.present=1 AND (instr(c.search_name,?2)>0 OR instr(a.search_alias,?2)>0 OR instr(m.search_nickname,?2)>0)",
            params![account, query], |row| row.get(0),
        )?;
        let mut q=self.connection.prepare("SELECT c.id,coalesce(a.alias,nullif(m.nickname,''),c.display_name) AS name,c.profile_name
            FROM contacts c LEFT JOIN zalo_aliases a USING(account_id,source_id)
             LEFT JOIN conversation_members m ON m.account_id=c.account_id
               AND m.source_id=c.source_id AND m.kind='user'
               AND m.thread_id=CASE WHEN EXISTS(
                   SELECT 1 FROM conversation_members encrypted WHERE encrypted.account_id=c.account_id
                     AND encrypted.thread_id=c.source_id||'@msgr' AND encrypted.kind='user'
                     AND encrypted.source_id=c.source_id AND encrypted.nickname IS NOT NULL
               ) THEN c.source_id||'@msgr' ELSE c.source_id END
            WHERE c.account_id=?1 AND c.present=1 AND (instr(c.search_name,?2)>0 OR instr(a.search_alias,?2)>0 OR instr(m.search_nickname,?2)>0)
            ORDER BY name,c.id LIMIT 50 OFFSET ?3")?;
        let contacts = q
            .query_map(params![account, query, offset], |r| {
                let name: String = r.get(1)?;
                let profile: String = r.get(2)?;
                Ok(ContactView {
                    id: r.get(0)?,
                    name: if name.is_empty() {
                        if profile.is_empty() {
                            if platform == Platform::Zalo {
                                "Người dùng Zalo"
                            } else {
                                "Người dùng Messenger"
                            }
                            .into()
                        } else {
                            profile.clone()
                        }
                    } else {
                        name
                    },
                    profile_name: profile,
                })
            })?
            .collect::<Result<Vec<_>, _>>()?;
        let sync: Option<(String, Option<i64>, Option<String>)> = self
            .connection
            .query_row(
                "SELECT state,last_success,error_code FROM contact_sync WHERE account_id=?1",
                [account],
                |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?)),
            )
            .optional()?;
        let (sync_state, last_success, error_code) = sync.unwrap_or(("idle".into(), None, None));
        Ok(ContactPage {
            next: if offset + 50 < total {
                Some(offset + 50)
            } else {
                None
            },
            contacts,
            total,
            last_success,
            sync_state,
            error_code,
        })
    }
    pub fn open_contact(&mut self, contact: &str) -> Result<OpenContact, CoreError> {
        if uuid::Uuid::parse_str(contact).is_err() {
            return Err(CoreError::Invalid);
        }
        let (account,source,name,profile):(String,String,String,String)=self.connection.query_row(
            "SELECT account_id,source_id,display_name,profile_name FROM contacts WHERE id=?1 AND present=1
             UNION ALL
             SELECT c.account_id,c.source_id,f.display_name,f.profile_name
             FROM contacts c JOIN friend_requests f ON f.contact_id=c.id
             WHERE c.id=?1 AND c.present=0 ORDER BY 3,4 LIMIT 1",
            [contact],|r|Ok((r.get(0)?,r.get(1)?,r.get(2)?,r.get(3)?)))?;
        self.open_peer(&account, source, name, profile)
    }
    pub(crate) fn open_peer(
        &mut self,
        account: &str,
        source: String,
        name: String,
        profile: String,
    ) -> Result<OpenContact, CoreError> {
        let (platform, active) = self.directory_account(account)?;
        // A Messenger peer is a positive Facebook int64, never a name, group
        // key or opaque RestrictedUser ID. Transport addresses stay account-scoped.
        if platform == Platform::Messenger
            && (source.starts_with('0')
                || !source.bytes().all(|b| b.is_ascii_digit())
                || source.parse::<i64>().ok().is_none_or(|id| id <= 0))
        {
            return Err(CoreError::Invalid);
        }
        let title = if name.is_empty() {
            if profile.is_empty() {
                if platform == Platform::Zalo {
                    "Người dùng Zalo"
                } else {
                    "Người dùng Messenger"
                }
                .into()
            } else {
                profile
            }
        } else {
            name
        };
        let tx = self.connection.transaction()?;
        let target = if platform == Platform::Messenger {
            let encrypted = format!("{source}@msgr");
            // Reuse the encrypted destination first when both transports exist.
            // Never merge histories or infer identity from a matching title.
            tx.query_row("SELECT source_id FROM conversations WHERE account_id=?1 AND kind='user' AND fixture=0 AND source_id IN (?2,?3) ORDER BY CASE WHEN source_id=?3 THEN 0 ELSE 1 END LIMIT 1",
                params![account,source,encrypted], |r|r.get::<_,String>(0)).optional()?.unwrap_or(encrypted)
        } else {
            source.clone()
        };
        // This creates only a local destination. Opening must not execute
        // CreateThreadTask/CreateWhatsAppThreadTask, send, bump or mark read.
        tx.execute("INSERT INTO conversations(id,account_id,source_id,kind,title,fixture)VALUES(?1,?2,?3,'user',?4,0) ON CONFLICT(account_id,source_id,kind)DO NOTHING",params![uuid::Uuid::new_v4().to_string(),account,target,title])?;
        let conversation=tx.query_row("SELECT c.id,coalesce(a.alias,nullif(m.nickname,''),c.title),c.preview,c.updated_at,c.unread,c.title,EXISTS(SELECT 1 FROM zalo_unread_marks z WHERE z.account_id=c.account_id AND z.thread_id=c.source_id AND z.kind=c.kind),mute.expires_at,mute.sync_state FROM conversations c LEFT JOIN conversation_mutes mute ON mute.conversation_id=c.id LEFT JOIN zalo_aliases a USING(account_id,source_id) LEFT JOIN conversation_members m ON m.account_id=c.account_id AND m.thread_id=c.source_id AND m.source_id=?3 AND m.kind=c.kind WHERE c.account_id=?1 AND c.source_id=?2 AND c.kind='user' AND fixture=0",params![account,target,source],|r|Ok(Conversation{id:r.get(0)?,platform:platform.clone(),title:r.get(1)?,original_title:{let original:String=r.get(5)?;(original!=r.get::<_,String>(1)?).then_some(original)},preview:r.get(2)?,preview_sender_name:None,preview_self_sent:None,updated_at:r.get(3)?,unread:r.get(4)?,marked_unread:r.get(6)?,notification_mute:crate::conversation_mutes::MuteView::from_row(r,7)?,kind:"user".into(),fixture:false}))?;
        tx.commit()?;
        Ok(OpenContact {
            conversation,
            account_active: active,
        })
    }
    pub fn contact_avatar(
        &mut self,
        contact: &str,
        refresh: bool,
    ) -> Result<crate::avatars::AvatarView, CoreError> {
        if uuid::Uuid::parse_str(contact).is_err() {
            return Err(CoreError::Invalid);
        }
        let (account, source): (String, String) = self.connection.query_row(
            "SELECT account_id,source_id FROM contacts WHERE id=?1 AND
             (present=1 OR EXISTS(SELECT 1 FROM friend_requests WHERE contact_id=?1))",
            [contact],
            |r| Ok((r.get(0)?, r.get(1)?)),
        )?;
        self.directory_account(&account)?;
        self.avatar_identity(&account, &source, "user", refresh)
    }
}

#[tauri::command]
pub fn get_contact_accounts(
    version: u8,
    state: tauri::State<'_, AppState>,
) -> Result<Vec<ContactAccount>, AppError> {
    check_version(version)?;
    state
        .db
        .lock()
        .map_err(|_| CoreError::Storage)?
        .contact_accounts()
        .map_err(Into::into)
}
#[tauri::command]
pub fn get_contact_page(
    version: u8,
    account_id: String,
    query: String,
    offset: i64,
    state: tauri::State<'_, AppState>,
) -> Result<ContactPage, AppError> {
    check_version(version)?;
    state
        .db
        .lock()
        .map_err(|_| CoreError::Storage)?
        .contact_page(&account_id, &query, offset)
        .map_err(Into::into)
}
#[tauri::command]
pub fn refresh_contacts(
    version: u8,
    account_id: String,
    state: tauri::State<'_, AppState>,
) -> Result<(), AppError> {
    check_version(version)?;
    let platform = state
        .db
        .lock()
        .map_err(|_| CoreError::Storage)?
        .directory_account(&account_id)?
        .0;
    let connector = if platform == Platform::Zalo {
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
        .queue_contact_sync(&account_id, true)
        .map_err(Into::into)
}
#[tauri::command]
pub fn open_contact_chat(
    version: u8,
    contact_id: String,
    state: tauri::State<'_, AppState>,
) -> Result<OpenContact, AppError> {
    check_version(version)?;
    state
        .db
        .lock()
        .map_err(|_| CoreError::Storage)?
        .open_contact(&contact_id)
        .map_err(Into::into)
}
#[tauri::command]
pub fn get_contact_avatar(
    version: u8,
    contact_id: String,
    refresh: bool,
    state: tauri::State<'_, AppState>,
) -> Result<crate::avatars::AvatarView, AppError> {
    check_version(version)?;
    state
        .db
        .lock()
        .map_err(|_| CoreError::Storage)?
        .contact_avatar(&contact_id, refresh)
        .map_err(Into::into)
}

#[cfg(test)]
mod tests {
    use super::*;
    fn setup() -> (tempfile::TempDir, Database, String) {
        let temp = tempfile::tempdir().unwrap();
        let db = Database::open(&temp.path().join("db.sqlite3")).unwrap();
        let account = db.provider_account("zalo", "100", "Tài khoản").unwrap();
        (temp, db, account)
    }
    fn rows(ids: &[u32]) -> Vec<FriendProfile> {
        ids.iter()
            .map(|id| FriendProfile {
                source_id: id.to_string(),
                display_name: "Bạn trùng tên".into(),
                profile_name: "Tên Gốc".into(),
            })
            .collect()
    }
    fn begin(db: &Database, account: &str) -> String {
        db.queue_contact_sync(account, true).unwrap();
        db.claim_contacts(account).unwrap().unwrap()["requestId"]
            .as_str()
            .unwrap()
            .into()
    }
    fn sync(db: &mut Database, account: &str, ids: &[u32]) {
        let run = begin(db, account);
        db.ingest_contacts(account, &run, 1, &rows(ids), true, None)
            .unwrap();
    }
    #[test]
    fn messenger_partial_coverage_preserves_cache_search_and_account_isolation() {
        let (_temp, mut db, zalo) = setup();
        let messenger = db
            .provider_account("messenger", "200", "Messenger")
            .unwrap();
        sync(&mut db, &messenger, &(1..=60).collect::<Vec<_>>());
        let old = db.contact_page(&messenger, "", 0).unwrap();
        assert_eq!(old.total, 60);
        assert_eq!(old.next, Some(50));
        assert_eq!(
            db.contact_page(&messenger, "", 50).unwrap().contacts.len(),
            10
        );
        let run = begin(&db, &messenger);
        let mut updated = rows(&[1]);
        updated[0].display_name = "ĐẶNG ÁNH".into();
        db.ingest_contacts(&messenger, &run, 1, &updated, true, None)
            .unwrap();
        assert_eq!(db.contact_page(&messenger, "", 0).unwrap().total, 60);
        assert_eq!(db.contact_page(&messenger, "đặng", 0).unwrap().total, 1);
        assert_eq!(db.contact_page(&zalo, "", 0).unwrap().total, 0);
        let run = begin(&db, &messenger);
        db.ingest_contacts(&messenger, &run, 1, &[], true, Some("request_failed"))
            .unwrap();
        let failed = db.contact_page(&messenger, "", 0).unwrap();
        assert_eq!(failed.total, 60);
        assert_eq!(failed.sync_state, "failed");
        assert_eq!(
            db.connection
                .query_row("SELECT count(*) FROM conversations", [], |r| r
                    .get::<_, i64>(0))
                .unwrap(),
            0
        );
        assert_eq!(
            db.connection
                .query_row("SELECT count(*) FROM outbox", [], |r| r.get::<_, i64>(0))
                .unwrap(),
            0
        );
    }
    #[test]
    fn messenger_open_reuses_exact_transports_and_creates_only_local_peer_targets() {
        let (_temp, mut db, _) = setup();
        let account = db
            .provider_account("messenger", "100", "Messenger")
            .unwrap();
        sync(&mut db, &account, &[1, 2, 3, 4, 5]);
        let ids: Vec<String> = (1..=5)
            .map(|peer| {
                db.connection
                    .query_row(
                        "SELECT id FROM contacts WHERE account_id=?1 AND source_id=?2",
                        params![account, peer.to_string()],
                        |r| r.get(0),
                    )
                    .unwrap()
            })
            .collect();
        for (id, source, kind) in [
            ("ordinary", "1", "user"),
            ("encrypted", "2@msgr", "user"),
            ("group", "3@msgr", "group"),
            ("both-open", "4", "user"),
            ("both-encrypted", "4@msgr", "user"),
            ("same-name", "999@msgr", "user"),
        ] {
            db.connection.execute("INSERT INTO conversations(id,account_id,source_id,kind,title,preview,updated_at,unread,fixture) VALUES(?1,?2,?3,?4,'Same name','Keep preview',123,4,0)",params![id,account,source,kind]).unwrap();
        }
        db.save_draft(crate::domain::DraftInput {
            version: 1,
            conversation_id: "encrypted".into(),
            body: "Keep draft".into(),
        })
        .unwrap();
        let other = db.provider_account("messenger", "200", "Other").unwrap();
        db.connection.execute("INSERT INTO conversations(id,account_id,source_id,kind,title,fixture) VALUES('other',?1,'3@msgr','user','Same name',0)",[&other]).unwrap();
        let before: i64 = db
            .connection
            .query_row("SELECT count(*) FROM conversations", [], |r| r.get(0))
            .unwrap();
        for (index, expected) in [(0, "ordinary"), (1, "encrypted"), (3, "both-encrypted")] {
            let opened = db.open_contact(&ids[index]).unwrap();
            assert_eq!(opened.conversation.id, expected);
            assert_eq!(opened.conversation.platform, Platform::Messenger);
            assert_eq!(
                (opened.conversation.updated_at, opened.conversation.unread),
                (123, 4)
            );
            assert_eq!(opened.conversation.preview, "Keep preview");
            assert!(!opened.account_active);
        }
        let new = db.open_contact(&ids[2]).unwrap();
        assert_ne!(new.conversation.id, "other");
        assert_ne!(new.conversation.id, "group");
        assert_eq!(new.conversation.kind, "user");
        assert_eq!(
            (new.conversation.updated_at, new.conversation.unread),
            (0, 0)
        );
        assert!(new.conversation.preview.is_empty());
        assert_eq!(
            db.open_contact(&ids[2]).unwrap().conversation.id,
            new.conversation.id
        );
        let source: String = db
            .connection
            .query_row(
                "SELECT source_id FROM conversations WHERE id=?1",
                [&new.conversation.id],
                |r| r.get(0),
            )
            .unwrap();
        assert_eq!(source, "3@msgr");
        assert_eq!(db.draft("encrypted").unwrap(), "Keep draft");
        assert_eq!(
            db.connection
                .query_row("SELECT count(*) FROM conversations", [], |r| r
                    .get::<_, i64>(0))
                .unwrap(),
            before + 1
        );
        for table in ["messages", "outbox", "operations", "conversation_reads"] {
            let count = db
                .connection
                .query_row(&format!("SELECT count(*) FROM {table}"), [], |r| {
                    r.get::<_, i64>(0)
                })
                .unwrap();
            assert_eq!(count, 0);
        }
        for invalid in ["9223372036854775808", "0", "01", "3@msgr", "opaque"] {
            db.connection
                .execute(
                    "UPDATE contacts SET source_id=?2 WHERE id=?1",
                    params![ids[4], invalid],
                )
                .unwrap();
            assert!(db.open_contact(&ids[4]).is_err());
        }
        assert!(db.open_contact("unknown").is_err());
    }
    #[test]
    fn full_snapshot_deduplicates_and_reconciles_only_after_success() {
        let (_temp, mut db, account) = setup();
        sync(&mut db, &account, &[1, 2, 3]);
        let old = db.contact_page(&account, "", 0).unwrap();
        let old_id = old.contacts[0].id.clone();
        let run = begin(&db, &account);
        let full = rows(&(1..=200).collect::<Vec<_>>());
        db.ingest_contacts(&account, &run, 1, &full, false, None)
            .unwrap();
        assert_eq!(db.contact_page(&account, "", 0).unwrap().total, 3);
        db.ingest_contacts(&account, &run, 2, &[], true, Some("request_failed"))
            .unwrap();
        let failed = db.contact_page(&account, "", 0).unwrap();
        assert_eq!(failed.total, 3);
        assert_eq!(failed.sync_state, "failed");
        assert_eq!(failed.last_success, old.last_success);
        assert!(db.open_contact(&old_id).is_ok());
        sync(&mut db, &account, &[1, 1]);
        assert_eq!(db.contact_page(&account, "", 0).unwrap().total, 1);
        assert_eq!(
            db.connection
                .query_row("SELECT count(*) FROM conversations", [], |r| r
                    .get::<_, i64>(0))
                .unwrap(),
            1
        );
    }
    #[test]
    fn search_all_pages_and_stable_local_ids_preserve_account_namespaces() {
        let (_temp, mut db, account) = setup();
        let run = begin(&db, &account);
        let mut full = rows(&(1..=200).collect::<Vec<_>>());
        full[198].display_name = "ĐẶNG ÁNH".into();
        db.ingest_contacts(&account, &run, 1, &full, false, None)
            .unwrap();
        db.ingest_contacts(&account, &run, 2, &rows(&[200, 201]), true, None)
            .unwrap();
        assert_eq!(db.contact_page(&account, "", 0).unwrap().total, 201);
        assert_eq!(db.contact_page(&account, "", 150).unwrap().next, Some(200));
        assert_eq!(
            db.contact_page(&account, "", 200).unwrap().contacts.len(),
            1
        );
        assert_eq!(db.contact_page(&account, "đặng", 0).unwrap().total, 1);
        assert_eq!(db.contact_page(&account, "GỐC", 0).unwrap().total, 201);
        let before: String = db
            .connection
            .query_row(
                "SELECT id FROM contacts WHERE account_id=?1 AND source_id='1'",
                [&account],
                |r| r.get(0),
            )
            .unwrap();
        sync(&mut db, &account, &[1, 2]);
        let after: String = db
            .connection
            .query_row(
                "SELECT id FROM contacts WHERE account_id=?1 AND source_id='1'",
                [&account],
                |r| r.get(0),
            )
            .unwrap();
        assert_eq!(before, after);
        let other = db
            .provider_account("zalo", "101", "Tài khoản khác")
            .unwrap();
        sync(&mut db, &other, &[1]);
        let first = db.contact_page(&account, "", 0).unwrap();
        let second = db.contact_page(&other, "", 0).unwrap();
        assert_eq!(first.total, 2);
        assert_eq!(second.total, 1);
        assert_ne!(first.contacts[0].id, second.contacts[0].id);
        assert!(db.queue_contact_sync(&account, true).is_err());
        assert!(
            !db.open_contact(&first.contacts[0].id)
                .unwrap()
                .account_active
        );
        assert!(
            db.open_contact(&second.contacts[0].id)
                .unwrap()
                .account_active
        );
    }
    #[test]
    fn opening_contact_creates_no_messages_or_activity_and_reuses_existing_chat() {
        let (_temp, mut db, account) = setup();
        sync(&mut db, &account, &[1, 2]);
        let contacts = db.contact_page(&account, "", 0).unwrap().contacts;
        db.contact_avatar(&contacts[0].id, false).unwrap();
        assert_eq!(
            db.connection
                .query_row("SELECT count(*) FROM conversations", [], |r| r
                    .get::<_, i64>(0))
                .unwrap(),
            0
        );
        let chat = db.open_contact(&contacts[0].id).unwrap().conversation;
        assert_eq!(chat.updated_at, 0);
        assert_eq!(chat.unread, 0);
        assert!(chat.preview.is_empty());
        db.connection
            .execute(
                "UPDATE conversations SET unread=4,updated_at=123,preview='giữ nguyên' WHERE id=?1",
                [&chat.id],
            )
            .unwrap();
        db.save_draft(crate::domain::DraftInput {
            version: 1,
            conversation_id: chat.id.clone(),
            body: "Bản nháp".into(),
        })
        .unwrap();
        let same = db.open_contact(&contacts[0].id).unwrap().conversation;
        assert_eq!(same.id, chat.id);
        assert_eq!(same.updated_at, 123);
        assert_eq!(same.unread, 4);
        assert_eq!(same.preview, "giữ nguyên");
        assert_eq!(db.draft(&chat.id).unwrap(), "Bản nháp");
        assert_ne!(
            db.open_contact(&contacts[1].id).unwrap().conversation.id,
            chat.id
        );
        assert_eq!(
            db.connection
                .query_row("SELECT count(*) FROM messages", [], |r| r.get::<_, i64>(0))
                .unwrap(),
            0
        );
        assert_eq!(
            db.connection
                .query_row("SELECT count(*) FROM outbox", [], |r| r.get::<_, i64>(0))
                .unwrap(),
            0
        );
    }
    #[test]
    fn opening_a_zalo_peer_outside_contacts_is_local_and_idempotent() {
        let (_temp, mut db, account) = setup();
        let chat = db
            .open_peer(&account, "123456".into(), "Lookup".into(), String::new())
            .unwrap()
            .conversation;
        let same = db
            .open_peer(&account, "123456".into(), "New title".into(), String::new())
            .unwrap()
            .conversation;
        assert_eq!(same.id, chat.id);
        assert_eq!(same.title, "Lookup");
        assert_eq!(same.updated_at, 0);
        for table in ["contacts", "messages", "outbox", "operations"] {
            let count: i64 = db
                .connection
                .query_row(&format!("SELECT count(*) FROM {table}"), [], |r| r.get(0))
                .unwrap();
            assert_eq!(count, 0, "{table}");
        }
    }
    #[test]
    fn invalid_or_out_of_order_pages_roll_back_and_stale_frames_do_not_cross_accounts() {
        let (_temp, mut db, account) = setup();
        sync(&mut db, &account, &[1]);
        let run = begin(&db, &account);
        assert!(
            db.ingest_contacts(&account, &run, 2, &rows(&[2]), true, None)
                .is_err()
        );
        assert!(
            db.ingest_contacts(&account, &run, 1, &rows(&[0]), true, None)
                .is_err()
        );
        assert!(
            db.ingest_contacts(
                &account,
                &run,
                1,
                &rows(&[2]),
                true,
                Some("private raw error")
            )
            .is_err()
        );
        assert!(
            db.ingest_contacts(&account, &run, 1, &rows(&[2]), false, None)
                .is_err()
        );
        db.ingest_contacts(
            &account,
            &uuid::Uuid::new_v4().to_string(),
            1,
            &rows(&[2]),
            true,
            None,
        )
        .unwrap();
        let other = db.provider_account("zalo", "101", "Other").unwrap();
        db.ingest_contacts(&other, &run, 1, &rows(&[2]), true, None)
            .unwrap();
        assert_eq!(db.contact_page(&other, "", 0).unwrap().total, 0);
        assert_eq!(db.contact_page(&account, "", 0).unwrap().total, 1);
        let serialized = serde_json::to_value(db.contact_page(&account, "", 0).unwrap()).unwrap();
        assert!(serialized["contacts"][0].get("sourceId").is_none());
        assert!(serialized["contacts"][0].get("avatarUrl").is_none());
    }
    #[test]
    fn restart_retains_last_snapshot_and_discards_uncommitted_sync() {
        let (temp, mut db, account) = setup();
        sync(&mut db, &account, &[1, 2]);
        let run = begin(&db, &account);
        db.ingest_contacts(
            &account,
            &run,
            1,
            &rows(&(3..=202).collect::<Vec<_>>()),
            false,
            None,
        )
        .unwrap();
        drop(db);
        let db = Database::open(&temp.path().join("db.sqlite3")).unwrap();
        let page = db.contact_page(&account, "", 0).unwrap();
        assert_eq!(page.total, 2);
        assert_eq!(page.sync_state, "failed");
        assert_eq!(page.error_code.as_deref(), Some("interrupted"));
        assert_eq!(
            db.connection
                .query_row("SELECT count(*) FROM contact_staging", [], |r| r
                    .get::<_, i64>(0))
                .unwrap(),
            0
        );
    }
    #[test]
    fn eleven_to_twelve_migration_keeps_chats_drafts_and_foreign_keys() {
        let (temp, mut db, account) = setup();
        sync(&mut db, &account, &[1]);
        let contact = db.contact_page(&account, "", 0).unwrap().contacts[0]
            .id
            .clone();
        let chat = db.open_contact(&contact).unwrap().conversation;
        db.save_draft(crate::domain::DraftInput {
            version: 1,
            conversation_id: chat.id.clone(),
            body: "Giữ bản nháp".into(),
        })
        .unwrap();
        db.connection.execute_batch("DROP TABLE message_link_previews; DROP TABLE messenger_themes; DROP TABLE conversation_members; DROP TABLE zalo_aliases; DROP TABLE friend_actions; DROP TABLE friend_requests; DROP TABLE friend_request_sync; DROP TABLE contact_staging; DROP TABLE contact_sync; DROP TABLE contacts; PRAGMA user_version=11;").unwrap();
        drop(db);
        let db = Database::open(&temp.path().join("db.sqlite3")).unwrap();
        assert_eq!(
            db.stored_version().unwrap(),
            crate::database::SCHEMA_VERSION
        );
        assert_eq!(db.draft(&chat.id).unwrap(), "Giữ bản nháp");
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
    #[tokio::test]
    async fn worker_frames_commit_contacts_before_ack_without_creating_chats() {
        use std::sync::{Arc, Mutex};
        let temp = tempfile::tempdir().unwrap();
        let db = Arc::new(Mutex::new(
            Database::open(&temp.path().join("db.sqlite3")).unwrap(),
        ));
        let vault = Arc::new(Mutex::new(
            crate::vault::Vault::new(temp.path().join("sessions")).unwrap(),
        ));
        let live = crate::live::LiveManager::new("zalo");
        let path =
            std::path::Path::new(env!("CARGO_MANIFEST_DIR")).join("../tests/g4/fixture-worker.mjs");
        live.start(&path, db.clone(), vault.clone()).await.unwrap();
        let mut committed = false;
        for _ in 0..100 {
            {
                let db = db.lock().unwrap();
                if let Some(account) = db.contact_accounts().unwrap().first() {
                    let page = db.contact_page(&account.id, "", 0).unwrap();
                    committed = page.total == 2 && page.sync_state == "ready";
                }
            }
            if committed {
                break;
            }
            tokio::time::sleep(std::time::Duration::from_millis(50)).await;
        }
        live.stop(false, &vault).await.unwrap();
        assert!(
            committed,
            "contact frames did not reach durable SQLite snapshot"
        );
        assert_eq!(
            db.lock()
                .unwrap()
                .connection
                .query_row("SELECT count(*) FROM conversations", [], |r| r
                    .get::<_, i64>(0))
                .unwrap(),
            0
        );
    }
}
