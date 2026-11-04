use crate::{database::Database, error::CoreError, rich::IncomingAttachment, vault::Vault};
use base64::Engine;
use rusqlite::{Connection, OptionalExtension, params};
use serde::Deserialize;
use serde_json::{Value, json};
use sha2::{Digest, Sha256};
use std::{
    collections::{HashMap, HashSet},
    path::Path,
};
type Targets = HashMap<(String, String), String>;

#[derive(Deserialize)]
#[serde(deny_unknown_fields, rename_all = "camelCase")]
pub(crate) struct Plan {
    version: u8,
    dataset: String,
    account_source_id: String,
    proofs: Vec<Proof>,
    messages: Vec<ImportedMessage>,
}
#[derive(Deserialize)]
#[serde(deny_unknown_fields, rename_all = "camelCase")]
struct Proof {
    thread_id: String,
    kind: String,
    anchors: Vec<Anchor>,
}
#[derive(Deserialize)]
#[serde(deny_unknown_fields, rename_all = "camelCase")]
struct Anchor {
    source_id: String,
    source_time: i64,
    body_hash: String,
}
#[derive(Deserialize)]
#[serde(deny_unknown_fields, rename_all = "camelCase")]
struct ImportedMessage {
    thread_id: String,
    kind: String,
    source_id: String,
    source_time: i64,
    sender_source: String,
    sender_name: String,
    self_sent: bool,
    body: String,
    content_type: String,
    attachments: Vec<IncomingAttachment>,
}
fn digest(data: &[u8]) -> String {
    format!("{:x}", Sha256::digest(data))
}
fn identifier(value: &str, max: usize) -> bool {
    !value.is_empty() && value.len() <= max && !value.contains('\0')
}
impl Plan {
    fn validate(&self) -> Result<(), CoreError> {
        if self.version != 1
            || self.dataset.len() != 64
            || !self.dataset.bytes().all(|b| b.is_ascii_hexdigit())
            || !identifier(&self.account_source_id, 64)
            || self.messages.len() > 200_000
            || self.proofs.len() > 10_000
        {
            return Err(CoreError::Invalid);
        }
        let mut sources = HashSet::new();
        for m in &self.messages {
            if !identifier(&m.thread_id, 64)
                || !["user", "group"].contains(&m.kind.as_str())
                || !identifier(&m.source_id, 128)
                || m.source_id == "0"
                || m.source_time <= 0
                || m.source_time > 9_007_199_254_740_991
                || !identifier(&m.sender_source, 128)
                || !m.sender_source.starts_with("mobile:")
                || m.sender_name.len() > 1024
                || m.body.len() > 32000
                || m.body.contains('\0')
                || !["text", "image", "video", "audio", "file", "unsupported"]
                    .contains(&m.content_type.as_str())
                || m.attachments.len() > 20
                || !sources.insert((&m.kind, &m.thread_id, &m.source_id))
            {
                return Err(CoreError::Invalid);
            }
            let mut attachment_keys = HashSet::new();
            for a in &m.attachments {
                if !identifier(&a.source_key, 128)
                    || !attachment_keys.insert(&a.source_key)
                    || a.name.len() > 1024
                    || a.size.is_some_and(|s| s < 0)
                    || a.mime.as_ref().is_some_and(|s| s.len() > 100)
                    || !["image", "video", "audio", "file"].contains(&a.kind.as_str())
                    || a.descriptor.to_string().len() > 16384
                    || a.descriptor["type"] != "url"
                {
                    return Err(CoreError::Invalid);
                }
                let url =
                    tauri::Url::parse(a.descriptor["url"].as_str().ok_or(CoreError::Invalid)?)
                        .map_err(|_| CoreError::Invalid)?;
                let host = url.host_str().ok_or(CoreError::Invalid)?;
                if url.scheme() != "https"
                    || !url.username().is_empty()
                    || url.password().is_some()
                    || url.port().is_some_and(|p| p != 443)
                    || ![
                        "zadn.vn",
                        "zdn.vn",
                        "dlfl.vn",
                        "zaloapp.com",
                        "zalo.me",
                        "zaloapp.com.vn",
                    ]
                    .iter()
                    .any(|d| host == *d || host.ends_with(&format!(".{d}")))
                {
                    return Err(CoreError::Invalid);
                }
            }
        }
        Ok(())
    }
    fn targets(&self, db: &Connection) -> Result<(String, Targets), CoreError> {
        self.validate()?;
        let account: String = db.query_row(
            "SELECT id FROM accounts WHERE platform='zalo' AND source_id=?1 AND fixture=0",
            [&self.account_source_id],
            |r| r.get(0),
        )?;
        let mut targets = HashMap::new();
        for p in &self.proofs {
            if !identifier(&p.thread_id, 64)
                || !["user", "group"].contains(&p.kind.as_str())
                || p.anchors.len() < 2
                || p.anchors.len() > 1000
            {
                return Err(CoreError::Invalid);
            }
            let cid:Option<String>=db.query_row("SELECT id FROM conversations WHERE account_id=?1 AND source_id=?2 AND kind=?3 AND fixture=0",params![account,p.thread_id,p.kind],|r|r.get(0)).optional()?;
            let Some(cid) = cid else {
                continue;
            };
            let mut anchors = HashSet::new();
            let mut valid = true;
            for a in &p.anchors {
                if !anchors.insert(&a.source_id)
                    || !identifier(&a.source_id, 128)
                    || a.body_hash.len() != 64
                {
                    return Err(CoreError::Invalid);
                }
                let mut query=db.prepare("SELECT m.conversation_id,m.body FROM messages m JOIN conversations c ON c.id=m.conversation_id WHERE c.account_id=?1 AND c.kind=?2 AND m.source_id=?3 AND m.source_time=?4 AND m.fixture=0")?;
                let matches = query
                    .query_map(params![account, p.kind, a.source_id, a.source_time], |r| {
                        Ok((r.get::<_, String>(0)?, r.get::<_, String>(1)?))
                    })?
                    .collect::<Result<Vec<_>, _>>()?;
                if matches.len() != 1
                    || matches[0].0 != cid
                    || digest(matches[0].1.as_bytes()) != a.body_hash
                {
                    valid = false;
                    break;
                }
            }
            if valid
                && targets
                    .insert((p.kind.clone(), p.thread_id.clone()), cid)
                    .is_some()
            {
                return Err(CoreError::Invalid);
            }
        }
        Ok((account, targets))
    }
    pub(crate) fn preview(&self, db: &Connection) -> Result<Value, CoreError> {
        let (_, targets) = self.targets(db)?;
        let mut duplicates = 0;
        let mut eligible = 0;
        let mut excluded = 0;
        for m in &self.messages {
            let Some(cid) = targets.get(&(m.kind.clone(), m.thread_id.clone())) else {
                excluded += 1;
                continue;
            };
            let present: bool = db.query_row(
                "SELECT EXISTS(SELECT 1 FROM messages WHERE conversation_id=?1 AND source_id=?2)",
                params![cid, m.source_id],
                |r| r.get(0),
            )?;
            if present {
                duplicates += 1;
            } else {
                eligible += 1;
            }
        }
        Ok(
            json!({"matchedConversations":targets.len(),"eligible":eligible,"duplicates":duplicates,"excluded":excluded,"createsConversations":false}),
        )
    }
}

pub(crate) fn load(path: &Path) -> Result<(Plan, String), CoreError> {
    let metadata = std::fs::metadata(path)?;
    if metadata.len() > 128 * 1024 * 1024 {
        return Err(CoreError::Invalid);
    }
    let stored = std::fs::read(path)?;
    let cipher = base64::engine::general_purpose::STANDARD
        .decode(&stored)
        .map_err(|_| CoreError::Invalid)?;
    let plain = crate::vault::protect(&cipher, false)?;
    let plan: Plan = serde_json::from_slice(&plain).map_err(|_| CoreError::Invalid)?;
    plan.validate()?;
    Ok((plan, digest(&plain)))
}

pub(crate) fn apply(
    db: &mut Database,
    vault: &mut Vault,
    plan: &Plan,
    hash: &str,
) -> Result<Value, CoreError> {
    let (account, targets) = plan.targets(&db.connection)?;
    let existing: Option<String> = db
        .connection
        .query_row(
            "SELECT plan_hash FROM mobile_import_jobs WHERE account_id=?1 AND dataset=?2",
            params![account, plan.dataset],
            |r| r.get(0),
        )
        .optional()?;
    if existing.as_ref().is_some_and(|h| h != hash) {
        return Err(CoreError::Invalid);
    }
    db.connection.execute("INSERT OR IGNORE INTO mobile_import_jobs(account_id,dataset,plan_hash,total,finished) VALUES(?1,?2,?3,?4,?4=0)",params![account,plan.dataset,hash,plan.messages.len() as i64])?;
    let stored_offset: i64 = db.connection.query_row(
        "SELECT next_offset FROM mobile_import_jobs WHERE account_id=?1 AND dataset=?2",
        params![account, plan.dataset],
        |r| r.get(0),
    )?;
    let mut offset = usize::try_from(stored_offset).map_err(|_| CoreError::Storage)?;
    if offset > plan.messages.len() {
        return Err(CoreError::Storage);
    }
    let mut added = 0;
    while offset < plan.messages.len() {
        let end = (offset + 100).min(plan.messages.len());
        let mut keys = Vec::new();
        let result = (|| -> Result<usize, CoreError> {
            let tx = db
                .connection
                .transaction_with_behavior(rusqlite::TransactionBehavior::Immediate)?;
            let mut inserted = 0;
            let mut duplicates = 0;
            let mut excluded = 0;
            let batch_key = format!("mobile-batch-{}", uuid::Uuid::new_v4());
            let mut descriptors = serde_json::Map::new();
            for m in &plan.messages[offset..end] {
                let Some(cid) = targets.get(&(m.kind.clone(), m.thread_id.clone())) else {
                    excluded += 1;
                    continue;
                };
                // Targets are rechecked in the write transaction: deleting/recreating
                // a conversation cannot redirect a prepared import to another inbox.
                let valid:bool=tx.query_row("SELECT EXISTS(SELECT 1 FROM conversations WHERE id=?1 AND account_id=?2 AND source_id=?3 AND kind=?4 AND fixture=0)",params![cid,account,m.thread_id,m.kind],|r|r.get(0))?;
                if !valid {
                    excluded += 1;
                    continue;
                }
                let recalled:bool=tx.query_row("SELECT EXISTS(SELECT 1 FROM message_patches WHERE account_id=?1 AND thread_id=?2 AND kind=?3 AND source_id=?4 AND operation='recall')",params![account,m.thread_id,m.kind,m.source_id],|r|r.get(0))?;
                if recalled {
                    excluded += 1;
                    continue;
                }
                let mid = uuid::Uuid::new_v4().to_string();
                let changed=tx.execute("INSERT INTO messages(id,conversation_id,source_id,body,content_type,source_time,received_time,updated_time,self_sent,sender_name,sender_source,local_read,fixture) VALUES(?1,?2,?3,?4,?5,?6,unixepoch()*1000,?6,?7,?8,?9,1,0) ON CONFLICT(conversation_id,source_id) DO NOTHING",params![mid,cid,m.source_id,m.body,m.content_type,m.source_time,m.self_sent,m.sender_name,m.sender_source])?;
                if changed == 0 {
                    duplicates += 1;
                    continue;
                }
                inserted += 1;
                for a in &m.attachments {
                    let id = uuid::Uuid::new_v4().to_string();
                    let key = format!("{batch_key}@{id}");
                    descriptors.insert(id.clone(), a.descriptor.clone());
                    tx.execute("INSERT INTO attachments(id,message_id,kind,mime,size,state,source_key,filename,private_key,updated_at) VALUES(?1,?2,?3,?4,?5,'pending',?6,?7,?8,unixepoch())",params![id,mid,a.kind,a.mime,a.size,a.source_key,crate::media_store::safe_name(&a.name),key])?;
                }
            }
            if !descriptors.is_empty() {
                keys.push(batch_key.clone());
                vault.checkpoint(
                    &batch_key,
                    1,
                    json!({"type":"mobile_attachment_batch","descriptors":descriptors}),
                )?;
            }
            tx.execute("UPDATE mobile_import_jobs SET next_offset=?3,inserted=inserted+?4,duplicates=duplicates+?5,excluded=excluded+?6,finished=(?3=total) WHERE account_id=?1 AND dataset=?2",params![account,plan.dataset,end as i64,inserted as i64,duplicates,excluded])?;
            // Historical inserts deliberately do not update conversation rows,
            // read watermarks, platform cursors, operations or notification sinks.
            tx.commit()?;
            Ok(inserted)
        })();
        match result {
            Ok(n) => {
                added += n;
                offset = end;
            }
            Err(e) => {
                for key in keys {
                    let _ = vault.forget(&key);
                }
                return Err(e);
            }
        }
    }
    let totals:(i64,i64,i64)=db.connection.query_row("SELECT inserted,duplicates,excluded FROM mobile_import_jobs WHERE account_id=?1 AND dataset=?2",params![account,plan.dataset],|r|Ok((r.get(0)?,r.get(1)?,r.get(2)?)))?;
    Ok(
        json!({"newInserted":added,"totalInserted":totals.0,"duplicates":totals.1,"excluded":totals.2,"processed":offset,"matchedConversations":targets.len(),"createsConversations":false,"finished":offset==plan.messages.len()}),
    )
}

#[cfg(test)]
mod tests {
    use super::*;
    fn setup() -> (tempfile::TempDir, Database, Vault, Plan) {
        let dir = tempfile::tempdir().unwrap();
        let db = Database::open(&dir.path().join("inbox.sqlite3")).unwrap();
        db.connection.execute("INSERT INTO accounts(id,platform,source_id,display_name) VALUES('a','zalo','owner','Test')",[]).unwrap();
        db.connection.execute("INSERT INTO conversations(id,account_id,source_id,kind,title,preview,updated_at,unread) VALUES('c','a','remote','group','Current title','Current preview',9000,7)",[]).unwrap();
        for (id, time) in [("one", 100), ("two", 200)] {
            db.connection.execute("INSERT INTO messages(id,conversation_id,source_id,body,content_type,source_time,received_time,updated_time) VALUES(?1,'c',?1,'anchor','text',?2,?2,?2)",params![id,time]).unwrap();
        }
        let plan:Plan=serde_json::from_value(json!({"version":1,"dataset":"a".repeat(64),"accountSourceId":"owner","proofs":[{"threadId":"remote","kind":"group","anchors":[{"sourceId":"one","sourceTime":100,"bodyHash":digest(b"anchor")},{"sourceId":"two","sourceTime":200,"bodyHash":digest(b"anchor")}]}],"messages":[
            {"threadId":"remote","kind":"group","sourceId":"one","sourceTime":100,"senderSource":"mobile:123","senderName":"Unknown","selfSent":false,"body":"old conflicting text","contentType":"text","attachments":[]},
            {"threadId":"remote","kind":"group","sourceId":"new","sourceTime":50,"senderSource":"mobile:123","senderName":"Unknown","selfSent":false,"body":"restored text","contentType":"text","attachments":[]},
            {"threadId":"not-matched","kind":"user","sourceId":"new","sourceTime":50,"senderSource":"mobile:123","senderName":"Unknown","selfSent":false,"body":"must stay excluded","contentType":"text","attachments":[]}
        ]})).unwrap();
        let vault = Vault::new(dir.path().join("sessions")).unwrap();
        (dir, db, vault, plan)
    }
    #[test]
    fn merges_only_existing_conversations_without_duplicates_or_inbox_side_effects() {
        let (_dir, mut db, mut vault, plan) = setup();
        let (sink, mut notifications) = tokio::sync::mpsc::channel(4);
        db.notification_sink = Some(sink);
        let preview = plan.preview(&db.connection).unwrap();
        assert_eq!(preview["eligible"], 1);
        assert_eq!(preview["duplicates"], 1);
        assert_eq!(preview["excluded"], 1);
        let first = apply(&mut db, &mut vault, &plan, "hash").unwrap();
        assert_eq!(first["newInserted"], 1);
        assert_eq!(first["excluded"], 1);
        let second = apply(&mut db, &mut vault, &plan, "hash").unwrap();
        assert_eq!(second["newInserted"], 0);
        let inbox: (String, String, i64, i64) = db
            .connection
            .query_row(
                "SELECT title,preview,updated_at,unread FROM conversations WHERE id='c'",
                [],
                |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?, r.get(3)?)),
            )
            .unwrap();
        assert_eq!(
            inbox,
            ("Current title".into(), "Current preview".into(), 9000, 7)
        );
        assert_eq!(
            db.connection
                .query_row("SELECT count(*) FROM conversations", [], |r| r
                    .get::<_, i64>(0))
                .unwrap(),
            1
        );
        assert_eq!(
            db.connection
                .query_row("SELECT body FROM messages WHERE source_id='one'", [], |r| r
                    .get::<_, String>(0))
                .unwrap(),
            "anchor"
        );
        assert_eq!(
            db.connection
                .query_row(
                    "SELECT local_read FROM messages WHERE source_id='new'",
                    [],
                    |r| r.get::<_, i64>(0)
                )
                .unwrap(),
            1
        );
        assert_eq!(
            db.connection
                .query_row(
                    "SELECT count(*) FROM message_search WHERE message_search MATCH 'restored'",
                    [],
                    |r| r.get::<_, i64>(0)
                )
                .unwrap(),
            1
        );
        assert!(notifications.try_recv().is_err());
    }
    #[test]
    fn conflicting_anchor_and_wrong_account_never_redirect_history() {
        let (_dir, mut db, mut vault, mut plan) = setup();
        db.connection.execute("INSERT INTO conversations(id,account_id,source_id,kind,title) VALUES('other','a','other','group','Same name')",[]).unwrap();
        db.connection.execute("INSERT INTO messages(id,conversation_id,source_id,body,content_type,source_time,received_time,updated_time) VALUES('collision','other','one','anchor','text',100,100,100)",[]).unwrap();
        assert_eq!(
            apply(&mut db, &mut vault, &plan, "hash").unwrap()["newInserted"],
            0
        );
        plan.account_source_id = "wrong-owner".into();
        assert!(plan.preview(&db.connection).is_err());
    }
    #[test]
    fn failed_chunk_rolls_back_messages_checkpoint_and_private_descriptors() {
        let (dir, mut db, mut vault, mut plan) = setup();
        plan.messages[1].attachments.push(serde_json::from_value(json!({"sourceKey":"0","kind":"image","name":"fixture","mime":null,"size":null,"descriptor":{"type":"url","url":"https://files.zalo.me/test"}})).unwrap());
        plan.messages[2].thread_id = "remote".into();
        plan.messages[2].kind = "group".into();
        plan.messages[2].source_id = "fault".into();
        db.connection.execute_batch("CREATE TRIGGER fail_import BEFORE UPDATE ON mobile_import_jobs BEGIN SELECT RAISE(ABORT,'synthetic fault'); END;").unwrap();
        assert!(apply(&mut db, &mut vault, &plan, "hash").is_err());
        assert_eq!(
            db.connection
                .query_row("SELECT count(*) FROM messages", [], |r| r.get::<_, i64>(0))
                .unwrap(),
            2
        );
        assert_eq!(
            db.connection
                .query_row("SELECT next_offset FROM mobile_import_jobs", [], |r| r
                    .get::<_, i64>(0))
                .unwrap(),
            0
        );
        assert_eq!(
            std::fs::read_dir(dir.path().join("sessions"))
                .unwrap()
                .count(),
            0
        );
        db.connection
            .execute_batch("DROP TRIGGER fail_import;")
            .unwrap();
        assert_eq!(
            apply(&mut db, &mut vault, &plan, "hash").unwrap()["newInserted"],
            2
        );
        let reference: String = db
            .connection
            .query_row("SELECT private_key FROM attachments LIMIT 1", [], |r| {
                r.get(0)
            })
            .unwrap();
        assert!(reference.starts_with("mobile-batch-"));
        assert_eq!(
            vault.attachment(&reference).unwrap()["url"],
            "https://files.zalo.me/test"
        );
        assert!(vault.attachment("mobile-batch-invalid@not-a-uuid").is_err());
        assert!(apply(&mut db, &mut vault, &plan, "changed-plan-hash").is_err());
    }
    #[test]
    fn respects_prior_recall_and_rejects_untrusted_media() {
        let (_dir, mut db, mut vault, mut plan) = setup();
        db.connection.execute("INSERT INTO message_patches(account_id,thread_id,kind,source_id,operation,source_time) VALUES('a','remote','group','new','recall',500)",[]).unwrap();
        assert_eq!(
            apply(&mut db, &mut vault, &plan, "hash").unwrap()["newInserted"],
            0
        );
        plan.messages[1].attachments.push(serde_json::from_value(json!({"sourceKey":"0","kind":"image","name":"fixture","mime":null,"size":null,"descriptor":{"type":"url","url":"https://127.0.0.1/private"}})).unwrap());
        assert!(plan.validate().is_err());
    }
    #[test]
    fn restart_resumes_committed_checkpoint_and_preserves_interleaved_live_message() {
        let (dir, mut db, mut vault, mut plan) = setup();
        plan.messages=(0..200).map(|i|serde_json::from_value(json!({"threadId":"remote","kind":"group","sourceId":format!("history-{i}"),"sourceTime":50,"senderSource":"mobile:123","senderName":"Unknown","selfSent":false,"body":"historical","contentType":"text","attachments":[]})).unwrap()).collect();
        db.connection.execute_batch("CREATE TRIGGER fail_second_chunk BEFORE INSERT ON messages WHEN new.source_id='history-150' BEGIN SELECT RAISE(ABORT,'synthetic interruption'); END;").unwrap();
        assert!(apply(&mut db, &mut vault, &plan, "stable-hash").is_err());
        assert_eq!(
            db.connection
                .query_row("SELECT next_offset FROM mobile_import_jobs", [], |r| r
                    .get::<_, i64>(0))
                .unwrap(),
            100
        );
        drop(db);
        drop(vault);
        let mut db = Database::open(&dir.path().join("inbox.sqlite3")).unwrap();
        let mut vault = Vault::new(dir.path().join("sessions")).unwrap();
        db.connection
            .execute_batch("DROP TRIGGER fail_second_chunk;")
            .unwrap();
        db.connection.execute("INSERT INTO messages(id,conversation_id,source_id,body,content_type,source_time,received_time,updated_time) VALUES('live','c','history-175','newer live content','text',50,9999,9999)",[]).unwrap();
        let result = apply(&mut db, &mut vault, &plan, "stable-hash").unwrap();
        assert_eq!(result["newInserted"], 99);
        assert_eq!(result["totalInserted"], 199);
        assert_eq!(result["duplicates"], 1);
        assert_eq!(
            db.connection
                .query_row("SELECT body FROM messages WHERE id='live'", [], |r| r
                    .get::<_, String>(0))
                .unwrap(),
            "newer live content"
        );
    }
}
