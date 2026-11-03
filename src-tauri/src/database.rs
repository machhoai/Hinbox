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
        if version > 1 {
            return Err(CoreError::Storage);
        }
        if version == 0 {
            let tx = c.transaction()?;
            tx.execute_batch(include_str!("../migrations/001_initial.sql"))?;
            tx.commit()?;
        }
        Ok(Self { connection: c })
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
            schema_version: 1,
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
