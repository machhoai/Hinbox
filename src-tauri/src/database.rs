use crate::{domain::*, error::CoreError};
use rusqlite::{Connection, params};
use std::path::Path;

pub(crate) const SCHEMA_VERSION: i64 = 33;

pub struct Database {
    pub(crate) connection: Connection,
    pub media_store: Option<crate::media_store::MediaStore>,
    pub notification_sink: Option<tokio::sync::mpsc::Sender<String>>,
    notification_since: std::collections::HashMap<String, i64>,
    pub(crate) visible_media: Option<crate::activity::VisibleMedia>,
}
impl Database {
    // data_version catches commits from the separate importer connection;
    // total_changes catches writes through this connection. Read-only polls
    // leave both values unchanged. A token is scoped to this DB connection.
    pub(crate) fn ui_revision(&self) -> Result<String, CoreError> {
        let local: i64 = self
            .connection
            .query_row("SELECT total_changes()", [], |r| r.get(0))?;
        let external: i64 = self
            .connection
            .pragma_query_value(None, "data_version", |r| r.get(0))?;
        Ok(format!("{local}:{external}"))
    }
    // A mobile import gets its own WAL connection. It must not hold the live
    // actor's mutex or run startup repair against in-flight sends.
    pub(crate) fn open_mobile_import(path: &Path) -> Result<Self, CoreError> {
        let initial =
            Connection::open_with_flags(path, rusqlite::OpenFlags::SQLITE_OPEN_READ_WRITE)?;
        let physical = crate::storage_paths::database_file(&initial)?;
        drop(initial);
        let c = Connection::open_with_flags(physical, rusqlite::OpenFlags::SQLITE_OPEN_READ_WRITE)?;
        c.busy_timeout(std::time::Duration::from_secs(5))?;
        c.pragma_update(None, "foreign_keys", true)?;
        c.pragma_update(None, "synchronous", "FULL")?;
        let version: i64 = c.pragma_query_value(None, "user_version", |r| r.get(0))?;
        let journal: String = c.pragma_query_value(None, "journal_mode", |r| r.get(0))?;
        if version != SCHEMA_VERSION || journal != "wal" {
            return Err(CoreError::Storage);
        }
        Ok(Self {
            connection: c,
            media_store: None,
            notification_sink: None,
            notification_since: Default::default(),
            visible_media: None,
        })
    }
    pub fn notification_preview(&self, id: &str) -> Result<(String, String), CoreError> {
        self.connection.query_row("SELECT a.platform,c.title,m.sender_name,m.body FROM conversations c JOIN accounts a ON a.id=c.account_id JOIN messages m ON m.conversation_id=c.id WHERE c.id=?1 AND m.self_sent=0 ORDER BY m.source_time DESC,m.id DESC LIMIT 1",[id],|r| {
            let platform:String=r.get(0)?;let title:String=r.get(1)?;let sender:String=r.get(2)?;let body:String=r.get(3)?;
            let label=if platform=="messenger" {"Messenger"} else {"Zalo"};
            let content=if sender.is_empty() || sender==title {body} else {format!("{sender}: {body}")};
            Ok((format!("{label} · {title}"),content.chars().take(240).collect()))
        }).map_err(Into::into)
    }
    pub fn history_reference(&self, id: &str, before: i64) -> Result<String, CoreError> {
        use rusqlite::OptionalExtension;
        Ok(self.connection.query_row("SELECT source_id FROM messages WHERE conversation_id=?1 AND source_time=?2 ORDER BY id LIMIT 1",params![id,before],|r|r.get(0)).optional()?.unwrap_or_default())
    }
    pub fn messenger_thread(&self, id: &str) -> Result<String, CoreError> {
        self.connection.query_row("SELECT c.source_id FROM conversations c JOIN accounts a ON a.id=c.account_id JOIN session_references s ON s.account_id=a.id WHERE c.id=?1 AND a.platform='messenger' AND s.vault_key='messenger-primary' AND c.fixture=0",[id],|r|r.get(0)).map_err(Into::into)
    }
    pub fn open(path: &Path) -> Result<Self, CoreError> {
        let initial = Connection::open(path)?;
        let physical = crate::storage_paths::database_file(&initial)?;
        // All connections must agree on WAL/SHM filenames before any writes.
        drop(initial);
        let mut db = Self::initialize(Connection::open(&physical)?)?;
        db.media_store = Some(crate::media_store::MediaStore::new(
            physical
                .parent()
                .ok_or(CoreError::Storage)?
                .join("media-cache"),
        )?);
        let store = db.media_store.clone().ok_or(CoreError::Storage)?;
        store.cleanup(&mut db, false)?;
        Ok(db)
    }
    fn initialize(mut c: Connection) -> Result<Self, CoreError> {
        // A restart can overlap a committed import batch. Install the busy
        // handler before journal-mode PRAGMAs, which can also require a lock.
        c.busy_timeout(std::time::Duration::from_secs(5))?;
        c.pragma_update(None, "foreign_keys", true)?;
        c.pragma_update(None, "journal_mode", "WAL")?;
        c.pragma_update(None, "synchronous", "FULL")?;
        let version: i64 = c.pragma_query_value(None, "user_version", |r| r.get(0))?;
        if version > SCHEMA_VERSION {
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
        if version < 3 {
            let tx = c.transaction()?;
            tx.execute_batch(include_str!("../migrations/003_message_sender.sql"))?;
            tx.commit()?;
        }
        if version < 4 {
            let tx = c.transaction()?;
            tx.execute_batch(include_str!("../migrations/004_rich_messages.sql"))?;
            tx.commit()?;
        }
        if version < 5 {
            let tx = c.transaction()?;
            tx.execute_batch(include_str!("../migrations/005_inbox_activity.sql"))?;
            tx.commit()?;
        }
        if version < 6 {
            let tx = c.transaction()?;
            tx.execute_batch(include_str!("../migrations/006_reaction_events.sql"))?;
            tx.commit()?;
        }
        if version < 7 {
            let tx = c.transaction()?;
            tx.execute_batch(include_str!("../migrations/007_mobile_import.sql"))?;
            tx.commit()?;
        }
        if version < 8 {
            let tx = c.transaction()?;
            tx.execute_batch(include_str!("../migrations/008_mobile_archive.sql"))?;
            tx.commit()?;
        }
        if version < 9 {
            let tx = c.transaction()?;
            tx.execute_batch(include_str!("../migrations/009_avatars.sql"))?;
            tx.commit()?;
        }
        if version < 10 {
            let tx = c.transaction()?;
            tx.execute_batch(include_str!("../migrations/010_remove_demo.sql"))?;
            tx.commit()?;
        }
        if version < 11 {
            let tx = c.transaction()?;
            tx.execute_batch(include_str!("../migrations/011_avatar_failures.sql"))?;
            tx.commit()?;
        }
        if version < 12 {
            let tx = c.transaction()?;
            tx.execute_batch(include_str!("../migrations/012_contacts.sql"))?;
            tx.commit()?;
        }
        if version < 13 {
            let tx = c.transaction()?;
            tx.execute_batch(include_str!("../migrations/013_friend_requests.sql"))?;
            tx.commit()?;
        }
        if version < 14 {
            let tx = c.transaction()?;
            tx.execute_batch(include_str!("../migrations/014_download_history_index.sql"))?;
            tx.commit()?;
        }
        if version < 15 {
            let tx = c.transaction()?;
            tx.execute_batch(include_str!("../migrations/015_friend_actions.sql"))?;
            tx.commit()?;
        }
        if version < 16 {
            let tx = c.transaction()?;
            tx.execute_batch(include_str!("../migrations/016_zalo_aliases.sql"))?;
            tx.commit()?;
        }
        if version < 17 {
            let tx = c.transaction()?;
            tx.execute_batch(include_str!("../migrations/017_conversation_members.sql"))?;
            tx.commit()?;
        }
        if version < 18 {
            let tx = c.transaction()?;
            tx.execute_batch(include_str!("../migrations/018_mentions.sql"))?;
            tx.commit()?;
        }
        if version < 19 {
            let tx = c.transaction()?;
            tx.execute_batch(include_str!("../migrations/019_messenger_themes.sql"))?;
            tx.commit()?;
        }
        if version < 20 {
            let tx = c.transaction()?;
            tx.execute_batch(include_str!("../migrations/020_messenger_theme_refresh.sql"))?;
            tx.commit()?;
        }
        // A development build stored previews directly on messages at version 21.
        let early_preview_schema = version == 21
            && c.query_row(
                "SELECT EXISTS(SELECT 1 FROM pragma_table_info('messages') WHERE name='link_previews')",
                [],
                |r| r.get::<_, bool>(0),
            )?;
        if version < 21 || early_preview_schema {
            let tx = c.transaction()?;
            tx.execute_batch(include_str!("../migrations/021_message_link_previews.sql"))?;
            if early_preview_schema {
                tx.execute_batch(
                    "INSERT OR IGNORE INTO message_link_previews(message_id,data)
                     SELECT id,link_previews FROM messages WHERE link_previews IS NOT NULL;
                     ALTER TABLE messages DROP COLUMN link_previews;",
                )?;
            }
            tx.commit()?;
        }
        if version < 22 {
            let tx = c.transaction()?;
            tx.execute_batch(
                "UPDATE messenger_themes SET generation=generation+1;
                 PRAGMA user_version=22;",
            )?;
            tx.commit()?;
        }
        if version < 23 {
            let tx = c.transaction()?;
            tx.execute_batch(
                "UPDATE messenger_themes SET generation=generation+1;
                 PRAGMA user_version=23;",
            )?;
            tx.commit()?;
        }
        if version < 24 {
            let tx = c.transaction()?;
            tx.execute_batch(
                "UPDATE messenger_themes SET generation=generation+1;
                 PRAGMA user_version=24;",
            )?;
            tx.commit()?;
        }
        if version < 25 {
            let tx = c.transaction()?;
            tx.execute_batch(
                "UPDATE messenger_themes SET generation=generation+1;
                 PRAGMA user_version=25;",
            )?;
            tx.commit()?;
        }
        if version < 26 {
            let tx = c.transaction()?;
            tx.execute_batch(
                "UPDATE messenger_themes SET generation=generation+1;
                 PRAGMA user_version=26;",
            )?;
            tx.commit()?;
        }
        // Some databases marked as v27 are missing one or more Zalo styles tables.
        let zalo_style_tables: i64 = c.query_row(
            "SELECT count(*) FROM sqlite_schema WHERE type='table' AND name IN (
                 'draft_zalo_styles', 'outbox_zalo_styles', 'message_zalo_styles'
             )",
            [],
            |r| r.get(0),
        )?;
        if version < 27 || zalo_style_tables != 3 {
            let tx = c.transaction()?;
            tx.execute_batch(include_str!("../migrations/027_zalo_text_styles.sql"))?;
            if version < 27 {
                tx.pragma_update(None, "user_version", 27)?;
            }
            tx.commit()?;
        }
        if version < 28 {
            let tx = c.transaction()?;
            tx.execute_batch(include_str!("../migrations/028_zalo_unread_marks.sql"))?;
            tx.commit()?;
        }
        if version < 29 {
            let tx = c.transaction()?;
            tx.execute_batch(include_str!(
                "../migrations/029_conversation_read_marks.sql"
            ))?;
            tx.commit()?;
        }
        if version < 30 {
            let tx = c.transaction()?;
            tx.execute_batch(include_str!("../migrations/030_conversation_mutes.sql"))?;
            tx.commit()?;
        }
        if version < 31 {
            let tx = c.transaction()?;
            let has_provider_expiry: bool = tx.query_row(
                "SELECT EXISTS(SELECT 1 FROM pragma_table_info('conversation_mutes') WHERE name='provider_expires_at')",
                [],
                |row| row.get(0),
            )?;
            if !has_provider_expiry {
                tx.execute_batch(include_str!(
                    "../migrations/031_conversation_mute_provider_state.sql"
                ))?;
            }
            tx.pragma_update(None, "user_version", 31)?;
            tx.commit()?;
        }
        if version < 32 {
            let tx = c.transaction()?;
            let has_read_time: bool = tx.query_row(
                "SELECT EXISTS(SELECT 1 FROM pragma_table_info('receipt_events') WHERE name='read_at')",
                [],
                |row| row.get(0),
            )?;
            if !has_read_time {
                tx.execute_batch(include_str!("../migrations/032_receipt_read_time.sql"))?;
            }
            tx.pragma_update(None, "user_version", 32)?;
            tx.commit()?;
        }
        if version < 33 {
            let tx = c.transaction()?;
            tx.execute_batch(include_str!("../migrations/033_zalo_group_member_counts.sql"))?;
            tx.commit()?;
        }
        c.execute(
            "UPDATE conversation_mutes SET sync_state='unconfirmed' WHERE sync_state='sending'",
            [],
        )?;
        c.execute("UPDATE friend_actions SET state=CASE state WHEN 'sending' THEN 'unknown' ELSE 'not_dispatched' END,message='' WHERE state IN ('queued','sending')", [])?;
        c.execute(
            "UPDATE friend_request_sync SET state='failed' WHERE state IN ('queued','syncing')",
            [],
        )?;
        c.execute("UPDATE contact_sync SET state='failed',error_code='interrupted' WHERE state IN ('queued','syncing')", [])?;
        c.execute("DELETE FROM contact_staging", [])?;
        c.execute(
            "INSERT OR IGNORE INTO app_settings(key,value) VALUES('media_retention_days','0')",
            [],
        )?;
        c.execute("UPDATE operations SET state=CASE WHEN operation='download' THEN 'failed' WHEN operation='read' THEN 'queued' ELSE 'unknown' END,error_code='interrupted' WHERE state='sending'",[])?;
        c.execute(
            "UPDATE attachments SET state='failed' WHERE state='downloading'",
            [],
        )?;
        c.execute(
            "UPDATE outbox SET state='unknown' WHERE state='sending'",
            [],
        )?;
        c.execute(
            "UPDATE avatar_cache SET state='pending',request_id=NULL WHERE state='fetching'",
            [],
        )?;
        Ok(Self {
            connection: c,
            notification_sink: None,
            notification_since: Default::default(),
            visible_media: None,
            media_store: None,
        })
    }
    pub(crate) fn stored_version(&self) -> Result<i64, CoreError> {
        self.connection
            .pragma_query_value(None, "user_version", |r| r.get(0))
            .map_err(Into::into)
    }
    pub fn conversation_page(
        &self,
        before: Option<&ConversationCursor>,
    ) -> Result<ConversationPage, CoreError> {
        if before.is_some_and(|c| c.id.is_empty() || c.id.len() > 128 || c.updated_at < 0) {
            return Err(CoreError::Invalid);
        }
        let mut conversations = self.query_conversations(before, None, 201)?;
        let more = conversations.len() > 200;
        conversations.truncate(200);
        let next = if more {
            conversations.last().map(|c| ConversationCursor {
                updated_at: c.updated_at,
                id: c.id.clone(),
            })
        } else {
            None
        };
        Ok(ConversationPage {
            conversations,
            next,
        })
    }
    pub fn conversations_by_id(&self, ids: &[String]) -> Result<Vec<Conversation>, CoreError> {
        if ids.len() > 200 || ids.iter().any(|id| id.is_empty() || id.len() > 128) {
            return Err(CoreError::Invalid);
        }
        let ids = serde_json::to_string(ids).map_err(|_| CoreError::Invalid)?;
        self.query_conversations(None, Some(&ids), 200)
    }
    fn query_conversations(
        &self,
        before: Option<&ConversationCursor>,
        ids: Option<&str>,
        limit: i64,
    ) -> Result<Vec<Conversation>, CoreError> {
        let mut query=self.connection.prepare("SELECT c.id,a.platform,coalesce(nullif(peer_member.nickname,''),peer.alias,c.title),c.preview,c.updated_at,c.unread,c.kind,c.fixture,coalesce(nullif(author_member.nickname,''),author.alias,latest.sender_name),latest.self_sent,c.title,(coalesce(read_mark.manual_unread,0)=1 OR (zalo_mark.marked_at IS NOT NULL AND zalo_mark.marked_at IS NOT read_mark.cleared_zalo_mark)),mute.expires_at,mute.sync_state FROM conversations c JOIN accounts a ON c.account_id=a.id LEFT JOIN messages latest ON latest.id=(SELECT m.id FROM messages m WHERE m.conversation_id=c.id AND m.source_time=c.updated_at AND m.body=c.preview ORDER BY m.id DESC LIMIT 1) LEFT JOIN zalo_aliases peer ON c.kind='user' AND peer.account_id=c.account_id AND peer.source_id=c.source_id LEFT JOIN zalo_aliases author ON latest.self_sent=0 AND author.account_id=c.account_id AND author.source_id=latest.sender_source LEFT JOIN conversation_members peer_member ON a.platform='messenger' AND c.kind='user'
                 AND peer_member.account_id=c.account_id AND peer_member.thread_id=c.source_id
                 AND peer_member.kind=c.kind AND peer_member.source_id=CASE WHEN c.source_id LIKE '%@msgr' THEN substr(c.source_id,1,length(c.source_id)-5) ELSE c.source_id END
             LEFT JOIN conversation_members author_member ON a.platform='messenger' AND latest.self_sent=0
                 AND author_member.account_id=c.account_id AND author_member.thread_id=c.source_id
                 AND author_member.kind=c.kind AND author_member.source_id=CASE WHEN c.source_id LIKE '%@%' AND latest.sender_source LIKE '%@msgr' THEN substr(latest.sender_source,1,length(latest.sender_source)-5) ELSE latest.sender_source END
             LEFT JOIN zalo_unread_marks zalo_mark ON zalo_mark.account_id=c.account_id AND zalo_mark.thread_id=c.source_id AND zalo_mark.kind=c.kind
             LEFT JOIN conversation_read_marks read_mark ON read_mark.conversation_id=c.id
             LEFT JOIN conversation_mutes mute ON mute.conversation_id=c.id
             WHERE (?1 IS NULL OR c.updated_at < ?1 OR (c.updated_at=?1 AND c.id>?2))
               AND (?3 IS NULL OR (c.fixture=0 AND c.id IN (SELECT value FROM json_each(?3))))
             ORDER BY c.updated_at DESC,c.id LIMIT ?4")?;
        let conversations = query
            .query_map(
                params![
                    before.map(|c| c.updated_at),
                    before.map(|c| c.id.as_str()),
                    ids,
                    limit
                ],
                |r| {
                    Ok(Conversation {
                        id: r.get(0)?,
                        platform: if r.get::<_, String>(1)? == "messenger" {
                            Platform::Messenger
                        } else {
                            Platform::Zalo
                        },
                        title: r.get(2)?,
                        original_title: {
                            let original: String = r.get(10)?;
                            (original != r.get::<_, String>(2)?).then_some(original)
                        },
                        preview: r.get(3)?,
                        preview_sender_name: r.get(8)?,
                        preview_self_sent: r.get(9)?,
                        updated_at: r.get(4)?,
                        unread: r.get(5)?,
                        marked_unread: r.get(11)?,
                        notification_mute: crate::conversation_mutes::MuteView::from_row(r, 12)?,
                        kind: r.get(6)?,
                        fixture: r.get(7)?,
                    })
                },
            )?
            .collect::<Result<Vec<_>, _>>()?;
        Ok(conversations)
    }
    pub fn snapshot(&self) -> Result<Snapshot, CoreError> {
        let page = self.conversation_page(None)?;
        let conversations = page.conversations;
        let fixture_count = conversations.iter().filter(|x| x.fixture).count();
        Ok(Snapshot {
            version: PROTOCOL_VERSION,
            schema_version: self.stored_version()?,
            conversations,
            fixture_count,
            conversation_next: page.next,
            storage_mode: "sqlite_plaintext_dpapi_secrets",
        })
    }
    pub fn messages(&self, id: &str) -> Result<Vec<Message>, CoreError> {
        self.message_page(id, None)
    }
    pub fn mark_read_local(&self, id: &str) -> Result<(), CoreError> {
        if id.is_empty() || id.len() > 128 {
            return Err(CoreError::Invalid);
        }
        let tx = self.connection.unchecked_transaction()?;
        tx.execute("UPDATE conversations SET unread=0 WHERE id=?1", [id])?;
        tx.execute(
            "UPDATE messages SET local_read=1 WHERE conversation_id=?1",
            [id],
        )?;
        tx.execute("INSERT INTO conversation_reads SELECT ?1,coalesce(max(m.source_time),0),'~' FROM conversations c LEFT JOIN messages m ON m.conversation_id=c.id WHERE c.id=?1 GROUP BY c.id ON CONFLICT(conversation_id) DO UPDATE SET source_time=max(source_time,excluded.source_time),message_id='~'",[id])?;
        tx.execute(
            "INSERT INTO conversation_read_marks(conversation_id,manual_unread,cleared_zalo_mark)
             SELECT c.id,0,z.marked_at FROM conversations c LEFT JOIN zalo_unread_marks z
               ON z.account_id=c.account_id AND z.thread_id=c.source_id AND z.kind=c.kind
             WHERE c.id=?1
             ON CONFLICT(conversation_id) DO UPDATE SET manual_unread=0,cleared_zalo_mark=excluded.cleared_zalo_mark",
            [id],
        )?;
        tx.commit()?;
        Ok(())
    }
    pub fn mark_unread_local(&self, id: &str) -> Result<(), CoreError> {
        if id.is_empty() || id.len() > 128 {
            return Err(CoreError::Invalid);
        }
        let changed = self.connection.execute(
            "INSERT INTO conversation_read_marks(conversation_id,manual_unread)
             SELECT id,1 FROM conversations WHERE id=?1 AND fixture=0
             ON CONFLICT(conversation_id) DO UPDATE SET manual_unread=1",
            [id],
        )?;
        if changed == 0 {
            return Err(CoreError::Invalid);
        }
        Ok(())
    }
    pub fn message_page(&self, id: &str, before: Option<&str>) -> Result<Vec<Message>, CoreError> {
        self.filtered_message_page(id, before, None)
    }
    pub fn shared_media_page(
        &self,
        id: &str,
        before: Option<&str>,
        kind: &str,
    ) -> Result<Vec<Message>, CoreError> {
        if !["image", "video", "audio", "sticker", "file"].contains(&kind) {
            return Err(CoreError::Invalid);
        }
        self.filtered_message_page(id, before, Some(kind))
    }
    fn filtered_message_page(
        &self,
        id: &str,
        before: Option<&str>,
        kind: Option<&str>,
    ) -> Result<Vec<Message>, CoreError> {
        if id.len() > 128 {
            return Err(CoreError::Invalid);
        }
        if before.is_some_and(|cursor| cursor.len() > 128) {
            return Err(CoreError::Invalid);
        }
        let mut query = self.connection.prepare(
            "SELECT page.id,page.body,page.source_time,page.self_sent,page.content_type,page.fixture,
                    coalesce(nullif(author_member.nickname,''),author.alias,page.sender_name),page.sender_source,CASE WHEN page.recalled=0 AND page.edited=0 THEN mention.data END
             FROM (
                 SELECT * FROM messages m WHERE conversation_id=?1
                 AND (?2 IS NULL OR (source_time,id)<(
                     SELECT source_time,id FROM messages WHERE conversation_id=?1 AND id=?2
                 ))
                 AND (?3 IS NULL OR EXISTS(
                     SELECT 1 FROM attachments a WHERE a.message_id=m.id AND a.kind=?3 AND a.state!='recalled'
                         AND coalesce(a.source_key NOT LIKE 'link-preview:%',1)
                         AND coalesce(a.source_key NOT LIKE 'media-preview:%',1)
                 ))
                 ORDER BY source_time DESC,id DESC LIMIT 100
             ) page JOIN conversations c ON c.id=page.conversation_id
             LEFT JOIN message_mentions mention ON mention.message_id=page.id
             LEFT JOIN zalo_aliases author ON page.self_sent=0
                 AND author.account_id=c.account_id AND author.source_id=page.sender_source
             LEFT JOIN conversation_members author_member ON page.self_sent=0
                 AND author_member.account_id=c.account_id AND author_member.thread_id=c.source_id
                 AND author_member.kind=c.kind AND author_member.source_id=CASE WHEN c.source_id LIKE '%@%' AND page.sender_source LIKE '%@msgr' THEN substr(page.sender_source,1,length(page.sender_source)-5) ELSE page.sender_source END
             ORDER BY page.source_time,page.id",
        )?;
        let mut rows = query
            .query_map(params![id, before, kind], |r| {
                Ok(Message {
                    id: r.get(0)?,
                    body: r.get(1)?,
                    source_time: r.get(2)?,
                    self_sent: r.get(3)?,
                    content_type: r.get(4)?,
                    fixture: r.get(5)?,
                    sender_name: r.get(6)?,
                    sender_key: {
                        use sha2::{Digest, Sha256};
                        let source: String = r.get(7)?;
                        if source.is_empty() {
                            None
                        } else {
                            Some(format!("{:x}", Sha256::digest(format!("{id}\0{source}"))))
                        }
                    },
                    mentions: r
                        .get::<_, Option<String>>(8)?
                        .and_then(|s| serde_json::from_str(&s).ok())
                        .unwrap_or_default(),
                    mention_names: Default::default(),
                    delivery_state: None,
                    read_by: None,
                    rich: Default::default(),
                })
            })?
            .collect::<Result<Vec<_>, _>>()?;
        let mention_names: std::collections::HashMap<_, _> = if rows
            .iter()
            .any(|row| row.mentions.iter().any(|mention| mention.uid != "-1"))
        {
            self.conversation_members(id)?
                .into_iter()
                .map(|member| (member.source_id, member.name))
                .collect()
        } else {
            Default::default()
        };
        let peer_read_through = if rows.iter().any(|message| message.self_sent) {
            self.peer_read_through(id)?
        } else {
            0
        };
        for m in &mut rows {
            for mention in &m.mentions {
                if let Some(name) = mention_names.get(&mention.uid) {
                    m.mention_names.insert(mention.uid.clone(), name.clone());
                }
            }
            m.rich = self.rich_view(&m.id)?;
            if m.self_sent {
                if m.source_time <= peer_read_through {
                    m.delivery_state = Some("read".into());
                } else {
                    let (state, readers) = self.message_delivery(&m.id)?;
                    m.delivery_state = Some(state);
                    m.read_by = readers;
                }
            }
        }
        Ok(rows)
    }
    #[cfg(test)]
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
    #[cfg(test)]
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
    fn reopens_partial_v27_and_restores_zalo_message_reads() {
        let temp = tempfile::tempdir().unwrap();
        let path = temp.path().join("partial-v27.sqlite3");
        let mut db = Database::open(&path).unwrap();
        db.seed_fixture().unwrap();
        let conversation = "fixture-z-user";
        let draft = "Keep this draft";
        db.save_formatted_draft(
            DraftInput {
                version: 1,
                conversation_id: conversation.into(),
                body: draft.into(),
            },
            &[],
            &[crate::zalo_styles::ZaloStyle {
                start: 0,
                len: 4,
                st: "b".into(),
            }],
        )
        .unwrap();
        assert_eq!(db.messages(conversation).unwrap().len(), 1);
        db.connection
            .execute_batch("DROP TABLE message_zalo_styles; DROP TABLE outbox_zalo_styles; DROP TABLE zalo_unread_marks; PRAGMA user_version=27;")
            .unwrap();
        assert_eq!(db.stored_version().unwrap(), 27);
        assert!(matches!(db.messages(conversation), Err(CoreError::Storage)));
        drop(db);

        for _ in 0..2 {
            let db = Database::open(&path).unwrap();
            assert_eq!(db.stored_version().unwrap(), SCHEMA_VERSION);
            assert_eq!(db.messages(conversation).unwrap().len(), 1);
            let restored = db.mention_draft(conversation).unwrap();
            assert_eq!(restored.body, draft);
            assert_eq!(restored.styles[0].st, "b");
        }
    }

    #[test]
    fn ui_revision_detects_own_and_importer_writes_but_not_reads() {
        let temp = tempfile::tempdir().unwrap();
        let path = temp.path().join("revision.sqlite3");
        let db = Database::open(&path).unwrap();
        let first = db.ui_revision().unwrap();
        db.snapshot().unwrap();
        assert_eq!(first, db.ui_revision().unwrap());
        db.connection
            .execute(
                "INSERT INTO app_settings(key,value) VALUES('revision-test','one')",
                [],
            )
            .unwrap();
        let local = db.ui_revision().unwrap();
        assert_ne!(first, local);
        let importer = Database::open_mobile_import(&path).unwrap();
        importer
            .connection
            .execute(
                "UPDATE app_settings SET value='two' WHERE key='revision-test'",
                [],
            )
            .unwrap();
        assert_ne!(local, db.ui_revision().unwrap());
        let external = db.ui_revision().unwrap();
        db.snapshot().unwrap();
        assert_eq!(external, db.ui_revision().unwrap());
    }
    #[test]
    fn download_index_migrates_v13_without_changing_rows_and_serves_latest_result() {
        fn snapshot(db: &Database, table: &str) -> Vec<Vec<rusqlite::types::Value>> {
            let mut q = db
                .connection
                .prepare(&format!("SELECT * FROM {table} ORDER BY rowid"))
                .unwrap();
            let columns = q.column_count();
            q.query_map([], |row| {
                (0..columns).map(|column| row.get(column)).collect()
            })
            .unwrap()
            .collect::<Result<Vec<_>, _>>()
            .unwrap()
        }
        let temp = tempfile::tempdir().unwrap();
        let path = temp.path().join("index.sqlite3");
        let mut db = Database::open(&path).unwrap();
        db.seed_fixture().unwrap();
        db.save_draft(DraftInput {
            version: 1,
            conversation_id: "fixture-m-user".into(),
            body: "Keep draft".into(),
        })
        .unwrap();
        db.connection.execute("INSERT INTO attachments(id,message_id,kind,filename,state) VALUES('attachment','fixture-m-user-message','image','photo.jpg','failed')", []).unwrap();
        for (id, operation, target, at, error) in [
            ("old", "download", "attachment", 10, Some("download_failed")),
            ("tie-a", "download", "attachment", 20, Some("interrupted")),
            ("tie-z", "download", "attachment", 20, None),
            (
                "newer-read",
                "read",
                "attachment",
                30,
                Some("context_missing"),
            ),
            (
                "other-target",
                "download",
                "other",
                40,
                Some("download_failed"),
            ),
        ] {
            db.connection.execute("INSERT INTO operations(id,client_id,conversation_id,operation,target_id,state,error_code,created_at) VALUES(?1,?1,'fixture-m-user',?2,?3,'failed',?4,?5)", params![id,operation,target,error,at]).unwrap();
        }
        db.connection
            .execute(
                "UPDATE operations SET state='accepted' WHERE id='tie-z'",
                [],
            )
            .unwrap();
        db.connection
            .execute_batch("DROP TABLE message_link_previews; DROP TABLE messenger_themes; DROP TABLE conversation_members; DROP TABLE zalo_aliases; DROP TABLE friend_actions; DROP INDEX download_history_latest; PRAGMA user_version=13;")
            .unwrap();
        let tables = [
            "accounts",
            "conversations",
            "messages",
            "attachments",
            "operations",
            "drafts",
            "outbox",
        ];
        let before = tables.iter().map(|t| snapshot(&db, t)).collect::<Vec<_>>();
        drop(db);
        let db = Database::open(&path).unwrap();
        assert_eq!(db.stored_version().unwrap(), SCHEMA_VERSION);
        for (table, expected) in tables.iter().zip(&before) {
            assert_eq!(&snapshot(&db, table), expected, "migration changed {table}");
        }
        // A successful/latest retry clears an older failure, including timestamp ties.
        assert_eq!(
            db.rich_view("fixture-m-user-message").unwrap().attachments[0].error_code,
            None
        );
        for sql in [
            "SELECT error_code FROM operations WHERE operation='download' AND target_id=?1 ORDER BY created_at DESC,id DESC LIMIT 1",
            "SELECT (SELECT error_code FROM operations WHERE target_id=attachments.id AND operation='download' ORDER BY created_at DESC,id DESC LIMIT 1) FROM attachments WHERE id=?1",
        ] {
            let result: Option<String> = db
                .connection
                .query_row(sql, ["attachment"], |r| r.get(0))
                .unwrap();
            assert_eq!(result, None);
            let mut q = db
                .connection
                .prepare(&format!("EXPLAIN QUERY PLAN {sql}"))
                .unwrap();
            let plan = q
                .query_map(["attachment"], |r| r.get::<_, String>(3))
                .unwrap()
                .collect::<Result<Vec<_>, _>>()
                .unwrap()
                .join("\n");
            assert!(
                plan.contains("USING INDEX download_history_latest"),
                "{plan}"
            );
            assert!(!plan.contains("SCAN operations"), "{plan}");
            assert!(!plan.contains("TEMP B-TREE"), "{plan}");
        }
        assert_eq!(
            db.connection
                .query_row("SELECT count(*) FROM pragma_foreign_key_check", [], |r| r
                    .get::<_, i64>(
                    0
                ))
                .unwrap(),
            0
        );
        drop(db);
        let db = Database::open(&path).unwrap();
        assert_eq!(snapshot(&db, "operations"), before[4]);
        // Import connections require the current schema and continue accepting WAL.
        assert!(Database::open_mobile_import(&path).is_ok());
    }
    #[test]
    fn migration_removes_only_flagged_demo_and_keeps_real_chats_with_similar_text() {
        let temp = tempfile::tempdir().unwrap();
        let path = temp.path().join("inbox.sqlite3");
        let mut db = Database::open(&path).unwrap();
        db.seed_fixture().unwrap();
        db.save_draft(DraftInput {
            version: 1,
            conversation_id: "fixture-m-user".into(),
            body: "Demo draft".into(),
        })
        .unwrap();
        let account = db
            .provider_account("zalo", "actual-owner", "Tài khoản thật")
            .unwrap();
        db.ingest_live(
            &account,
            &uuid::Uuid::new_v4().to_string(),
            &[LiveMessage {
                thread_id: "real-source".into(),
                source_id: "fixture".into(),
                kind: "user".into(),
                title: "An · mẫu".into(),
                body: "Tin nhắn test".into(),
                content_type: "text".into(),
                sender_name: "An".into(),
                source_time: 100,
                self_sent: false,
                historical: false,
            }],
        )
        .unwrap();
        let real: String = db
            .connection
            .query_row(
                "SELECT id FROM conversations WHERE account_id=?1",
                [&account],
                |r| r.get(0),
            )
            .unwrap();
        db.save_draft(DraftInput {
            version: 1,
            conversation_id: real.clone(),
            body: "Real draft".into(),
        })
        .unwrap();
        db.connection
            .execute_batch("DROP TABLE message_link_previews; DROP TABLE messenger_themes; DROP TABLE conversation_members; DROP TABLE zalo_aliases; DROP TABLE friend_actions; DROP TABLE friend_requests; DROP TABLE friend_request_sync; DROP TABLE contact_staging; DROP TABLE contact_sync; DROP TABLE contacts; ALTER TABLE avatar_cache DROP COLUMN error_code; PRAGMA user_version=9")
            .unwrap();
        drop(db);
        let db = Database::open(&path).unwrap();
        assert_eq!(db.stored_version().unwrap(), SCHEMA_VERSION);
        for table in ["accounts", "conversations", "messages"] {
            assert_eq!(
                db.connection
                    .query_row(
                        &format!("SELECT count(*) FROM {table} WHERE fixture=1"),
                        [],
                        |r| r.get::<_, i64>(0)
                    )
                    .unwrap(),
                0
            );
        }
        let snapshot = db.snapshot().unwrap();
        assert_eq!(snapshot.conversations.len(), 1);
        assert_eq!(snapshot.conversations[0].id, real);
        assert_eq!(snapshot.conversations[0].unread, 1);
        assert_eq!(db.messages(&real).unwrap()[0].body, "Tin nhắn test");
        assert_eq!(db.draft(&real).unwrap(), "Real draft");
        assert_eq!(
            db.connection
                .query_row(
                    "SELECT count(*) FROM drafts WHERE conversation_id='fixture-m-user'",
                    [],
                    |r| r.get::<_, i64>(0)
                )
                .unwrap(),
            0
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
    fn missing_retention_setting_is_repaired_without_removing_existing_messages() {
        let dir = tempfile::tempdir().unwrap();
        let path = dir.path().join("repair.db");
        let mut db = Database::open(&path).unwrap();
        db.seed_fixture().unwrap();
        db.connection
            .execute(
                "DELETE FROM app_settings WHERE key='media_retention_days'",
                [],
            )
            .unwrap();
        drop(db);
        let db = Database::open(&path).unwrap();
        assert_eq!(
            db.connection
                .query_row(
                    "SELECT value FROM app_settings WHERE key='media_retention_days'",
                    [],
                    |r| r.get::<_, String>(0)
                )
                .unwrap(),
            "0"
        );
        assert_eq!(
            db.connection
                .query_row("SELECT COUNT(*) FROM messages", [], |r| r.get::<_, i64>(0))
                .unwrap(),
            3
        );
    }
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
#[derive(Clone, serde::Deserialize)]
#[serde(deny_unknown_fields, rename_all = "camelCase")]
pub struct LiveMessage {
    pub thread_id: String,
    pub source_id: String,
    pub kind: String,
    pub title: String,
    pub body: String,
    pub content_type: String,
    #[serde(default)]
    pub sender_name: String,
    pub source_time: i64,
    pub self_sent: bool,
    pub historical: bool,
}
#[derive(serde::Deserialize)]
#[serde(deny_unknown_fields, rename_all = "camelCase")]
pub struct LiveConversation {
    pub thread_id: String,
    pub kind: String,
    pub title: String,
    #[serde(default)]
    pub source_time: i64,
    #[serde(default)]
    pub preview: String,
}
impl Database {
    pub(crate) fn file_path(&self) -> Result<std::path::PathBuf, CoreError> {
        crate::storage_paths::database_file(&self.connection)
    }
    pub(crate) fn notification_session(&mut self, account: &str, since: i64) {
        self.notification_since.insert(account.to_string(), since);
    }
    pub(crate) fn notification_pending(&self, conversation: &str) -> Result<bool, CoreError> {
        use crate::conversation_mutes::{is_muted, now_ms};
        if is_muted(&self.connection, conversation, now_ms())? {
            return Ok(false);
        }
        let account: String = self.connection.query_row(
            "SELECT account_id FROM conversations WHERE id=?1",
            [conversation],
            |r| r.get(0),
        )?;
        let since = self
            .notification_since
            .get(&account)
            .copied()
            .unwrap_or(i64::MIN);
        Ok(self.connection.query_row("SELECT EXISTS(SELECT 1 FROM messages WHERE conversation_id=?1 AND self_sent=0 AND local_read=0 AND source_time>=?2)",params![conversation,since],|r|r.get(0))?)
    }
    pub fn ingest_conversations(
        &mut self,
        account: &str,
        rows: &[LiveConversation],
    ) -> Result<(), CoreError> {
        if rows.len() > 2000
            || rows.iter().any(|r| {
                r.thread_id.is_empty()
                    || r.thread_id.len() > 64
                    || r.title.len() > 1024
                    || r.source_time < 0
                    || r.source_time > 9_007_199_254_740_991
                    || r.preview.len() > 32000
                    || !["user", "group"].contains(&r.kind.as_str())
            })
        {
            return Err(CoreError::Protocol);
        }
        let tx = self.connection.transaction()?;
        for r in rows {
            tx.execute("INSERT INTO conversations(id,account_id,source_id,kind,title,updated_at,preview,fixture) VALUES(?1,?2,?3,?4,?5,?6,?7,0) ON CONFLICT(account_id,source_id,kind) DO UPDATE SET title=excluded.title,preview=CASE WHEN excluded.updated_at>updated_at THEN excluded.preview ELSE preview END,updated_at=MAX(updated_at,excluded.updated_at)",params![uuid::Uuid::new_v4().to_string(),account,r.thread_id,r.kind,r.title,r.source_time,r.preview])?;
        }
        tx.commit()?;
        Ok(())
    }
    #[cfg(test)]
    pub fn live_account(&self, source_id: &str, name: &str) -> Result<String, CoreError> {
        self.provider_account("zalo", source_id, name)
    }
    pub fn provider_account(
        &self,
        platform: &str,
        source_id: &str,
        name: &str,
    ) -> Result<String, CoreError> {
        if !["zalo", "messenger"].contains(&platform) {
            return Err(CoreError::Protocol);
        }
        let key = format!("{platform}-primary");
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
        tx.execute("INSERT INTO accounts(id,platform,source_id,display_name,fixture) VALUES(?1,?4,?2,?3,0) ON CONFLICT(platform,source_id) DO UPDATE SET display_name=excluded.display_name",params![id, source_id, name,platform])?;
        let stored: String = tx.query_row(
            "SELECT id FROM accounts WHERE platform=?2 AND source_id=?1 AND fixture=0",
            params![source_id, platform],
            |r| r.get(0),
        )?;
        tx.execute(
            "DELETE FROM session_references WHERE vault_key=?2 AND account_id<>?1",
            params![stored, key],
        )?;
        tx.execute("INSERT INTO session_references(account_id,vault_key) VALUES(?1,?2) ON CONFLICT(account_id) DO UPDATE SET vault_key=excluded.vault_key",params![stored,key])?;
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
                || m.sender_name.len() > 1024
                || m.source_time <= 0
                || m.source_time > 9_007_199_254_740_991
                || ![
                    "text",
                    "image",
                    "video",
                    "audio",
                    "file",
                    "sticker",
                    "system",
                    "call",
                    "unsupported",
                ]
                .contains(&m.content_type.as_str())
            {
                return Err(CoreError::Protocol);
            }
        }
        let tx = self.connection.transaction()?;
        let valid: bool = tx.query_row(
            "SELECT EXISTS(SELECT 1 FROM accounts WHERE id=?1 AND platform IN ('zalo','messenger') AND fixture=0)",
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
        let mut notify = std::collections::BTreeSet::new();
        for m in messages {
            let new_id = uuid::Uuid::new_v4().to_string();
            tx.execute("INSERT INTO conversations(id,account_id,source_id,kind,title,fixture) VALUES(?1,?2,?3,?4,?5,0) ON CONFLICT(account_id,source_id,kind) DO UPDATE SET title=excluded.title",params![new_id,account,m.thread_id,m.kind,m.title])?;
            let cid: String = tx.query_row(
                "SELECT id FROM conversations WHERE account_id=?1 AND source_id=?2 AND kind=?3",
                params![account, m.thread_id, m.kind],
                |r| r.get(0),
            )?;
            let mid = uuid::Uuid::new_v4().to_string();
            // A read receipt can precede its base message. Resolve its timestamp now,
            // so older messages arriving later inherit the same read watermark.
            let self_receipt: bool = tx.query_row("SELECT EXISTS(SELECT 1 FROM receipt_events WHERE account_id=?1 AND thread_id=?2 AND kind=?3 AND actor_id='__self__' AND source_id=?4)",params![account,m.thread_id,m.kind,m.source_id],|r|r.get(0))?;
            if self_receipt {
                tx.execute("INSERT INTO conversation_reads VALUES(?1,?2,'~') ON CONFLICT(conversation_id) DO UPDATE SET source_time=max(source_time,excluded.source_time),message_id=CASE WHEN excluded.source_time>=source_time THEN '~' ELSE message_id END",params![cid,m.source_time])?;
                tx.execute(
                    "UPDATE messages SET local_read=1 WHERE conversation_id=?1 AND source_time<=?2",
                    params![cid, m.source_time],
                )?;
            }
            let already_read:bool=m.self_sent||m.historical||tx.query_row("SELECT EXISTS(SELECT 1 FROM conversation_reads WHERE conversation_id=?1 AND (source_time,message_id)>=(?2,?3)) OR EXISTS(SELECT 1 FROM receipt_events WHERE account_id=?4 AND thread_id=?5 AND kind=?6 AND actor_id='__self__' AND (source_id=?7 OR (source_id='' AND through_time>=?2)))",params![cid,m.source_time,mid,account,m.thread_id,m.kind,m.source_id],|r|r.get(0))?;
            let changed=tx.execute("INSERT OR IGNORE INTO messages(id,conversation_id,source_id,body,content_type,source_time,received_time,updated_time,self_sent,fixture,sender_name,local_read) VALUES(?1,?2,?3,?4,?5,?6,unixepoch()*1000,?6,?7,0,?8,?9)",params![mid,cid,m.source_id,m.body,m.content_type,m.source_time,m.self_sent,m.sender_name,already_read])?;
            if changed > 0 {
                if !already_read
                    && m.source_time
                        >= self
                            .notification_since
                            .get(account)
                            .copied()
                            .unwrap_or(i64::MIN)
                    && !crate::conversation_mutes::is_muted(
                        &tx,
                        &cid,
                        crate::conversation_mutes::now_ms(),
                    )?
                {
                    notify.insert(cid.clone());
                }
                inserted += 1;
                tx.execute("UPDATE conversations SET preview=CASE WHEN ?2>=updated_at THEN ?3 ELSE preview END, updated_at=MAX(updated_at,?2) WHERE id=?1",params![cid,m.source_time,m.body])?;
            }
            if m.self_sent {
                tx.execute("UPDATE messages SET self_sent=1,local_read=1,sender_name='Bạn' WHERE conversation_id=?1 AND source_id=?2",params![cid,m.source_id])?;
                tx.execute("UPDATE outbox SET state='accepted' WHERE conversation_id=?1 AND provider_id=?2 AND state IN ('sending','unknown')", params![cid,m.source_id])?;
            }
            if m.historical {
                tx.execute("INSERT INTO sync_cursors(account_id,scope,cursor) VALUES(?1,?2,?3) ON CONFLICT(account_id,scope) DO UPDATE SET cursor=CASE WHEN CAST(excluded.cursor AS INTEGER)<CAST(cursor AS INTEGER) THEN excluded.cursor ELSE cursor END",params![account,format!("history:{cid}"),m.source_time.to_string()])?;
            }
            tx.execute("UPDATE conversations SET unread=(SELECT count(*) FROM messages WHERE conversation_id=?1 AND self_sent=0 AND local_read=0) WHERE id=?1",[&cid])?;
        }
        tx.execute("DELETE FROM live_ingest_receipts WHERE account_id=?1 AND committed_at < (unixepoch()-604800)*1000",[account])?;
        tx.commit()?;
        if let Some(sink) = &self.notification_sink {
            for cid in notify {
                let _ = sink.try_send(cid);
            }
        }
        Ok(inserted)
    }
}
#[cfg(test)]
mod live_tests {
    use super::*;
    #[test]
    fn a_muted_conversation_keeps_unread_messages_without_toasts_and_resumes_after_expiry() {
        use crate::conversation_mutes::{MuteChoice, now_ms};

        let temp = tempfile::tempdir().unwrap();
        let path = temp.path().join("mute.db");
        let mut db = Database::open(&path).unwrap();
        let account = db.provider_account("zalo", "42", "A").unwrap();
        db.ingest_live(
            &account,
            &uuid::Uuid::new_v4().to_string(),
            &[message("history", 100, true, "user")],
        )
        .unwrap();
        let id = db
            .conversation_page(None)
            .unwrap()
            .conversations
            .remove(0)
            .id;
        assert!(
            db.set_conversation_mute(&id, MuteChoice::Minutes15, None)
                .is_err()
        );
        let mute = db
            .set_conversation_mute(&id, MuteChoice::Hour1, None)
            .unwrap();
        assert!(mute.expires_at > now_ms());
        drop(db);

        let mut db = Database::open(&path).unwrap();
        let (tx, mut rx) = tokio::sync::mpsc::channel(8);
        db.notification_sink = Some(tx);
        db.ingest_live(
            &account,
            &uuid::Uuid::new_v4().to_string(),
            &[message("muted", 200, false, "user")],
        )
        .unwrap();
        assert!(rx.try_recv().is_err());
        assert!(!db.notification_pending(&id).unwrap());
        assert_eq!(
            db.conversation_page(None).unwrap().conversations[0].unread,
            1
        );

        db.connection
            .execute(
                "UPDATE conversation_mutes SET expires_at=?2 WHERE conversation_id=?1",
                params![id, now_ms() - 1],
            )
            .unwrap();
        assert!(db.claim_conversation_mute(&account).unwrap().is_none());
        db.ingest_live(
            &account,
            &uuid::Uuid::new_v4().to_string(),
            &[message("unmuted", 300, false, "user")],
        )
        .unwrap();
        assert_eq!(rx.try_recv().unwrap(), id);
    }

    #[test]
    fn session_replay_never_toasts_old_or_already_read_messages_even_if_mislabelled_live() {
        let temp = tempfile::tempdir().unwrap();
        let mut db = Database::open(&temp.path().join("db.sqlite3")).unwrap();
        let account = db.provider_account("messenger", "42", "Fixture").unwrap();
        let (tx, mut rx) = tokio::sync::mpsc::channel(8);
        db.notification_sink = Some(tx);
        db.notification_session(&account, 1000);
        db.ingest_live(
            &account,
            &uuid::Uuid::new_v4().to_string(),
            &[
                message("old-socket-replay", 900, false, "user"),
                message("archive", 1100, true, "user"),
            ],
        )
        .unwrap();
        assert!(rx.try_recv().is_err());
        db.ingest_live(
            &account,
            &uuid::Uuid::new_v4().to_string(),
            &[message("fresh", 1200, false, "user")],
        )
        .unwrap();
        let conversation = rx.try_recv().unwrap();
        assert!(db.notification_pending(&conversation).unwrap());
        db.connection
            .execute(
                "UPDATE messages SET local_read=1 WHERE conversation_id=?1",
                [&conversation],
            )
            .unwrap();
        assert!(!db.notification_pending(&conversation).unwrap());
        db.notification_session(&account, 2000);
        db.ingest_live(
            &account,
            &uuid::Uuid::new_v4().to_string(),
            &[message("reconnect-catchup", 1500, false, "user")],
        )
        .unwrap();
        assert!(rx.try_recv().is_err());
    }
    #[test]
    fn two_platforms_keep_namespaces_and_notifications_follow_commit_only() {
        let temp = tempfile::tempdir().unwrap();
        let mut db = Database::open(&temp.path().join("providers.db")).unwrap();
        let zalo = db.provider_account("zalo", "42", "Same name").unwrap();
        let messenger = db.provider_account("messenger", "42", "Same name").unwrap();
        assert_ne!(zalo, messenger);
        let (tx, mut rx) = tokio::sync::mpsc::channel(8);
        db.notification_sink = Some(tx);
        let batch = uuid::Uuid::new_v4().to_string();
        db.ingest_live(&messenger, &batch, &[message("new", 200, false, "user")])
            .unwrap();
        let notification = rx.try_recv().unwrap();
        assert_eq!(db.messages(&notification).unwrap().len(), 1);
        db.ingest_live(&messenger, &batch, &[message("new", 200, false, "user")])
            .unwrap();
        db.ingest_live(
            &messenger,
            &uuid::Uuid::new_v4().to_string(),
            &[message("old", 100, true, "user")],
        )
        .unwrap();
        assert!(rx.try_recv().is_err());
        db.ingest_live(
            &zalo,
            &uuid::Uuid::new_v4().to_string(),
            &[message("new", 200, false, "user")],
        )
        .unwrap();
        assert_ne!(rx.try_recv().unwrap(), notification);
        assert_eq!(db.snapshot().unwrap().conversations.len(), 2);
        assert_eq!(
            db.connection
                .query_row("SELECT count(*) FROM session_references", [], |r| r
                    .get::<_, i64>(0))
                .unwrap(),
            2
        );
    }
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
            sender_name: "Synthetic peer".into(),
            historical,
        }
    }
    #[test]
    fn preview_sender_follows_the_matching_latest_message_not_import_order() {
        let temp = tempfile::tempdir().unwrap();
        let mut db = Database::open(&temp.path().join("preview-sender.db")).unwrap();
        let account = db.live_account("42", "A").unwrap();
        let mut newest = message("new", 300, false, "group");
        newest.self_sent = true;
        db.ingest_live(
            &account,
            &uuid::Uuid::new_v4().to_string(),
            &[newest, message("old", 200, true, "group")],
        )
        .unwrap();
        let page = db.conversation_page(None).unwrap();
        let conversation = &page.conversations[0];
        assert_eq!(conversation.preview, "Tin new");
        assert_eq!(conversation.preview_self_sent, Some(true));
        assert_eq!(conversation.preview_sender_name.as_deref(), Some("Bạn"));
        db.ingest_live(
            &account,
            &uuid::Uuid::new_v4().to_string(),
            &[message("peer", 400, false, "group")],
        )
        .unwrap();
        let page = db.conversation_page(None).unwrap();
        assert_eq!(page.conversations[0].preview_self_sent, Some(false));
        assert_eq!(
            page.conversations[0].preview_sender_name.as_deref(),
            Some("Synthetic peer")
        );
        let cid = page.conversations[0].id.clone();
        db.connection.execute("UPDATE conversations SET preview='Newer unloaded preview',updated_at=500 WHERE id=?1", [&cid]).unwrap();
        let page = db.conversation_page(None).unwrap();
        assert_eq!(page.conversations[0].preview_self_sent, None);
        assert_eq!(page.conversations[0].preview_sender_name, None);
    }
    #[test]
    fn paging_ties_and_local_read_survive_replay_and_restart() {
        let temp = tempfile::tempdir().unwrap();
        let path = temp.path().join("paging.db");
        let mut db = Database::open(&path).unwrap();
        let account = db.live_account("42", "A").unwrap();
        let records: Vec<_> = (0..205)
            .map(|i| message(&format!("m{i:03}"), 200, false, "user"))
            .collect();
        for chunk in records.chunks(25) {
            db.ingest_live(&account, &uuid::Uuid::new_v4().to_string(), chunk)
                .unwrap();
        }
        let id = db.snapshot().unwrap().conversations[0].id.clone();
        let latest = db.messages(&id).unwrap();
        let older = db.message_page(&id, Some(&latest[0].id)).unwrap();
        let oldest = db.message_page(&id, Some(&older[0].id)).unwrap();
        assert_eq!((latest.len(), older.len(), oldest.len()), (100, 100, 5));
        let unique: std::collections::HashSet<_> = latest
            .iter()
            .chain(&older)
            .chain(&oldest)
            .map(|m| &m.id)
            .collect();
        assert_eq!(unique.len(), 205);
        assert!(
            db.message_page("other-account", Some(&latest[0].id))
                .unwrap()
                .is_empty()
        );
        db.mark_read_local(&id).unwrap();
        db.ingest_live(&account, &uuid::Uuid::new_v4().to_string(), &records[..1])
            .unwrap();
        assert_eq!(db.snapshot().unwrap().conversations[0].unread, 0);
        drop(db);
        let db = Database::open(&path).unwrap();
        assert_eq!(db.snapshot().unwrap().conversations[0].unread, 0);
        assert_eq!(db.message_page(&id, Some(&older[0].id)).unwrap().len(), 5);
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
        assert_eq!(snapshot.schema_version, SCHEMA_VERSION);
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

#[cfg(test)]
mod inbox_paging_tests {
    use super::*;
    #[test]
    fn inbox_pages_cover_more_than_200_with_ties_and_new_activity() {
        let temp = tempfile::tempdir().unwrap();
        let mut db = Database::open(&temp.path().join("inbox.db")).unwrap();
        let account = db
            .provider_account("messenger", "synthetic-account", "Synthetic")
            .unwrap();
        let rows = (0..405)
            .map(|i| LiveConversation {
                thread_id: format!("thread-{i}"),
                kind: "user".into(),
                title: "Synthetic".into(),
                preview: "".into(),
                source_time: 100,
            })
            .collect::<Vec<_>>();
        db.ingest_conversations(&account, &rows).unwrap();
        let first = db.conversation_page(None).unwrap();
        assert_eq!(first.conversations.len(), 200);
        let cursor = first.next.clone().unwrap();
        let second = db.conversation_page(Some(&cursor)).unwrap();
        let third = db.conversation_page(second.next.as_ref()).unwrap();
        assert_eq!(third.conversations.len(), 5);
        assert!(third.next.is_none());
        let ids = first
            .conversations
            .iter()
            .chain(&second.conversations)
            .chain(&third.conversations)
            .map(|c| c.id.clone())
            .collect::<std::collections::HashSet<_>>();
        assert_eq!(ids.len(), 405);
        // A cursor stores its ordering tuple, so changes to its source row do not invalidate the next page.
        db.connection
            .execute(
                "UPDATE conversations SET updated_at=200 WHERE id=?1",
                [&cursor.id],
            )
            .unwrap();
        assert_eq!(
            db.conversation_page(Some(&cursor))
                .unwrap()
                .conversations
                .len(),
            200
        );
        assert_eq!(db.snapshot().unwrap().conversations[0].id, cursor.id);
        assert!(
            db.conversation_page(Some(&ConversationCursor {
                updated_at: -1,
                id: "bad".into()
            }))
            .is_err()
        );
    }
}

#[cfg(test)]
mod notification_preview_tests {
    use super::*;
    #[test]
    fn notification_preview_uses_peer_sender_and_bounds_unicode_content() {
        let temp = tempfile::tempdir().unwrap();
        let mut db = Database::open(&temp.path().join("preview.db")).unwrap();
        let account = db
            .provider_account("messenger", "self", "Synthetic")
            .unwrap();
        let message = LiveMessage {
            thread_id: "group".into(),
            source_id: "peer".into(),
            kind: "group".into(),
            title: "Synthetic group".into(),
            body: "ẩ".repeat(500),
            content_type: "text".into(),
            sender_name: "Peer display name".into(),
            source_time: 100,
            self_sent: false,
            historical: false,
        };
        db.ingest_live(&account, &uuid::Uuid::new_v4().to_string(), &[message])
            .unwrap();
        let cid = db.snapshot().unwrap().conversations[0].id.clone();
        let (title, body) = db.notification_preview(&cid).unwrap();
        assert_eq!(title, "Messenger · Synthetic group");
        assert!(body.starts_with("Peer display name: "));
        assert_eq!(body.chars().count(), 240);
    }
}
