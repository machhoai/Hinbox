use crate::{domain::*, error::CoreError};
use rusqlite::{Connection, params};
use std::path::Path;

pub struct Database {
    connection: Connection,
}
impl Database {
    pub fn open(path: &Path) -> Result<Self, CoreError> {
        Self::initialize(Connection::open(path)?)
    }
    fn initialize(mut c: Connection) -> Result<Self, CoreError> {
        c.pragma_update(None, "foreign_keys", true)?;
        c.pragma_update(None, "journal_mode", "WAL")?;
        c.pragma_update(None, "synchronous", "FULL")?;
        c.busy_timeout(std::time::Duration::from_secs(5))?;
        let version: i64 = c.pragma_query_value(None, "user_version", |r| r.get(0))?;
        if version > 2 {
            return Err(CoreError::Storage);
        }
        if version == 0 {
            let tx = c.transaction()?;
            tx.execute_batch(include_str!("../migrations/001_initial.sql"))?;
            tx.commit()?;
        }
        if version < 2 {
            let tx = c.transaction()?;
            tx.execute_batch(include_str!("../migrations/002_live_ingest.sql"))?;
            tx.commit()?;
        }
        Ok(Self { connection: c })
    }
    pub(crate) fn stored_version(&self) -> Result<i64, CoreError> {
        self.connection
            .pragma_query_value(None, "user_version", |r| r.get(0))
            .map_err(Into::into)
    }
    pub fn snapshot(&self) -> Result<Snapshot, CoreError> {
        let mut query=self.connection.prepare("SELECT c.id,a.platform,c.title,c.preview,c.updated_at,c.unread,c.kind,c.fixture FROM conversations c JOIN accounts a ON c.account_id=a.id ORDER BY c.updated_at DESC,c.id LIMIT 200")?;
        let conversations = query
            .query_map([], |r| {
                Ok(Conversation {
                    id: r.get(0)?,
                    platform: if r.get::<_, String>(1)? == "messenger" {
                        Platform::Messenger
                    } else {
                        Platform::Zalo
                    },
                    title: r.get(2)?,
                    preview: r.get(3)?,
                    updated_at: r.get(4)?,
                    unread: r.get(5)?,
                    kind: r.get(6)?,
                    fixture: r.get(7)?,
                })
            })?
            .collect::<Result<Vec<_>, _>>()?;
        let fixture_count = conversations.iter().filter(|x| x.fixture).count();
        Ok(Snapshot {
            version: PROTOCOL_VERSION,
            schema_version: self.stored_version()?,
            conversations,
            fixture_count,
            storage_mode: "sqlite_plaintext_dpapi_secrets",
        })
    }
    pub fn messages(&self, id: &str) -> Result<Vec<Message>, CoreError> {
        if id.len() > 128 {
            return Err(CoreError::Invalid);
        }
        let mut query=self.connection.prepare("SELECT id,body,source_time,self_sent,content_type,fixture FROM (SELECT * FROM messages WHERE conversation_id=?1 ORDER BY source_time DESC,id DESC LIMIT 100) ORDER BY source_time,id")?;
        Ok(query
            .query_map([id], |r| {
                Ok(Message {
                    id: r.get(0)?,
                    body: r.get(1)?,
                    source_time: r.get(2)?,
                    self_sent: r.get(3)?,
                    content_type: r.get(4)?,
                    fixture: r.get(5)?,
                })
            })?
            .collect::<Result<Vec<_>, _>>()?)
    }
    pub fn save_draft(&self, input: DraftInput) -> Result<(), CoreError> {
        input.validate()?;
        self.connection.execute("INSERT INTO drafts VALUES(?1,?2,unixepoch()*1000) ON CONFLICT(conversation_id) DO UPDATE SET body=excluded.body,updated_at=excluded.updated_at",params![input.conversation_id,input.body])?;
        Ok(())
    }
    pub fn draft(&self, id: &str) -> Result<String, CoreError> {
        use rusqlite::OptionalExtension;
        if id.len() > 128 {
            return Err(CoreError::Invalid);
        }
        Ok(self
            .connection
            .query_row(
                "SELECT body FROM drafts WHERE conversation_id=?1",
                [id],
                |r| r.get(0),
            )
            .optional()?
            .unwrap_or_default())
    }
    pub fn seed_fixture(&mut self) -> Result<(), CoreError> {
        let tx = self.connection.transaction()?;
        for (account, platform) in [("fixture-messenger", "messenger"), ("fixture-zalo", "zalo")] {
            tx.execute(
                "INSERT OR IGNORE INTO accounts VALUES(?1,?2,'fixture','Tài khoản kiểm thử',1)",
                params![account, platform],
            )?;
        }
        for (id, account, kind, title, body, time) in [
            (
                "fixture-m-user",
                "fixture-messenger",
                "user",
                "An · mẫu",
                "Một hộp thư cho các cuộc trò chuyện.",
                1793667960000_i64,
            ),
            (
                "fixture-z-user",
                "fixture-zalo",
                "user",
                "Bình · mẫu",
                "Dữ liệu này chỉ nằm trên máy để kiểm tra giao diện.",
                1793667900000_i64,
            ),
            (
                "fixture-m-group",
                "fixture-messenger",
                "group",
                "Nhóm thiết kế · mẫu",
                "G1 đã có nền tảng. Kết nối tài khoản thật ở G2.",
                1793667600000_i64,
            ),
        ] {
            tx.execute("INSERT OR IGNORE INTO conversations(id,account_id,source_id,kind,title,preview,updated_at,unread,fixture) VALUES(?1,?2,'fixture',?3,?4,?5,?6,0,1)",params![id,account,kind,title,body,time])?;
            tx.execute("INSERT OR IGNORE INTO messages(id,conversation_id,source_id,body,content_type,source_time,received_time,updated_time,self_sent,fixture) VALUES(?1,?2,'fixture',?3,'text',?4,?4,?4,0,1)",params![format!("{id}-message"),id,body,time])?;
        }
        tx.commit()?;
        Ok(())
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn migration_reopen_and_draft_durability() {
        let dir = tempfile::tempdir().unwrap();
        let path = dir.path().join("app.db");
        {
            let mut db = Database::open(&path).unwrap();
            db.seed_fixture().unwrap();
            db.seed_fixture().unwrap();
            assert_eq!(db.snapshot().unwrap().conversations.len(), 3);
            db.save_draft(DraftInput {
                version: 1,
                conversation_id: "fixture-m-user".into(),
                body: "Bản nháp tiếng Việt".into(),
            })
            .unwrap();
        }
        let db = Database::open(&path).unwrap();
        assert_eq!(db.draft("fixture-m-user").unwrap(), "Bản nháp tiếng Việt");
        assert!(
            db.connection
                .execute(
                    "INSERT INTO message_search(message_search) VALUES('integrity-check')",
                    []
                )
                .is_ok()
        );
    }
    #[test]
    fn future_schema_and_wrong_version_are_rejected() {
        let c = Connection::open_in_memory().unwrap();
        c.pragma_update(None, "user_version", 99).unwrap();
        assert!(Database::initialize(c).is_err());
        assert!(
            DraftInput {
                version: 2,
                conversation_id: "x".into(),
                body: "".into()
            }
            .validate()
            .is_err()
        );
    }
    #[test]
    fn namespace_and_order_and_foreign_keys() {
        let mut db = Database::initialize(Connection::open_in_memory().unwrap()).unwrap();
        db.seed_fixture().unwrap();
        let snapshot = db.snapshot().unwrap();
        assert_eq!(snapshot.conversations[0].id, "fixture-m-user");
        // The same source ID is legal across different accounts and kinds.
        assert_eq!(snapshot.conversations.len(), 3);
        assert!(
            db.save_draft(DraftInput {
                version: 1,
                conversation_id: "missing".into(),
                body: "x".into()
            })
            .is_err()
        );
        assert_eq!(db.messages("fixture-m-user").unwrap().len(), 1);
    }
}
#[derive(serde::Deserialize)]
#[serde(deny_unknown_fields, rename_all = "camelCase")]
pub struct LiveMessage {
    pub thread_id: String,
    pub source_id: String,
    pub kind: String,
    pub title: String,
    pub body: String,
    pub content_type: String,
    pub source_time: i64,
    pub self_sent: bool,
    pub historical: bool,
}
impl Database {
    pub fn live_account(&self, source_id: &str, name: &str) -> Result<String, CoreError> {
        if source_id.is_empty()
            || source_id.len() > 64
            || !source_id
                .chars()
                .all(|c| c.is_ascii_alphanumeric() || c == '_' || c == '-')
            || name.len() > 1024
        {
            return Err(CoreError::Protocol);
        }
        let id = uuid::Uuid::new_v4().to_string();
        let tx = self.connection.unchecked_transaction()?;
        tx.execute("INSERT INTO accounts(id,platform,source_id,display_name,fixture) VALUES(?1,'zalo',?2,?3,0) ON CONFLICT(platform,source_id) DO UPDATE SET display_name=excluded.display_name",params![id, source_id, name])?;
        let stored: String = tx.query_row(
            "SELECT id FROM accounts WHERE platform='zalo' AND source_id=?1 AND fixture=0",
            [source_id],
            |r| r.get(0),
        )?;
        tx.execute(
            "DELETE FROM session_references WHERE vault_key='zalo-primary' AND account_id<>?1",
            [&stored],
        )?;
        tx.execute("INSERT INTO session_references(account_id,vault_key) VALUES(?1,'zalo-primary') ON CONFLICT(account_id) DO UPDATE SET vault_key=excluded.vault_key",[&stored])?;
        tx.commit()?;
        Ok(stored)
    }
    pub fn ingest_live(
        &mut self,
        account: &str,
        batch: &str,
        messages: &[LiveMessage],
    ) -> Result<usize, CoreError> {
        if uuid::Uuid::parse_str(batch).is_err() || messages.len() > 25 {
            return Err(CoreError::Protocol);
        }
        for m in messages {
            if m.thread_id.is_empty()
                || m.thread_id.len() > 64
                || m.source_id.is_empty()
                || m.source_id.len() > 128
                || !["user", "group"].contains(&m.kind.as_str())
                || m.title.len() > 1024
                || m.body.len() > 32000
                || m.source_time <= 0
                || m.source_time > 9_007_199_254_740_991
                || ![
                    "text",
                    "image",
                    "video",
                    "audio",
                    "file",
                    "sticker",
                    "unsupported",
                ]
                .contains(&m.content_type.as_str())
            {
                return Err(CoreError::Protocol);
            }
        }
        let tx = self.connection.transaction()?;
        let valid: bool = tx.query_row(
            "SELECT EXISTS(SELECT 1 FROM accounts WHERE id=?1 AND platform='zalo' AND fixture=0)",
            [account],
            |r| r.get(0),
        )?;
        if !valid {
            return Err(CoreError::Protocol);
        }
        let fresh = tx.execute("INSERT OR IGNORE INTO live_ingest_receipts(account_id,batch_id,committed_at) VALUES(?1,?2,unixepoch()*1000)",params![account,batch])?;
        if fresh == 0 {
            tx.commit()?;
            return Ok(0);
        }
        let mut inserted = 0;
        for m in messages {
            let new_id = uuid::Uuid::new_v4().to_string();
            tx.execute("INSERT INTO conversations(id,account_id,source_id,kind,title,fixture) VALUES(?1,?2,?3,?4,?5,0) ON CONFLICT(account_id,source_id,kind) DO UPDATE SET title=excluded.title",params![new_id,account,m.thread_id,m.kind,m.title])?;
            let cid: String = tx.query_row(
                "SELECT id FROM conversations WHERE account_id=?1 AND source_id=?2 AND kind=?3",
                params![account, m.thread_id, m.kind],
                |r| r.get(0),
            )?;
            let mid = uuid::Uuid::new_v4().to_string();
            let changed=tx.execute("INSERT OR IGNORE INTO messages(id,conversation_id,source_id,body,content_type,source_time,received_time,updated_time,self_sent,fixture) VALUES(?1,?2,?3,?4,?5,?6,unixepoch()*1000,?6,?7,0)",params![mid,cid,m.source_id,m.body,m.content_type,m.source_time,m.self_sent])?;
            if changed > 0 {
                inserted += 1;
                tx.execute("UPDATE conversations SET preview=CASE WHEN ?2>=updated_at THEN ?3 ELSE preview END, updated_at=MAX(updated_at,?2), unread=unread+?4 WHERE id=?1",params![cid,m.source_time,m.body,i64::from(!m.self_sent && !m.historical)])?;
            }
        }
        tx.execute("DELETE FROM live_ingest_receipts WHERE account_id=?1 AND committed_at < (unixepoch()-604800)*1000",[account])?;
        tx.commit()?;
        Ok(inserted)
    }
}
#[cfg(test)]
mod live_tests {
    use super::*;
    fn message(id: &str, time: i64, historical: bool, kind: &str) -> LiveMessage {
        LiveMessage {
            thread_id: "111".into(),
            source_id: id.into(),
            kind: kind.into(),
            title: "Chat tổng hợp".into(),
            body: format!("Tin {id}"),
            content_type: "text".into(),
            source_time: time,
            self_sent: false,
            historical,
        }
    }
    #[test]
    fn replay_history_and_account_namespaces_are_durable() {
        let temp = tempfile::tempdir().unwrap();
        let path = temp.path().join("live.db");
        let mut db = Database::open(&path).unwrap();
        let a = db.live_account("42", "A").unwrap();
        let b = db.live_account("43", "B").unwrap();
        let batch = uuid::Uuid::new_v4().to_string();
        assert_eq!(
            db.ingest_live(&a, &batch, &[message("new", 200, false, "user")])
                .unwrap(),
            1
        );
        assert_eq!(
            db.ingest_live(&a, &batch, &[message("new", 200, false, "user")])
                .unwrap(),
            0
        );
        assert_eq!(
            db.ingest_live(
                &a,
                &uuid::Uuid::new_v4().to_string(),
                &[
                    message("new", 200, false, "user"),
                    message("old", 100, true, "user")
                ]
            )
            .unwrap(),
            1
        );
        db.ingest_live(
            &b,
            &uuid::Uuid::new_v4().to_string(),
            &[message("new", 200, false, "user")],
        )
        .unwrap();
        db.ingest_live(
            &a,
            &uuid::Uuid::new_v4().to_string(),
            &[message("new", 201, false, "group")],
        )
        .unwrap();
        drop(db);
        let reopened = Database::open(&path).unwrap();
        let snapshot = reopened.snapshot().unwrap();
        assert_eq!(snapshot.schema_version, 2);
        assert_eq!(snapshot.conversations.len(), 3);
        let conversation = snapshot
            .conversations
            .iter()
            .find(|c| c.kind == "user" && reopened.messages(&c.id).unwrap().len() == 2)
            .unwrap();
        assert_eq!(conversation.preview, "Tin new");
        assert_eq!(conversation.updated_at, 200);
        assert_eq!(conversation.unread, 1);
        let messages = reopened.messages(&conversation.id).unwrap();
        assert_eq!(messages[0].body, "Tin old");
        assert_eq!(messages[1].body, "Tin new");
        assert!(!messages[0].fixture);
    }
    #[test]
    fn rejects_untrusted_batches_atomically_and_upgrades_v1() {
        let c = Connection::open_in_memory().unwrap();
        c.execute_batch(include_str!("../migrations/001_initial.sql"))
            .unwrap();
        let mut db = Database::initialize(c).unwrap();
        let account = db.live_account("42", "A").unwrap();
        let mut invalid = message("bad", 300, false, "room");
        invalid.body = "INVALID".into();
        assert!(
            db.ingest_live(
                &account,
                &uuid::Uuid::new_v4().to_string(),
                &[message("ok", 200, false, "user"), invalid]
            )
            .is_err()
        );
        assert!(db.snapshot().unwrap().conversations.is_empty());
        assert!(
            db.ingest_live(
                "missing",
                &uuid::Uuid::new_v4().to_string(),
                &[message("ok", 200, false, "user")]
            )
            .is_err()
        );
        assert!(db.ingest_live(&account, "not-a-uuid", &[]).is_err());
    }
}
