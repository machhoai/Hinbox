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
    #[serde(default)]
    archive_messages: Vec<ArchiveEntry>,
    #[serde(skip)]
    identities: Option<IdentityMap>,
}
#[derive(Deserialize)]
#[serde(deny_unknown_fields, rename_all = "camelCase")]
struct IdentityMap {
    version: u8,
    own_id: String,
    own_short: String,
    users: HashMap<String, String>,
    groups: HashMap<String, String>,
    profiles: HashMap<String, String>,
    titles: HashMap<String, String>,
    missing: Vec<Value>,
    method: String,
}
impl IdentityMap {
    fn validate(&self, own: &str) -> Result<(), CoreError> {
        if self.version != 1
            || self.own_id != own
            || self.method != "znoise-reverse-verified"
            || self.users.get(&self.own_short) != Some(&self.own_id)
            || self.users.len() > 10000
            || self.groups.len() > 10000
            || self.missing.len() > 20000
        {
            return Err(CoreError::Invalid);
        }
        for map in [&self.users, &self.groups] {
            if map.iter().any(|(a, b)| {
                ![a, b].iter().all(|s| {
                    !s.is_empty()
                        && s.len() <= 20
                        && s.bytes().all(|b| b.is_ascii_digit())
                        && s.as_str() != "0"
                })
            }) || map.values().collect::<HashSet<_>>().len() != map.len()
            {
                return Err(CoreError::Invalid);
            }
        }
        if self.profiles.iter().any(|(id, name)| {
            !self.users.values().any(|v| v == id) || name.len() > 1024 || name.contains('\0')
        }) || self.titles.iter().any(|(id, name)| {
            !self.groups.values().any(|v| v == id) || name.len() > 1024 || name.contains('\0')
        }) {
            return Err(CoreError::Invalid);
        }
        Ok(())
    }
    fn title(&self, kind: &str, remote: &str) -> String {
        if kind == "group" {
            self.titles
                .get(remote)
                .filter(|v| !v.is_empty())
                .cloned()
                .unwrap_or("Nhóm Zalo".into())
        } else {
            self.profiles
                .get(remote)
                .filter(|v| !v.is_empty())
                .cloned()
                .unwrap_or("Liên hệ Zalo".into())
        }
    }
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
#[derive(Clone, Deserialize)]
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
#[derive(Deserialize)]
#[serde(deny_unknown_fields, rename_all = "camelCase")]
struct ArchiveEntry {
    message: ImportedMessage,
    reason: String,
}
fn digest(data: &[u8]) -> String {
    format!("{:x}", Sha256::digest(data))
}
fn identifier(value: &str, max: usize) -> bool {
    !value.is_empty() && value.len() <= max && !value.contains('\0')
}
impl Plan {
    fn validate(&self) -> Result<(), CoreError> {
        if ![1, 2, 3].contains(&self.version)
            || self.dataset.len() != 64
            || !self.dataset.bytes().all(|b| b.is_ascii_hexdigit())
            || !identifier(&self.account_source_id, 64)
            || self.messages.len() > 200_000
            || self.proofs.len() > 10_000
            || self.archive_messages.len() + self.messages.len() > 200_000
        {
            return Err(CoreError::Invalid);
        }
        for a in &self.archive_messages {
            if ![2, 3].contains(&self.version)
                || !identifier(&a.reason, 100)
                || a.message.source_time < 0
            {
                return Err(CoreError::Invalid);
            }
            let mut message = a.message.clone();
            message.source_time = message.source_time.max(1);
            Plan {
                version: 1,
                dataset: self.dataset.clone(),
                account_source_id: self.account_source_id.clone(),
                proofs: vec![],
                messages: vec![message],
                archive_messages: vec![],
                identities: None,
            }
            .validate()?;
        }
        let mut sources = HashSet::new();
        for m in &self.messages {
            if !identifier(&m.thread_id, 64)
                || !["user", "group"].contains(&m.kind.as_str())
                || !identifier(&m.source_id, 128)
                || m.source_id == "0"
                || m.source_time < 0
                || (self.version != 3 && m.source_time == 0)
                || m.source_time > 9_007_199_254_740_991
                || !identifier(&m.sender_source, 128)
                || !(m.sender_source.starts_with("mobile:")
                    || (self.version == 3 && m.sender_source.starts_with("zalo:")))
                || m.sender_name.len() > 1024
                || m.body.len() > 32000
                || m.body.contains('\0')
                || !["text", "image", "video", "audio", "file", "call", "unsupported"]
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
        if self.version == 3 {
            let ids = self.identities.as_ref().ok_or(CoreError::Invalid)?;
            ids.validate(&self.account_source_id)?;
            for m in &self.messages {
                let map = if m.kind == "group" {
                    &ids.groups
                } else {
                    &ids.users
                };
                let sender = m
                    .sender_source
                    .strip_prefix("zalo:")
                    .ok_or(CoreError::Invalid)?;
                if !map.values().any(|v| v == &m.thread_id)
                    || !ids.users.values().any(|v| v == sender)
                    || m.self_sent != (sender == ids.own_id)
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
        if self.version == 3 {
            for m in &self.messages {
                let key = (m.kind.clone(), m.thread_id.clone());
                if targets.contains_key(&key) {
                    continue;
                }
                let cid:Option<String>=db.query_row("SELECT id FROM conversations WHERE account_id=?1 AND source_id=?2 AND kind=?3 AND fixture=0",params![account,m.thread_id,m.kind],|r|r.get(0)).optional()?;
                let cid = cid.unwrap_or_else(|| {
                    let hash = Sha256::digest(format!("{account}\0{}\0{}", m.kind, m.thread_id));
                    let mut bytes = [0u8; 16];
                    bytes.copy_from_slice(&hash[..16]);
                    bytes[6] = (bytes[6] & 15) | 80;
                    bytes[8] = (bytes[8] & 63) | 128;
                    uuid::Uuid::from_bytes(bytes).to_string()
                });
                targets.insert(key, cid);
            }
        }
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
            let recalled:bool=db.query_row("SELECT EXISTS(SELECT 1 FROM message_patches WHERE account_id=(SELECT account_id FROM conversations WHERE id=?1) AND thread_id=?2 AND kind=?3 AND source_id=?4 AND operation='recall')",params![cid,m.thread_id,m.kind,m.source_id],|r|r.get(0))?;
            if recalled {
                excluded += 1;
                continue;
            }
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
            json!({"matchedConversations":targets.len(),"eligible":eligible,"duplicates":duplicates,"excluded":excluded,"createsConversations":self.version==3,"archiveMessages":self.archive_messages.len(),"archiveThreads":self.archive_messages.iter().map(|a|(&a.message.kind,&a.message.thread_id)).collect::<HashSet<_>>().len()}),
        )
    }
    pub(crate) fn preview_primary(&self, db: &Connection) -> Result<Value, CoreError> {
        let own:String=db.query_row("SELECT a.source_id FROM accounts a JOIN session_references s ON s.account_id=a.id WHERE a.platform='zalo' AND s.vault_key='zalo-primary'",[],|r|r.get(0))?;
        if own != self.account_source_id {
            return Err(CoreError::Invalid);
        }
        self.preview(db)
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
    let mut plan: Plan = serde_json::from_slice(&plain).map_err(|_| CoreError::Invalid)?;
    let mut hash = digest(&plain);
    if plan.version == 3 {
        let identity_path = path
            .parent()
            .ok_or(CoreError::Invalid)?
            .join("mobile-identity-map.dpapi");
        if std::fs::metadata(&identity_path)?.len() > 4 * 1024 * 1024 {
            return Err(CoreError::Invalid);
        }
        let cipher = base64::engine::general_purpose::STANDARD
            .decode(std::fs::read(identity_path)?)
            .map_err(|_| CoreError::Invalid)?;
        let identity = crate::vault::protect(&cipher, false)?;
        plan.identities = Some(serde_json::from_slice(&identity).map_err(|_| CoreError::Invalid)?);
        hash = digest(format!("{hash}{}", digest(&identity)).as_bytes());
    }
    plan.validate()?;
    Ok((plan, hash))
}

pub(crate) fn apply(
    db: &mut Database,
    vault: &mut Vault,
    plan: &Plan,
    hash: &str,
) -> Result<Value, CoreError> {
    apply_controlled(db, vault, plan, hash, |_| false)
}

fn backup_before_import(db: &Connection) -> Result<(), CoreError> {
    if let Some(path) = db.path().filter(|p| !p.is_empty()) {
        let parent = Path::new(path).parent().ok_or(CoreError::Storage)?;
        let dir = parent.join("mobile-import-backups");
        std::fs::create_dir_all(&dir)?;
        let file = dir.join(format!("{}.sqlite3", uuid::Uuid::new_v4()));
        db.execute("VACUUM INTO ?1", [file.to_str().ok_or(CoreError::Storage)?])?;
    }
    Ok(())
}
pub(crate) fn apply_controlled(
    db: &mut Database,
    vault: &mut Vault,
    plan: &Plan,
    hash: &str,
    mut cancelled: impl FnMut(usize) -> bool,
) -> Result<Value, CoreError> {
    let (account, mut targets) = plan.targets(&db.connection)?;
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
    if cancelled(0) {
        return Err(CoreError::Invalid);
    }
    backup_before_import(&db.connection)?;
    if let Some(identity) = &plan.identities {
        let tx = db
            .connection
            .transaction_with_behavior(rusqlite::TransactionBehavior::Immediate)?;
        for ((kind, remote), cid) in &mut targets {
            tx.execute("INSERT INTO conversations(id,account_id,source_id,kind,title,unread,fixture)VALUES(?1,?2,?3,?4,?5,0,0) ON CONFLICT(account_id,source_id,kind)DO NOTHING",params![cid.as_str(),account,remote,kind,identity.title(kind,remote)])?;
            let actual: String = tx.query_row(
                "SELECT id FROM conversations WHERE account_id=?1 AND source_id=?2 AND kind=?3",
                params![account, remote, kind],
                |r| r.get(0),
            )?;
            // A live message may have created this exact account/thread while
            // the backup was being written. Reuse that row rather than fail.
            *cid = actual;
            let name = if kind == "group" {
                identity.titles.get(remote)
            } else {
                identity.profiles.get(remote)
            };
            if let Some(name) = name.filter(|n| !n.is_empty()) {
                tx.execute(
                    "UPDATE conversations SET title=?2 WHERE id=?1",
                    params![cid.as_str(), name],
                )?;
            }
            let map = if kind == "group" {
                &identity.groups
            } else {
                &identity.users
            };
            for (short, web) in map {
                if web == remote {
                    tx.execute("UPDATE mobile_archive_threads SET linked_conversation=?4 WHERE account_id=?1 AND kind=?2 AND source_thread=?3",params![account,kind,short,cid.as_str()])?;
                }
            }
        }
        // Re-running a completed import can also repair a generic placeholder
        // emitted by an older connector replay, without resetting checkpoints.
        for m in plan.messages.iter().filter(|m| {
            m.content_type == "unsupported"
                && m.body != "[Nội dung chưa hỗ trợ]"
                && m.body != "[Nội dung lịch sử chưa hỗ trợ]"
        }) {
            if let Some(cid) = targets.get(&(m.kind.clone(), m.thread_id.clone())) {
                tx.execute("UPDATE messages SET body=?3 WHERE conversation_id=?1 AND source_id=?2 AND source_time=?4 AND recalled=0 AND edited=0 AND content_type='unsupported' AND body IN ('[Nội dung chưa hỗ trợ]','[Nội dung lịch sử chưa hỗ trợ]')",params![cid,m.source_id,m.body,m.source_time])?;
            }
        }
        tx.commit()?;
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
        if cancelled(offset) {
            return Err(CoreError::Invalid);
        }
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
                let sender = m
                    .sender_source
                    .strip_prefix("zalo:")
                    .unwrap_or(&m.sender_source);
                let changed=tx.execute("INSERT INTO messages(id,conversation_id,source_id,body,content_type,source_time,received_time,updated_time,self_sent,sender_name,sender_source,local_read,fixture) VALUES(?1,?2,?3,?4,?5,?6,unixepoch()*1000,?6,?7,?8,?9,1,0) ON CONFLICT(conversation_id,source_id) DO NOTHING",params![mid,cid,m.source_id,m.body,m.content_type,m.source_time,m.self_sent,m.sender_name,sender])?;
                if changed == 0 {
                    if plan.version == 3 {
                        tx.execute("UPDATE messages SET body=?3,content_type=?4 WHERE conversation_id=?1 AND source_id=?2 AND source_time=?5 AND recalled=0 AND edited=0 AND content_type='unsupported'
                            AND (body IN ('[Nội dung lịch sử chưa hỗ trợ]','[Nội dung chưa hỗ trợ]')
                                 OR (?4='call' AND sender_source=?6 AND self_sent=?7))",
                            params![cid,m.source_id,m.body,m.content_type,m.source_time,sender,m.self_sent])?;
                        tx.execute("UPDATE messages SET sender_source=?3,sender_name=?4,self_sent=?5 WHERE conversation_id=?1 AND source_id=?2 AND source_time=?6 AND (sender_source LIKE 'mobile:%' OR sender_source='')",params![cid,m.source_id,sender,m.sender_name,m.self_sent,m.source_time])?;
                    }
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
            if plan.version == 3 {
                let conversations = plan.messages[offset..end]
                    .iter()
                    .filter_map(|m| targets.get(&(m.kind.clone(), m.thread_id.clone())))
                    .collect::<HashSet<_>>();
                for cid in conversations {
                    // Imported rows are read, but the latest visible preview must
                    // cover history newer than the previously cached conversation.
                    tx.execute("UPDATE conversations SET preview=(SELECT body FROM messages WHERE conversation_id=?1 ORDER BY source_time DESC,id DESC LIMIT 1),updated_at=(SELECT MAX(source_time) FROM messages WHERE conversation_id=?1) WHERE id=?1 AND updated_at<(SELECT MAX(source_time) FROM messages WHERE conversation_id=?1)",[cid])?;
                }
            }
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
    cancelled(offset);
    let totals:(i64,i64,i64)=db.connection.query_row("SELECT inserted,duplicates,excluded FROM mobile_import_jobs WHERE account_id=?1 AND dataset=?2",params![account,plan.dataset],|r|Ok((r.get(0)?,r.get(1)?,r.get(2)?)))?;
    let archive_added = apply_archive(db, vault, plan, hash, |n| cancelled(offset + n))?;
    Ok(
        json!({"newInserted":added,"archiveInserted":archive_added,"totalInserted":totals.0,"duplicates":totals.1,"excluded":totals.2,"processed":offset+plan.archive_messages.len(),"matchedConversations":targets.len(),"createsConversations":plan.version==3,"finished":true}),
    )
}

fn apply_archive(
    db: &mut Database,
    vault: &mut Vault,
    plan: &Plan,
    hash: &str,
    mut cancelled: impl FnMut(usize) -> bool,
) -> Result<usize, CoreError> {
    if plan.archive_messages.is_empty() {
        return Ok(0);
    }
    let (account, _) = plan.targets(&db.connection)?;
    let prior: Option<String> = db
        .connection
        .query_row(
            "SELECT plan_hash FROM mobile_archive_jobs WHERE account_id=?1 AND dataset=?2",
            params![account, plan.dataset],
            |r| r.get(0),
        )
        .optional()?;
    if prior.as_ref().is_some_and(|v| v != hash) {
        return Err(CoreError::Invalid);
    }
    db.connection.execute(
        "INSERT OR IGNORE INTO mobile_archive_jobs(account_id,dataset,plan_hash)VALUES(?1,?2,?3)",
        params![account, plan.dataset, hash],
    )?;
    let mut offset: usize = db.connection.query_row(
        "SELECT next_offset FROM mobile_archive_jobs WHERE account_id=?1 AND dataset=?2",
        params![account, plan.dataset],
        |r| r.get::<_, i64>(0).map(|n| n as usize),
    )?;
    let mut added = 0;
    while offset < plan.archive_messages.len() {
        if cancelled(offset) {
            return Err(CoreError::Invalid);
        }
        let end = (offset + 100).min(plan.archive_messages.len());
        let key = format!("mobile-batch-{}", uuid::Uuid::new_v4());
        let mut sealed = false;
        let result = (|| -> Result<usize, CoreError> {
            let tx = db.connection.transaction()?;
            let mut count = 0;
            let mut descriptors = serde_json::Map::new();
            for entry in &plan.archive_messages[offset..end] {
                let m = &entry.message;
                let thread = digest(format!("{account}\0{}\0{}", m.kind, m.thread_id).as_bytes());
                let mid = digest(
                    serde_json::to_string(&json!([
                        thread,
                        m.source_id,
                        m.source_time,
                        m.self_sent,
                        m.sender_source,
                        m.body,
                        m.content_type
                    ]))
                    .map_err(|_| CoreError::Invalid)?
                    .as_bytes(),
                );
                tx.execute("INSERT OR IGNORE INTO mobile_archive_threads(id,account_id,kind,source_thread)VALUES(?1,?2,?3,?4)",params![thread,account,m.kind,m.thread_id])?;
                let metadata = m
                    .attachments
                    .iter()
                    .map(|a| json!({"name":a.name,"kind":a.kind,"size":a.size}))
                    .collect::<Vec<_>>();
                let changed=tx.execute("INSERT OR IGNORE INTO mobile_archive_messages(id,thread_id,source_id,source_time,self_sent,sender_source,sender_name,body,content_type,reason,media_metadata,media_key)VALUES(?1,?2,?3,?4,?5,?6,?7,?8,?9,?10,?11,?12)",params![mid,thread,m.source_id,m.source_time,m.self_sent,m.sender_source,m.sender_name,m.body,m.content_type,entry.reason,json!(metadata).to_string(),if m.attachments.is_empty(){None}else{Some(key.clone())}])?;
                if changed > 0 {
                    count += 1;
                    for a in &m.attachments {
                        descriptors.insert(format!("{mid}:{}", a.source_key), a.descriptor.clone());
                    }
                }
            }
            if !descriptors.is_empty() {
                vault.checkpoint(
                    &key,
                    1,
                    json!({"type":"mobile_archive_batch","descriptors":descriptors}),
                )?;
                sealed = true;
            }
            tx.execute("UPDATE mobile_archive_jobs SET next_offset=?3,inserted=inserted+?4 WHERE account_id=?1 AND dataset=?2",params![account,plan.dataset,end as i64,count as i64])?;
            tx.commit()?;
            Ok(count)
        })();
        match result {
            Ok(n) => {
                added += n;
                offset = end;
            }
            Err(e) => {
                if sealed {
                    let _ = vault.forget(&key);
                }
                return Err(e);
            }
        }
    }
    cancelled(offset);
    Ok(added)
}

#[cfg(test)]
mod tests {
    use super::*;
    fn mapped_setup() -> (tempfile::TempDir, Database, Vault, Plan) {
        let (dir, db, vault, mut plan) = setup();
        db.connection
            .execute("UPDATE accounts SET source_id='100' WHERE id='a'", [])
            .unwrap();
        db.connection
            .execute("UPDATE conversations SET source_id='200' WHERE id='c'", [])
            .unwrap();
        plan.version = 3;
        plan.account_source_id = "100".into();
        plan.proofs.clear();
        plan.identities=Some(serde_json::from_value(json!({"version":1,"ownId":"100","ownShort":"10","users":{"10":"100","20":"300","40":"400"},"groups":{"30":"200"},"profiles":{"300":"Same name","400":"Same name"},"titles":{"200":"Verified group"},"missing":[],"method":"znoise-reverse-verified"})).unwrap());
        plan.messages = vec![
            ImportedMessage {
                thread_id: "200".into(),
                kind: "group".into(),
                source_id: "new".into(),
                source_time: 10000,
                sender_source: "zalo:300".into(),
                sender_name: "Same name".into(),
                self_sent: false,
                body: "group history".into(),
                content_type: "text".into(),
                attachments: vec![],
            },
            ImportedMessage {
                thread_id: "300".into(),
                kind: "user".into(),
                source_id: "new".into(),
                source_time: 500,
                sender_source: "zalo:300".into(),
                sender_name: "Same name".into(),
                self_sent: false,
                body: "direct history".into(),
                content_type: "text".into(),
                attachments: vec![],
            },
            ImportedMessage {
                thread_id: "400".into(),
                kind: "user".into(),
                source_id: "new".into(),
                source_time: 600,
                sender_source: "zalo:100".into(),
                sender_name: "Bạn".into(),
                self_sent: true,
                body: "other direct history".into(),
                content_type: "text".into(),
                attachments: vec![],
            },
        ];
        (dir, db, vault, plan)
    }
    #[test]
    fn mapped_import_creates_only_distinct_server_ids_and_preserves_live_conversations() {
        let (_dir, mut db, mut vault, plan) = mapped_setup();
        assert_eq!(plan.preview(&db.connection).unwrap()["eligible"], 3);
        assert_eq!(db.snapshot().unwrap().conversations.len(), 1);
        assert_eq!(
            apply(&mut db, &mut vault, &plan, "hash").unwrap()["newInserted"],
            3
        );
        assert_eq!(db.snapshot().unwrap().conversations.len(), 3);
        assert_eq!(
            db.connection
                .query_row(
                    "SELECT COUNT(*)FROM conversations WHERE title='Same name'",
                    [],
                    |r| r.get::<_, i64>(0)
                )
                .unwrap(),
            2
        );
        assert_eq!(
            db.connection
                .query_row("SELECT unread FROM conversations WHERE id='c'", [], |r| r
                    .get::<_, i64>(
                    0
                ))
                .unwrap(),
            7
        );
        let sender: String = db
            .connection
            .query_row(
                "SELECT sender_source FROM messages WHERE source_id='new' AND conversation_id='c'",
                [],
                |r| r.get(0),
            )
            .unwrap();
        assert_eq!(sender, "300");
        assert_eq!(
            apply(&mut db, &mut vault, &plan, "hash").unwrap()["newInserted"],
            0
        );
        assert_eq!(db.snapshot().unwrap().conversations.len(), 3);
    }
    #[test]
    fn mapped_import_rejects_wrong_owner_unresolved_sender_and_claimed_self() {
        let (_dir, db, _vault, mut plan) = mapped_setup();
        plan.messages[0].self_sent = true;
        assert!(plan.preview(&db.connection).is_err());
        plan.messages[0].self_sent = false;
        plan.messages[0].sender_source = "zalo:999".into();
        assert!(plan.preview(&db.connection).is_err());
        plan.messages[0].sender_source = "zalo:300".into();
        plan.identities.as_mut().unwrap().own_id = "other".into();
        assert!(plan.preview(&db.connection).is_err());
    }
    #[test]
    fn a_live_conversation_created_during_backup_is_reused_by_exact_remote_key() {
        let (dir, mut db, mut vault, plan) = mapped_setup();
        let live = Connection::open(dir.path().join("inbox.sqlite3")).unwrap();
        let cid = uuid::Uuid::new_v4().to_string();
        let mut created = false;
        apply_controlled(&mut db,&mut vault,&plan,"hash",|n|{
            if n==0&&!created{live.execute("INSERT INTO conversations(id,account_id,source_id,kind,title,unread)VALUES(?1,'a','300','user','Live name',2)",[&cid]).unwrap();created=true;}
            false
        }).unwrap();
        assert_eq!(
            db.connection
                .query_row(
                    "SELECT count(*)FROM messages WHERE conversation_id=?1",
                    [&cid],
                    |r| r.get::<_, i64>(0)
                )
                .unwrap(),
            1
        );
        assert_eq!(
            db.connection
                .query_row(
                    "SELECT unread FROM conversations WHERE id=?1",
                    [&cid],
                    |r| r.get::<_, i64>(0)
                )
                .unwrap(),
            2
        );
        assert_eq!(db.snapshot().unwrap().conversations.len(), 3);
    }
    #[test]
    fn completed_mapped_job_can_repair_a_legacy_placeholder_without_reinserting_history() {
        let (_dir, mut db, mut vault, mut plan) = mapped_setup();
        plan.messages[0].content_type = "unsupported".into();
        apply(&mut db, &mut vault, &plan, "hash").unwrap();
        db.connection.execute("UPDATE messages SET body='[Nội dung chưa hỗ trợ]' WHERE conversation_id='c'AND source_id='new'",[]).unwrap();
        assert_eq!(
            apply(&mut db, &mut vault, &plan, "hash").unwrap()["newInserted"],
            0
        );
        assert_eq!(
            db.connection
                .query_row(
                    "SELECT body FROM messages WHERE conversation_id='c'AND source_id='new'",
                    [],
                    |r| r.get::<_, String>(0)
                )
                .unwrap(),
            "group history"
        );
    }
    #[test]
    fn independent_wal_import_allows_live_writes_between_batches_without_resetting_sends() {
        let (dir, db, mut vault, mut plan) = setup();
        db.connection.execute("INSERT INTO outbox(id,conversation_id,client_id,body,state,created_at)VALUES('sending','c','client','fixture','sending',1)",[]).unwrap();
        let mut importer = Database::open_mobile_import(&dir.path().join("inbox.sqlite3")).unwrap();
        assert_eq!(
            db.connection
                .query_row("SELECT state FROM outbox WHERE id='sending'", [], |r| {
                    r.get::<_, String>(0)
                })
                .unwrap(),
            "sending"
        );
        plan.messages = (0..200)
            .map(|i| ImportedMessage {
                thread_id: "remote".into(),
                kind: "group".into(),
                source_id: format!("history-{i}"),
                source_time: 50,
                sender_source: "mobile:123".into(),
                sender_name: "Unknown".into(),
                self_sent: false,
                body: "historical".into(),
                content_type: "text".into(),
                attachments: vec![],
            })
            .collect();
        let result=apply_controlled(&mut importer,&mut vault,&plan,"hash",|n|{
            if n==100{db.connection.execute("INSERT INTO messages(id,conversation_id,source_id,body,content_type,source_time,received_time,updated_time)VALUES('live','c','history-175','live content','text',50,999,999)",[]).unwrap();}
            false
        }).unwrap();
        assert_eq!(result["newInserted"], 199);
        assert_eq!(result["duplicates"], 1);
        assert_eq!(
            db.connection
                .query_row("SELECT body FROM messages WHERE id='live'", [], |r| r
                    .get::<_, String>(0))
                .unwrap(),
            "live content"
        );
    }
    #[test]
    fn archive_cancel_resume_dedup_and_inbox_isolation() {
        let (_dir, mut db, mut vault, mut plan) = setup();
        plan.version = 2;
        plan.messages.clear();
        plan.archive_messages = (0..205)
            .map(|i| ArchiveEntry {
                reason: "unmapped_conversation".into(),
                message: ImportedMessage {
                    thread_id: "mobile-only".into(),
                    kind: "user".into(),
                    source_id: format!("local-{i}"),
                    source_time: i,
                    sender_source: "mobile:123".into(),
                    sender_name: "Unknown".into(),
                    self_sent: false,
                    body: "Archived".into(),
                    content_type: "text".into(),
                    attachments: vec![],
                },
            })
            .collect();
        assert!(apply_controlled(&mut db, &mut vault, &plan, "hash", |n| n >= 100).is_err());
        assert_eq!(
            db.connection
                .query_row("SELECT COUNT(*) FROM mobile_archive_messages", [], |r| r
                    .get::<_, i64>(0))
                .unwrap(),
            100
        );
        assert_eq!(
            apply(&mut db, &mut vault, &plan, "hash").unwrap()["archiveInserted"],
            105
        );
        assert_eq!(
            apply(&mut db, &mut vault, &plan, "hash").unwrap()["archiveInserted"],
            0
        );
        assert_eq!(
            db.connection
                .query_row("SELECT COUNT(*) FROM messages", [], |r| r.get::<_, i64>(0))
                .unwrap(),
            2
        );
        assert_eq!(
            db.connection
                .query_row("SELECT unread FROM conversations WHERE id='c'", [], |r| r
                    .get::<_, i64>(
                    0
                ))
                .unwrap(),
            7
        );
        assert_eq!(
            db.connection
                .query_row("SELECT COUNT(*) FROM conversations", [], |r| r
                    .get::<_, i64>(0))
                .unwrap(),
            1
        );
        plan.account_source_id = "other-account".into();
        assert!(apply(&mut db, &mut vault, &plan, "hash").is_err());
    }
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
        assert_eq!(plan.preview(&db.connection).unwrap()["eligible"], 0);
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
