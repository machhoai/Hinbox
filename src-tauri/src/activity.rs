use crate::{database::Database, error::CoreError, rich::OperationInput, vault::Vault};
use rusqlite::{OptionalExtension, params};
use serde::Deserialize;
use std::{
    collections::VecDeque,
    time::{Duration, Instant},
};

pub(crate) struct VisibleMedia {
    conversation: String,
    account: String,
    attachments: VecDeque<String>,
    updated: Instant,
}
#[derive(Deserialize)]
#[serde(deny_unknown_fields, rename_all = "camelCase")]
pub struct ReceiptUpdate {
    pub thread_id: String,
    pub kind: String,
    #[serde(default)]
    pub source_id: String,
    #[serde(default)]
    pub through_time: i64,
    #[serde(default)]
    pub read_at: Option<i64>,
    #[serde(default)]
    pub actor_id: String,
    pub state: String,
    #[serde(default)]
    pub self_read: bool,
}

#[derive(serde::Serialize)]
#[serde(rename_all = "camelCase")]
pub struct MessageReaders {
    pub names: Vec<String>,
    pub unknown_count: usize,
}

#[derive(serde::Serialize)]
#[serde(rename_all = "camelCase")]
pub struct MessengerReadMarker {
    pub(crate) reader_key: String,
    message_id: String,
    name: String,
    read_at: Option<i64>,
    sent_at: Option<i64>,
    author_message_id: Option<String>,
    #[serde(skip)]
    pub(crate) account: String,
    #[serde(skip)]
    pub(crate) avatar_source: String,
}

#[derive(Deserialize, serde::Serialize)]
#[serde(deny_unknown_fields, rename_all = "camelCase")]
pub struct ZaloUnreadMark {
    thread_id: String,
    kind: String,
    marked_at: i64,
}

impl Database {
    pub(crate) fn messenger_read_markers(
        &self,
        conversation: &str,
    ) -> Result<Vec<MessengerReadMarker>, CoreError> {
        use sha2::{Digest, Sha256};
        if conversation.len() > 128 {
            return Err(CoreError::Invalid);
        }
        let mut query = self.connection.prepare_cached(
            "WITH scope AS (
                SELECT c.id,c.account_id,c.source_id AS thread,a.source_id AS own_id
                FROM conversations c JOIN accounts a ON a.id=c.account_id
                WHERE c.id=?1 AND c.kind='group' AND c.fixture=0 AND a.platform='messenger'
             ), authors AS (
                SELECT m.id,m.source_time,m.sender_name,
                       CASE WHEN m.sender_source LIKE '%@msgr' AND instr(m.sender_source,':')>0
                            THEN substr(m.sender_source,1,instr(m.sender_source,':')-1)
                            WHEN m.sender_source LIKE '%@msgr' THEN substr(m.sender_source,1,length(m.sender_source)-5)
                            ELSE m.sender_source END AS actor,
                       s.own_id
                FROM scope s JOIN messages m ON m.conversation_id=s.id
                WHERE m.self_sent=0 AND m.fixture=0 AND m.content_type NOT IN ('system','call')
             ), last_sent AS (
                SELECT actor,id,source_time,sender_name,
                       row_number() OVER (PARTITION BY actor ORDER BY source_time DESC,id DESC) AS rank
                FROM authors
                WHERE actor NOT IN ('','0',own_id) AND actor NOT GLOB '*[^0-9]*'
             ), candidates AS (
                SELECT CASE WHEN r.actor_id LIKE '%@msgr' THEN substr(r.actor_id,1,length(r.actor_id)-5)
                            ELSE r.actor_id END AS actor,r.read_at,NULL AS sent_at,
                       CASE WHEN r.source_id='' THEN
                           (SELECT m.id FROM messages m WHERE m.conversation_id=s.id
                            AND m.source_time<=r.through_time ORDER BY m.source_time DESC,m.id DESC LIMIT 1)
                       ELSE (SELECT m.id FROM messages m WHERE m.conversation_id=s.id AND m.source_id=r.source_id)
                       END AS message_id
                FROM scope s JOIN receipt_events r ON r.account_id=s.account_id AND r.thread_id=s.thread
                    AND r.kind='group' AND r.state='read'
                WHERE r.actor_id NOT IN ('__self__',s.own_id,s.own_id||'@msgr')
                UNION ALL
                SELECT actor,NULL,source_time,id FROM last_sent WHERE rank=1
             ), positions AS (
                SELECT c.actor,c.read_at,c.sent_at,m.id,
                       row_number() OVER (PARTITION BY c.actor
                           ORDER BY m.source_time DESC,m.id DESC,c.sent_at IS NULL DESC,c.read_at DESC) AS rank
                FROM candidates c JOIN messages m ON m.id=c.message_id
             )
             SELECT p.actor,p.id,p.read_at,s.account_id,s.thread,
                    coalesce(nullif(member.nickname,''),nullif(member.name,''),
                             nullif(contact.profile_name,''),nullif(contact.display_name,''),
                             nullif(nullif(author.sender_name,''),'Thành viên'),
                             (SELECT old.sender_name FROM authors old WHERE old.actor=p.actor
                              AND old.sender_name NOT IN ('','Thành viên')
                              ORDER BY old.source_time DESC,old.id DESC LIMIT 1),
                             'Thành viên') AS name,p.sent_at,author.id
             FROM scope s CROSS JOIN positions p
             LEFT JOIN last_sent author ON author.actor=p.actor AND author.rank=1
             LEFT JOIN conversation_members member ON member.account_id=s.account_id AND member.thread_id=s.thread
                 AND member.kind='group' AND member.source_id=p.actor
             LEFT JOIN contacts contact ON contact.account_id=s.account_id AND contact.source_id=p.actor
             WHERE p.rank=1 ORDER BY name COLLATE NOCASE,p.actor",
        )?;
        Ok(query
            .query_map([conversation], |row| {
                let actor: String = row.get(0)?;
                let thread: String = row.get(4)?;
                Ok(MessengerReadMarker {
                    reader_key: format!("{:x}", Sha256::digest(format!("{conversation}\0{actor}"))),
                    message_id: row.get(1)?,
                    read_at: row.get(2)?,
                    sent_at: row.get(6)?,
                    author_message_id: row.get(7)?,
                    account: row.get(3)?,
                    avatar_source: if thread.contains('@')
                        && actor.bytes().all(|b| b.is_ascii_digit())
                    {
                        format!("{actor}@msgr")
                    } else {
                        actor
                    },
                    name: row.get(5)?,
                })
            })?
            .collect::<Result<_, _>>()?)
    }

    pub fn replace_zalo_unread_marks(
        &mut self,
        account: &str,
        marks: &[ZaloUnreadMark],
    ) -> Result<(), CoreError> {
        if marks.len() > 10_000
            || marks.iter().any(|mark| {
                mark.thread_id.is_empty()
                    || mark.thread_id.len() > 64
                    || !mark.thread_id.bytes().all(|b| b.is_ascii_digit())
                    || !["user", "group"].contains(&mark.kind.as_str())
                    || !(1..=9_007_199_254_740_991).contains(&mark.marked_at)
            })
        {
            return Err(CoreError::Protocol);
        }
        let rows = serde_json::to_string(marks).map_err(|_| CoreError::Protocol)?;
        let tx = self.connection.transaction()?;
        tx.execute(
            "INSERT INTO zalo_unread_marks(account_id,thread_id,kind,marked_at)
             SELECT ?1,value->>'threadId',value->>'kind',value->>'markedAt'
             FROM json_each(?2) WHERE true
             ON CONFLICT(account_id,thread_id,kind) DO UPDATE SET marked_at=excluded.marked_at
             WHERE marked_at<>excluded.marked_at",
            params![account, rows],
        )?;
        tx.execute(
            "DELETE FROM zalo_unread_marks
             WHERE account_id=?1 AND (thread_id,kind) NOT IN (
                 SELECT value->>'threadId',value->>'kind' FROM json_each(?2)
             )",
            params![account, rows],
        )?;
        tx.commit()?;
        Ok(())
    }

    pub fn repair_message_senders(&self, vault: &Vault) -> Result<(), CoreError> {
        let mut q=self.connection.prepare("SELECT m.id,x.vault_key FROM messages m JOIN message_contexts x ON x.message_id=m.id WHERE m.sender_source=''")?;
        let rows = q
            .query_map([], |r| Ok((r.get::<_, String>(0)?, r.get::<_, String>(1)?)))?
            .collect::<Result<Vec<_>, _>>()?;
        drop(q);
        for (mid, key) in rows {
            // Unknown identities remain separate if their private context is unavailable.
            if let Ok(Some((_, context))) = vault.restore(&key)
                && let Some(sender) = context["sender"]
                    .as_str()
                    .filter(|v| !v.is_empty() && v.len() <= 128 && !v.contains('\0'))
            {
                self.connection.execute(
                    "UPDATE messages SET sender_source=?2 WHERE id=?1",
                    params![mid, sender],
                )?;
            }
        }
        Ok(())
    }
    pub fn retention_days(&self) -> Result<i64, CoreError> {
        Ok(self.connection.query_row(
            "SELECT CAST(value AS INTEGER) FROM app_settings WHERE key='media_retention_days'",
            [],
            |r| r.get(0),
        )?)
    }
    pub fn set_retention_days(&self, days: i64) -> Result<(), CoreError> {
        if ![0, 7, 30, 90, 180, 365].contains(&days) {
            return Err(CoreError::Invalid);
        }
        self.connection.execute(
            "UPDATE app_settings SET value=?1 WHERE key='media_retention_days'",
            [days.to_string()],
        )?;
        Ok(())
    }
    pub(crate) fn peer_read_through(&self, cid: &str) -> Result<i64, CoreError> {
        Ok(self.connection.query_row(
            "SELECT coalesce(max(CASE WHEN r.source_id='' THEN r.through_time ELSE anchor.source_time-1 END),0)
             FROM conversations c JOIN accounts a ON a.id=c.account_id
             JOIN receipt_events r ON r.account_id=c.account_id AND r.thread_id=c.source_id AND r.kind=c.kind
             LEFT JOIN messages anchor ON anchor.conversation_id=c.id AND anchor.source_id=r.source_id AND anchor.self_sent=1
             WHERE c.id=?1 AND c.kind='user' AND r.state='read'
               AND r.actor_id NOT IN ('__self__',a.source_id,a.source_id||'@msgr')",
            [cid],
            |row| row.get(0),
        )?)
    }

    pub(crate) fn message_delivery(
        &self,
        mid: &str,
    ) -> Result<(String, Option<MessageReaders>), CoreError> {
        let mut query = self.connection.prepare_cached(
            "WITH scope AS (
                 SELECT c.id,c.account_id,c.source_id AS thread_id,c.kind,
                        a.platform,a.source_id AS own_id,m.source_id,m.source_time
                 FROM messages m JOIN conversations c ON c.id=m.conversation_id
                 JOIN accounts a ON a.id=c.account_id WHERE m.id=?1
             ), matched AS (
                 SELECT CASE WHEN r.actor_id LIKE '%@msgr' THEN substr(r.actor_id,1,length(r.actor_id)-5)
                             ELSE r.actor_id END AS actor,
                        max(CASE r.state WHEN 'read' THEN 2 ELSE 1 END) AS rank
                 FROM scope s JOIN receipt_events r ON r.account_id=s.account_id AND r.thread_id=s.thread_id AND r.kind=s.kind
                 WHERE r.actor_id NOT IN ('__self__',s.own_id,s.own_id||'@msgr')
                   AND r.source_id IN ('',s.source_id)
                   AND (r.source_id<>'' OR r.through_time>=s.source_time)
                 GROUP BY actor
             )
             SELECT r.rank, s.kind='group' AND s.platform='messenger',
                    CASE WHEN r.rank=2 AND s.kind='group' AND s.platform='messenger' THEN
                        coalesce(nullif(member.nickname,''),nullif(member.name,''),
                                 nullif(contact.profile_name,''),nullif(contact.display_name,''),
                                 (SELECT m.sender_name FROM messages m
                                  WHERE m.conversation_id=s.id AND m.self_sent=0
                                    AND m.sender_source IN (r.actor,r.actor||'@msgr')
                                    AND m.sender_name NOT IN ('','Thành viên')
                                  ORDER BY m.source_time DESC,m.id DESC LIMIT 1))
                    END AS name
             FROM scope s CROSS JOIN matched r
             LEFT JOIN conversation_members member ON s.kind='group' AND s.platform='messenger'
               AND member.account_id=s.account_id AND member.thread_id=s.thread_id AND member.kind=s.kind AND member.source_id=r.actor
             LEFT JOIN contacts contact ON s.kind='group' AND s.platform='messenger'
               AND contact.account_id=s.account_id AND contact.source_id=r.actor
             ORDER BY name COLLATE NOCASE,r.actor",
        )?;
        let mut rank = 0;
        let mut readers = MessageReaders {
            names: vec![],
            unknown_count: 0,
        };
        let mut rows = query.query([mid])?;
        while let Some(row) = rows.next()? {
            let actor_rank: i64 = row.get(0)?;
            rank = rank.max(actor_rank);
            if actor_rank == 2 && row.get::<_, bool>(1)? {
                if let Some(name) = row.get::<_, Option<String>>(2)? {
                    readers.names.push(name);
                } else {
                    readers.unknown_count += 1;
                }
            }
        }
        let state = match rank {
            2 => "read",
            1 => "delivered",
            _ => "sent",
        };
        Ok((
            state.into(),
            (!readers.names.is_empty() || readers.unknown_count > 0).then_some(readers),
        ))
    }
    pub fn ingest_receipts(
        &mut self,
        account: &str,
        rows: &[ReceiptUpdate],
    ) -> Result<(), CoreError> {
        if rows.len() > 100 {
            return Err(CoreError::Protocol);
        }
        for r in rows {
            if r.thread_id.is_empty()
                || r.thread_id.len() > 64
                || !["user", "group"].contains(&r.kind.as_str())
                || r.source_id.len() > 128
                || r.actor_id.len() > 128
                || r.through_time < 0
                || r.through_time > 9_007_199_254_740_991
                || r.read_at
                    .is_some_and(|stamp| !(1..=253_402_300_799_999).contains(&stamp))
                || !["delivered", "read"].contains(&r.state.as_str())
                || r.source_id.is_empty() && r.through_time == 0
                || !r.self_read && r.actor_id.is_empty()
            {
                return Err(CoreError::Protocol);
            }
        }
        let tx = self.connection.transaction()?;
        for r in rows {
            if r.self_read {
                tx.execute("INSERT INTO receipt_events(account_id,thread_id,kind,source_id,through_time,actor_id,state) VALUES(?1,?2,?3,?4,?5,'__self__','read') ON CONFLICT(account_id,thread_id,kind,source_id,actor_id,state) DO UPDATE SET through_time=max(through_time,excluded.through_time)",params![account,r.thread_id,r.kind,r.source_id,r.through_time])?;
                let cid:Option<String>=tx.query_row("SELECT id FROM conversations WHERE account_id=?1 AND source_id=?2 AND kind=?3",params![account,r.thread_id,r.kind],|r|r.get(0)).optional()?;
                if let Some(cid) = cid {
                    let stamp = if r.through_time > 0 {
                        r.through_time
                    } else {
                        tx.query_row("SELECT coalesce(max(source_time),0) FROM messages WHERE conversation_id=?1 AND source_id=?2",params![cid,r.source_id],|r|r.get(0))?
                    };
                    tx.execute("INSERT INTO conversation_reads VALUES(?1,?2,'~') ON CONFLICT(conversation_id) DO UPDATE SET source_time=max(source_time,excluded.source_time),message_id=CASE WHEN excluded.source_time>=source_time THEN '~' ELSE message_id END",params![cid,stamp])?;
                    tx.execute("UPDATE messages SET local_read=1 WHERE conversation_id=?1 AND source_time<=?2",params![cid,stamp])?;
                    tx.execute("UPDATE conversations SET unread=(SELECT count(*) FROM messages WHERE conversation_id=?1 AND self_sent=0 AND local_read=0) WHERE id=?1",[cid])?;
                }
            } else {
                tx.execute(
                    "INSERT INTO receipt_events(account_id,thread_id,kind,source_id,through_time,actor_id,state,read_at)
                     VALUES(?1,?2,?3,?4,?5,?6,?7,?8)
                     ON CONFLICT(account_id,thread_id,kind,source_id,actor_id,state) DO UPDATE SET
                       through_time=excluded.through_time,
                       read_at=CASE WHEN excluded.through_time>through_time THEN excluded.read_at
                                    ELSE coalesce(max(read_at,excluded.read_at),read_at,excluded.read_at) END
                     WHERE excluded.through_time>through_time
                        OR (excluded.through_time=through_time AND excluded.read_at IS NOT NULL
                            AND (read_at IS NULL OR excluded.read_at>read_at))",
                    params![account,r.thread_id,r.kind,r.source_id,r.through_time,r.actor_id,r.state,r.read_at],
                )?;
            }
        }
        tx.commit()?;
        Ok(())
    }
    pub fn read_through(&mut self, cid: &str, mid: &str) -> Result<Option<String>, CoreError> {
        let stamp: i64 = self.connection.query_row(
            "SELECT source_time FROM messages WHERE id=?1 AND conversation_id=?2",
            params![mid, cid],
            |r| r.get(0),
        )?;
        let tx = self.connection.transaction()?;
        tx.execute("INSERT INTO conversation_reads VALUES(?1,?2,?3) ON CONFLICT(conversation_id) DO UPDATE SET source_time=excluded.source_time,message_id=excluded.message_id WHERE (excluded.source_time,excluded.message_id)>(source_time,message_id)",params![cid,stamp,mid])?;
        tx.execute("UPDATE messages SET local_read=1 WHERE conversation_id=?1 AND (source_time,id)<=(?2,?3)",params![cid,stamp,mid])?;
        tx.execute("UPDATE conversations SET unread=(SELECT count(*) FROM messages WHERE conversation_id=?1 AND self_sent=0 AND local_read=0) WHERE id=?1",[cid])?;
        tx.execute("UPDATE conversation_read_marks SET manual_unread=0 WHERE conversation_id=?1 AND manual_unread=1", [cid])?;
        // Recheck this exact provider marker before clearing it from the worker.
        let mark: Option<i64> = tx.query_row(
            "SELECT z.marked_at FROM conversations c JOIN zalo_unread_marks z
             ON z.account_id=c.account_id AND z.thread_id=c.source_id AND z.kind=c.kind
             WHERE c.id=?1 AND c.fixture=0 AND EXISTS(SELECT 1 FROM session_references s WHERE s.account_id=c.account_id AND s.vault_key='zalo-primary')",
            [cid],
            |r| r.get(0),
        ).optional()?;
        if let Some(mark) = mark {
            let id = uuid::Uuid::new_v4().to_string();
            tx.execute(
                "INSERT INTO operations(id,client_id,conversation_id,operation,body,payload,state,created_at)
                 SELECT ?1,?1,?2,'clear_unread',?3,'{}','queued',CAST(unixepoch('subsec')*1000 AS INTEGER)
                 WHERE NOT EXISTS(SELECT 1 FROM operations WHERE conversation_id=?2 AND operation='clear_unread'
                     AND body=?3 AND state IN ('queued','sending','accepted'))",
                params![id, cid, mark.to_string()],
            )?;
        }
        let target:Option<String>=tx.query_row("SELECT id FROM messages WHERE conversation_id=?1 AND self_sent=0 AND fixture=0 AND recalled=0 AND (source_time,id)<=(?2,?3) AND EXISTS(SELECT 1 FROM message_contexts x WHERE x.message_id=messages.id) ORDER BY source_time DESC,id DESC LIMIT 1",params![cid,stamp,mid],|r|r.get(0)).optional()?;
        tx.commit()?;
        let Some(target) = target else {
            return Ok(None);
        };
        if self.operation_scope(cid).is_err() {
            return Ok(None);
        }
        let prior:bool=self.connection.query_row("SELECT EXISTS(SELECT 1 FROM operations WHERE conversation_id=?1 AND operation='read' AND target_id=?2 AND state IN ('queued','sending','accepted'))",params![cid,target],|r|r.get(0))?;
        if prior {
            return Ok(None);
        }
        self.queue_operation(&OperationInput {
            version: 1,
            conversation_id: cid.into(),
            client_id: uuid::Uuid::new_v4().to_string(),
            operation: "read".into(),
            target_id: Some(target),
            body: String::new(),
            file_id: None,
            files: vec![],
            thumbnail_id: None,
            width: 0,
            height: 0,
            seconds: 0.0,
        })
        .map(Some)
    }
    pub(crate) fn set_visible_media(
        &mut self,
        conversation: Option<String>,
        attachments: Vec<String>,
    ) -> Result<(), CoreError> {
        if attachments.len() > 64
            || attachments
                .iter()
                .any(|id| !crate::media_store::valid_id(id))
        {
            return Err(CoreError::Invalid);
        }
        self.visible_media = match conversation.filter(|_| !attachments.is_empty()) {
            Some(conversation) => {
                self.operation_scope(&conversation)
                    .ok()
                    .map(|(account, _, _, _)| VisibleMedia {
                        conversation,
                        account,
                        attachments: attachments.into(),
                        updated: Instant::now(),
                    })
            }
            None => None,
        };
        Ok(())
    }

    // Materialize one automatic download only when a slot can dispatch it.
    // Scrolling replaces candidates without leaving queued work in SQLite.
    pub(crate) fn queue_visible_download(
        &mut self,
        account: &str,
    ) -> Result<Option<String>, CoreError> {
        let Some(view) = &mut self.visible_media else {
            return Ok(None);
        };
        if view.account != account || view.updated.elapsed() > Duration::from_secs(30) {
            return Ok(None);
        }
        let conversation = view.conversation.clone();
        while let Some(id) = view.attachments.pop_front() {
            let pending: bool = self.connection.query_row(
                "SELECT EXISTS(SELECT 1 FROM attachments a JOIN messages m ON m.id=a.message_id
                 WHERE a.id=?1 AND m.conversation_id=?2 AND m.recalled=0 AND a.state='pending'
                 AND (a.kind IN ('image','video','audio','sticker') OR (a.kind='file' AND lower(a.filename) LIKE '%.bin'))
                 AND NOT EXISTS(SELECT 1 FROM operations o WHERE o.target_id=a.id AND o.operation='download' AND o.state IN ('queued','sending')))",
                params![id, conversation], |row| row.get(0),
            )?;
            if pending {
                return self
                    .queue_operation(&OperationInput {
                        version: 1,
                        conversation_id: conversation,
                        client_id: uuid::Uuid::new_v4().to_string(),
                        operation: "download".into(),
                        target_id: Some(id),
                        body: String::new(),
                        file_id: None,
                        files: vec![],
                        thumbnail_id: None,
                        width: 0,
                        height: 0,
                        seconds: 0.0,
                    })
                    .map(Some);
            }
        }
        Ok(None)
    }
    pub fn repair_zalo_own_messages(&mut self, vault: &Vault) -> Result<(), CoreError> {
        let done: bool = self.connection.query_row(
            "SELECT EXISTS(SELECT 1 FROM app_settings WHERE key='zalo_self_repaired_v5')",
            [],
            |r| r.get(0),
        )?;
        if done {
            return Ok(());
        }
        let mut q=self.connection.prepare("SELECT m.id,x.vault_key,a.source_id FROM messages m JOIN conversations c ON c.id=m.conversation_id JOIN accounts a ON a.id=c.account_id JOIN message_contexts x ON x.message_id=m.id WHERE a.platform='zalo' AND m.self_sent=0")?;
        let rows = q
            .query_map([], |r| {
                Ok((
                    r.get::<_, String>(0)?,
                    r.get::<_, String>(1)?,
                    r.get::<_, String>(2)?,
                ))
            })?
            .collect::<Result<Vec<_>, _>>()?;
        drop(q);
        for (mid, key, own) in rows {
            if let Some((_, value)) = vault.restore(&key)?
                && value["sender"].as_str() == Some(&own)
            {
                self.connection.execute("UPDATE messages SET self_sent=1,local_read=1,sender_name='Bạn',sender_source=?2 WHERE id=?1",params![mid,own])?;
            }
        }
        self.connection.execute("UPDATE conversations SET unread=(SELECT count(*) FROM messages WHERE conversation_id=conversations.id AND self_sent=0 AND local_read=0) WHERE account_id IN (SELECT id FROM accounts WHERE platform='zalo')",[])?;
        self.connection.execute(
            "INSERT INTO app_settings VALUES('zalo_self_repaired_v5','1')",
            [],
        )?;
        Ok(())
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::database::LiveMessage;
    fn event(id: &str, time: i64, own: bool) -> LiveMessage {
        LiveMessage {
            thread_id: "thread".into(),
            source_id: id.into(),
            kind: "user".into(),
            title: "Synthetic".into(),
            body: "Synthetic".into(),
            content_type: "text".into(),
            sender_name: "Peer".into(),
            source_time: time,
            self_sent: own,
            historical: false,
        }
    }
    fn ingest(db: &mut Database, account: &str, row: LiveMessage) {
        db.ingest_live(account, &uuid::Uuid::new_v4().to_string(), &[row])
            .unwrap();
    }
    fn receipt(source: &str, own: bool) -> ReceiptUpdate {
        ReceiptUpdate {
            thread_id: "thread".into(),
            kind: "user".into(),
            source_id: source.into(),
            through_time: 0,
            read_at: None,
            actor_id: "peer".into(),
            state: "read".into(),
            self_read: own,
        }
    }
    #[test]
    fn read_watermark_does_not_swallow_new_messages_and_self_echo_repairs_unread() {
        let temp = tempfile::tempdir().unwrap();
        let mut db = Database::open(&temp.path().join("inbox.db")).unwrap();
        let account = db.provider_account("zalo", "self", "Synthetic").unwrap();
        ingest(&mut db, &account, event("one", 100, false));
        let cid = db.snapshot().unwrap().conversations[0].id.clone();
        let mid = db.messages(&cid).unwrap()[0].id.clone();
        db.read_through(&cid, &mid).unwrap();
        ingest(&mut db, &account, event("two", 200, false));
        assert_eq!(db.snapshot().unwrap().conversations[0].unread, 1);
        ingest(&mut db, &account, event("two", 200, true));
        assert_eq!(db.snapshot().unwrap().conversations[0].unread, 0);
        assert!(db.messages(&cid).unwrap()[1].self_sent);
    }
    #[test]
    fn a_manual_unread_mark_survives_reopen_without_inventing_unread_messages() {
        let temp = tempfile::tempdir().unwrap();
        let path = temp.path().join("inbox.db");
        let mut db = Database::open(&path).unwrap();
        let account = db.provider_account("zalo", "self", "Synthetic").unwrap();
        ingest(&mut db, &account, event("one", 100, false));
        let cid = db.snapshot().unwrap().conversations[0].id.clone();

        db.mark_read_local(&cid).unwrap();
        db.mark_unread_local(&cid).unwrap();
        drop(db);

        let mut db = Database::open(&path).unwrap();
        let row = db
            .conversations_by_id(std::slice::from_ref(&cid))
            .unwrap()
            .remove(0);
        assert!(row.marked_unread);
        assert_eq!(row.unread, 0);
        assert!(
            db.conversations_by_id(&["missing".into()])
                .unwrap()
                .is_empty()
        );

        let mid = db.messages(&cid).unwrap()[0].id.clone();
        db.read_through(&cid, &mid).unwrap();
        assert!(!db.snapshot().unwrap().conversations[0].marked_unread);
        ingest(&mut db, &account, event("two", 200, false));
        assert_eq!(db.snapshot().unwrap().conversations[0].unread, 1);
    }
    #[test]
    fn reordered_receipts_are_scoped_and_self_reads_never_become_peer_reads() {
        let temp = tempfile::tempdir().unwrap();
        let mut db = Database::open(&temp.path().join("inbox.db")).unwrap();
        let account = db
            .provider_account("messenger", "self", "Synthetic")
            .unwrap();
        db.ingest_receipts(&account, &[receipt("new", true)])
            .unwrap();
        ingest(&mut db, &account, event("old", 100, false));
        ingest(&mut db, &account, event("new", 200, false));
        ingest(&mut db, &account, event("late-old", 150, false));
        assert_eq!(db.snapshot().unwrap().conversations[0].unread, 0);
        ingest(&mut db, &account, event("out", 300, true));
        let cid = db.snapshot().unwrap().conversations[0].id.clone();
        let state = |db: &Database| db.messages(&cid).unwrap().pop().unwrap().delivery_state;
        db.ingest_receipts(&account, &[receipt("out", true)])
            .unwrap();
        assert_eq!(state(&db).as_deref(), Some("sent"));
        let other = db.provider_account("zalo", "other", "Synthetic").unwrap();
        db.ingest_receipts(&other, &[receipt("out", false)])
            .unwrap();
        assert_eq!(state(&db).as_deref(), Some("sent"));
        db.ingest_receipts(&account, &[receipt("out", false)])
            .unwrap();
        assert_eq!(state(&db).as_deref(), Some("read"));
    }
    #[test]
    fn direct_peer_read_marks_earlier_sends_but_an_incoming_message_alone_does_not() {
        let temp = tempfile::tempdir().unwrap();
        let mut db = Database::open(&temp.path().join("inbox.db")).unwrap();
        let account = db.provider_account("messenger", "42", "Synthetic").unwrap();
        for row in [
            event("first", 100, true),
            event("anchor", 200, true),
            event("incoming", 300, false),
            event("newer", 400, true),
        ] {
            ingest(&mut db, &account, row);
        }
        let cid = db.snapshot().unwrap().conversations[0].id.clone();
        let states = |db: &Database| {
            db.messages(&cid)
                .unwrap()
                .into_iter()
                .filter_map(|m| m.delivery_state)
                .collect::<Vec<_>>()
        };
        let mut legacy_self = receipt("newer", false);
        legacy_self.actor_id = "42@msgr".into();
        db.ingest_receipts(&account, &[legacy_self, receipt("incoming", false)])
            .unwrap();
        assert_eq!(states(&db), ["sent", "sent", "sent"]);
        db.ingest_receipts(&account, &[receipt("anchor", false)])
            .unwrap();
        assert_eq!(states(&db), ["read", "read", "sent"]);
    }
    #[test]
    fn messenger_group_resolves_readers_by_identity_and_counts_unknown_actors() {
        let temp = tempfile::tempdir().unwrap();
        let mut db = Database::open(&temp.path().join("inbox.db")).unwrap();
        let account = db.provider_account("messenger", "42", "Synthetic").unwrap();
        let mut sent = event("first", 100, true);
        sent.kind = "group".into();
        ingest(&mut db, &account, sent);
        let cid = db.snapshot().unwrap().conversations[0].id.clone();
        db.connection.execute(
            "INSERT INTO conversation_members(account_id,thread_id,kind,source_id,name,nickname)
             VALUES(?1,'thread','group','17','An','An trong nhóm')",
            [&account],
        ).unwrap();
        let receipts = ["17", "17@msgr", "23", "42@msgr"].map(|actor| {
            let mut row = receipt("", false);
            row.kind = "group".into();
            row.through_time = 100;
            row.actor_id = actor.into();
            row
        });
        db.ingest_receipts(&account, &receipts).unwrap();
        let message = db.messages(&cid).unwrap().pop().unwrap();
        assert_eq!(message.delivery_state.as_deref(), Some("read"));
        let readers = message.read_by.unwrap();
        assert_eq!(readers.names, ["An trong nhóm"]);
        assert_eq!(readers.unknown_count, 1);
    }
    #[test]
    fn messenger_read_marker_moves_to_the_latest_message_even_when_it_is_incoming() {
        let temp = tempfile::tempdir().unwrap();
        let mut db = Database::open(&temp.path().join("inbox.db")).unwrap();
        let account = db.provider_account("messenger", "42", "Synthetic").unwrap();
        for mut row in [event("sent", 100, true), event("incoming", 200, false)] {
            row.kind = "group".into();
            ingest(&mut db, &account, row);
        }
        let cid = db.snapshot().unwrap().conversations[0].id.clone();
        let messages = db.messages(&cid).unwrap();
        let mut seen = receipt("", false);
        seen.kind = "group".into();
        seen.actor_id = "17".into();
        seen.through_time = 100;
        seen.read_at = Some(180);
        db.ingest_receipts(&account, std::slice::from_ref(&seen))
            .unwrap();
        let marker = db.messenger_read_markers(&cid).unwrap().pop().unwrap();
        assert_eq!(marker.message_id, messages[0].id);
        assert_eq!(marker.read_at, Some(180));

        seen.through_time = 200;
        seen.read_at = Some(250);
        db.ingest_receipts(&account, std::slice::from_ref(&seen))
            .unwrap();
        seen.through_time = 100;
        seen.read_at = Some(300);
        db.ingest_receipts(&account, std::slice::from_ref(&seen))
            .unwrap();
        let markers = db.messenger_read_markers(&cid).unwrap();
        assert_eq!(markers.len(), 1);
        assert_eq!(markers[0].reader_key, marker.reader_key);
        assert_eq!(markers[0].message_id, messages[1].id);
        assert_eq!(markers[0].read_at, Some(250));
    }
    #[test]
    fn messenger_marker_uses_the_latest_authored_message_until_a_newer_read() {
        let temp = tempfile::tempdir().unwrap();
        let mut db = Database::open(&temp.path().join("inbox.db")).unwrap();
        let account = db.provider_account("messenger", "42", "Synthetic").unwrap();
        for mut row in [
            event("old", 100, false),
            event("sent-by-reader", 200, false),
            event("newer", 300, true),
            event("synthetic-device-id", 400, false),
        ] {
            row.kind = "group".into();
            ingest(&mut db, &account, row);
        }
        db.connection
            .execute(
                "UPDATE messages SET sender_source=CASE source_id
                WHEN 'old' THEN '17' WHEN 'sent-by-reader' THEN '17:3@msgr' ELSE 'mobile:17' END",
                [],
            )
            .unwrap();
        let cid = db.snapshot().unwrap().conversations[0].id.clone();
        let messages = db.messages(&cid).unwrap();
        let mut seen = receipt("old", false);
        seen.kind = "group".into();
        seen.actor_id = "17@msgr".into();
        seen.read_at = Some(150);
        db.ingest_receipts(&account, std::slice::from_ref(&seen))
            .unwrap();
        let markers = db.messenger_read_markers(&cid).unwrap();
        assert_eq!(markers.len(), 1);
        assert_eq!(markers[0].message_id, messages[1].id);
        assert_eq!(
            markers[0].author_message_id.as_deref(),
            Some(messages[1].id.as_str())
        );
        assert_eq!(markers[0].sent_at, Some(200));
        assert_eq!(markers[0].read_at, None);

        seen.source_id = "newer".into();
        seen.read_at = Some(350);
        db.ingest_receipts(&account, &[seen]).unwrap();
        let markers = db.messenger_read_markers(&cid).unwrap();
        assert_eq!(markers.len(), 1);
        assert_eq!(markers[0].message_id, messages[2].id);
        assert_eq!(markers[0].read_at, Some(350));
        assert_eq!(markers[0].sent_at, None);
    }
    #[test]
    fn zalo_unread_marks_reconcile_without_changing_the_message_count() {
        let temp = tempfile::tempdir().unwrap();
        let mut db = Database::open(&temp.path().join("inbox.db")).unwrap();
        let other = db.provider_account("zalo", "other", "Synthetic").unwrap();
        let account = db.provider_account("zalo", "self", "Synthetic").unwrap();
        let mut row = event("one", 100, false);
        row.thread_id = "1234567891234567890".into();
        ingest(&mut db, &account, row);
        let cid = db.snapshot().unwrap().conversations[0].id.clone();
        let mid = db.messages(&cid).unwrap()[0].id.clone();
        let mark = ZaloUnreadMark {
            thread_id: "1234567891234567890".into(),
            kind: "user".into(),
            marked_at: 300,
        };

        db.replace_zalo_unread_marks(&account, std::slice::from_ref(&mark))
            .unwrap();
        let revision = db.ui_revision().unwrap();
        db.replace_zalo_unread_marks(&account, std::slice::from_ref(&mark))
            .unwrap();
        assert_eq!(db.ui_revision().unwrap(), revision);
        db.replace_zalo_unread_marks(&other, &[]).unwrap();
        assert!(db.snapshot().unwrap().conversations[0].marked_unread);
        assert_eq!(db.snapshot().unwrap().conversations[0].unread, 1);

        db.read_through(&cid, &mid).unwrap();
        db.read_through(&cid, &mid).unwrap();
        let commands: (i64, String) = db
            .connection
            .query_row(
                "SELECT count(*),max(body) FROM operations WHERE operation='clear_unread'",
                [],
                |r| Ok((r.get(0)?, r.get(1)?)),
            )
            .unwrap();
        assert_eq!(commands, (1, "300".into()));
        let conversation = db.snapshot().unwrap().conversations.remove(0);
        assert!(conversation.marked_unread);
        assert_eq!(conversation.unread, 0);

        db.replace_zalo_unread_marks(&account, &[]).unwrap();
        assert!(!db.snapshot().unwrap().conversations[0].marked_unread);
    }

    #[test]
    fn retention_defaults_to_forever_and_persists_valid_choices() {
        let temp = tempfile::tempdir().unwrap();
        let path = temp.path().join("inbox.db");
        let db = Database::open(&path).unwrap();
        assert_eq!(db.retention_days().unwrap(), 0);
        assert!(db.set_retention_days(1).is_err());
        db.set_retention_days(30).unwrap();
        drop(db);
        let db = Database::open(&path).unwrap();
        assert_eq!(db.retention_days().unwrap(), 30);
    }
}
