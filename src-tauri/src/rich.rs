use crate::{
    database::{Database, LiveMessage},
    error::CoreError,
    media_store::MAX_BYTES,
    vault::Vault,
};
use rusqlite::{OptionalExtension, params};
use serde::{Deserialize, Serialize};
use serde_json::{Value, json};

#[derive(Deserialize)]
#[serde(deny_unknown_fields, rename_all = "camelCase")]
pub struct RichMessage {
    pub message: LiveMessage,
    #[serde(default)]
    pub context: Value,
    #[serde(default)]
    pub attachments: Vec<IncomingAttachment>,
    pub reply_source: Option<String>,
}
pub(crate) struct RichMetadataPlan {
    message_id: String,
    attachment_ids: Vec<String>,
}
impl RichMetadataPlan {
    pub(crate) fn checkpoint(&self, row: &RichMessage, vault: &mut Vault) -> Result<(), CoreError> {
        vault.checkpoint_if_changed(&format!("message-{}", self.message_id), &row.context)?;
        for (attachment, id) in row.attachments.iter().zip(&self.attachment_ids) {
            vault.checkpoint_if_changed(&format!("attachment-{id}"), &attachment.descriptor)?;
        }
        Ok(())
    }
}
impl RichMessage {
    pub fn validate_batch(rows: &[Self]) -> Result<(), CoreError> {
        if rows.len() > 100 {
            return Err(CoreError::Protocol);
        }
        for row in rows {
            if row.attachments.len() > 20
                || row.context.to_string().len() > 65536
                || row.reply_source.as_ref().is_some_and(|s| !bounded(s, 128))
            {
                return Err(CoreError::Protocol);
            }
            let mut sources = std::collections::HashSet::new();
            for a in &row.attachments {
                if !sources.insert(&a.source_key)
                    || a.source_key.is_empty()
                    || !bounded(&a.source_key, 128)
                    || !bounded(&a.name, 1024)
                    || a.size.is_some_and(|n| n < 0)
                    || !["image", "video", "file", "audio", "sticker"].contains(&a.kind.as_str())
                    || a.mime.as_ref().is_some_and(|m| !bounded(m, 100))
                    || a.descriptor.to_string().len() > 65536
                {
                    return Err(CoreError::Protocol);
                }
            }
        }
        Ok(())
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn zalo_group_mentions_are_replayed_without_rewriting_the_message() {
        let temp = tempfile::tempdir().unwrap();
        let mut db = Database::open(&temp.path().join("db.sqlite3")).unwrap();
        let mut vault = Vault::new(temp.path().join("sessions")).unwrap();
        let account = db.provider_account("zalo", "99", "Fixture").unwrap();
        let mut message = event("tag");
        message.kind = "group".into();
        message.body = "😀 @Ánh🚀".into();
        message.historical = true;
        db.ingest_live(
            &account,
            &uuid::Uuid::new_v4().to_string(),
            std::slice::from_ref(&message),
        )
        .unwrap();
        for context in [
            json!({"mentions":[{"uid":"101","pos":3,"len":6}]}),
            json!({}),
        ] {
            db.ingest_rich_metadata(
                &account,
                &[RichMessage {
                    message: message.clone(),
                    context,
                    attachments: vec![],
                    reply_source: None,
                }],
                &mut vault,
            )
            .unwrap();
        }
        let id = db.snapshot().unwrap().conversations[0].id.clone();
        let rows = db.messages(&id).unwrap();
        assert_eq!(rows[0].body, message.body);
        assert_eq!(rows[0].mentions[0].uid, "101");
        assert_eq!(rows[0].mentions[0].len, 6);
    }
    #[test]
    fn verified_replay_repairs_blank_author_without_reinsertion_or_erasing_known_names() {
        let temp = tempfile::tempdir().unwrap();
        let mut db = Database::open(&temp.path().join("db.sqlite3")).unwrap();
        let mut vault = Vault::new(temp.path().join("sessions")).unwrap();
        let account = db.provider_account("messenger", "99", "Fixture").unwrap();
        let mut m = event("legacy");
        m.self_sent = false;
        m.sender_name = String::new();
        m.historical = true;
        db.ingest_live(&account, &uuid::Uuid::new_v4().to_string(), &[m.clone()])
            .unwrap();
        m.sender_name = "Verified name".into();
        db.ingest_rich_metadata(
            &account,
            &[RichMessage {
                message: m.clone(),
                context: json!({"sender":"42@msgr"}),
                attachments: vec![],
                reply_source: None,
            }],
            &mut vault,
        )
        .unwrap();
        m.sender_name = "Thành viên".into();
        db.ingest_rich_metadata(
            &account,
            &[RichMessage {
                message: m,
                context: json!({"sender":"42@msgr"}),
                attachments: vec![],
                reply_source: None,
            }],
            &mut vault,
        )
        .unwrap();
        assert_eq!(
            db.connection
                .query_row("SELECT sender_name FROM messages", [], |r| r
                    .get::<_, String>(0))
                .unwrap(),
            "Verified name"
        );
        assert_eq!(
            db.connection
                .query_row("SELECT count(*) FROM messages", [], |r| r.get::<_, i64>(0))
                .unwrap(),
            1
        );
    }
    #[test]
    fn generic_live_replay_does_not_erase_restored_caption_or_verified_sender() {
        let dir = tempfile::tempdir().unwrap();
        let mut db = Database::open(&dir.path().join("inbox.sqlite3")).unwrap();
        let mut vault = Vault::new(dir.path().join("sessions")).unwrap();
        let account = db.provider_account("zalo", "owner", "Fixture").unwrap();
        let mut m = event("restored");
        m.body = "Restored caption".into();
        m.content_type = "unsupported".into();
        db.ingest_live(
            &account,
            &uuid::Uuid::new_v4().to_string(),
            std::slice::from_ref(&m),
        )
        .unwrap();
        db.connection
            .execute("UPDATE messages SET sender_source='verified-sender'", [])
            .unwrap();
        m.body = "[Nội dung chưa hỗ trợ]".into();
        db.ingest_rich_metadata(
            &account,
            &[RichMessage {
                message: m,
                context: json!({"sender":""}),
                attachments: vec![],
                reply_source: None,
            }],
            &mut vault,
        )
        .unwrap();
        assert_eq!(
            db.connection
                .query_row("SELECT body FROM messages", [], |r| r.get::<_, String>(0))
                .unwrap(),
            "Restored caption"
        );
        assert_eq!(
            db.connection
                .query_row("SELECT sender_source FROM messages", [], |r| r
                    .get::<_, String>(0))
                .unwrap(),
            "verified-sender"
        );
    }
    fn event(id: &str) -> LiveMessage {
        LiveMessage {
            thread_id: "thread".into(),
            source_id: id.into(),
            kind: "user".into(),
            title: "Synthetic".into(),
            body: "Original".into(),
            content_type: "text".into(),
            sender_name: "Peer".into(),
            source_time: 100,
            self_sent: true,
            historical: false,
        }
    }
    #[test]
    fn link_replay_repairs_the_original_row_and_scopes_the_thumbnail() {
        let temp = tempfile::tempdir().unwrap();
        let mut db = Database::open(&temp.path().join("db.sqlite3")).unwrap();
        let mut vault = Vault::new(temp.path().join("vault")).unwrap();
        let account = db
            .provider_account("messenger", "self", "Synthetic")
            .unwrap();
        let mut m = event("link");
        m.content_type = "unsupported".into();
        m.body = "[Nội dung chưa hỗ trợ]".into();
        db.ingest_live(&account, &uuid::Uuid::new_v4().to_string(), &[m.clone()])
            .unwrap();
        let (id, conversation): (String, String) = db
            .connection
            .query_row(
                "SELECT id,conversation_id FROM messages WHERE source_id='link'",
                [],
                |r| Ok((r.get(0)?, r.get(1)?)),
            )
            .unwrap();
        m.content_type = "text".into();
        m.body = "https://example.org/story".into();
        let row = RichMessage {
            message: m,
            reply_source: None,
            context: json!({"linkPreviews":[
                {"url":"javascript:alert(1)"},
                {"url":"https://example.org/story","title":"Story","thumbnailKey":"link-preview:0"}
            ]}),
            attachments: vec![IncomingAttachment {
                source_key: "link-preview:0".into(),
                name: "Preview".into(),
                kind: "image".into(),
                mime: None,
                size: None,
                descriptor: json!({"type":"url","url":"https://example.fbcdn.net/image"}),
            }],
        };
        for _ in 0..2 {
            db.ingest_rich_metadata(&account, std::slice::from_ref(&row), &mut vault)
                .unwrap();
        }
        let updated = db.messages(&conversation).unwrap();
        assert_eq!(updated.len(), 1);
        assert_eq!(updated[0].id, id);
        assert_eq!(updated[0].body, row.message.body);
        let view = &updated[0].rich;
        assert!(view.attachments.is_empty());
        assert_eq!(view.link_previews.len(), 1);
        assert_eq!(
            view.link_previews[0].thumbnail.as_ref().unwrap().state,
            "pending"
        );
        assert_eq!(db.message_link(&id, 0).unwrap().as_str(), row.message.body);
        assert!(db.message_link(&id, 1).is_err());
        db.connection
            .execute("UPDATE messages SET recalled=1 WHERE id=?1", [&id])
            .unwrap();
        assert!(db.message_link(&id, 0).is_err());
        assert!(db.rich_view(&id).unwrap().link_previews.is_empty());
    }
    fn input(cid: &str, target: &str, operation: &str) -> OperationInput {
        OperationInput {
            files: vec![],
            version: 1,
            conversation_id: cid.into(),
            client_id: uuid::Uuid::new_v4().to_string(),
            operation: operation.into(),
            target_id: Some(target.into()),
            body: "Updated".into(),
            file_id: None,
            thumbnail_id: None,
            width: 0,
            height: 0,
            seconds: 0.0,
        }
    }
    #[test]
    fn patches_before_base_replay_recall_and_private_metadata() {
        let temp = tempfile::tempdir().unwrap();
        let mut db = Database::open(&temp.path().join("inbox.db")).unwrap();
        let mut vault = Vault::new(temp.path().join("vault")).unwrap();
        let account = db
            .provider_account("messenger", "self", "Synthetic")
            .unwrap();
        let patch = Patch {
            event_id: String::new(),
            thread_id: "thread".into(),
            kind: "user".into(),
            source_id: "source".into(),
            operation: "reaction".into(),
            actor_id: "peer".into(),
            actor_name: "Peer".into(),
            mine: false,
            body: "👍".into(),
            source_time: 200,
        };
        db.ingest_patches(&account, &[patch]).unwrap();
        let row = RichMessage {
            message: event("source"),
            context: json!({"sender":"private-sender"}),
            attachments: vec![IncomingAttachment {
                source_key: "0".into(),
                name: "photo.png".into(),
                kind: "image".into(),
                mime: None,
                size: None,
                descriptor: json!({"url":"https://private.test/secret","key":"secret"}),
            }],
            reply_source: None,
        };
        db.ingest_live(
            &account,
            &uuid::Uuid::new_v4().to_string(),
            std::slice::from_ref(&row.message),
        )
        .unwrap();
        db.ingest_rich_metadata(&account, &[row], &mut vault)
            .unwrap();
        let cid = db.snapshot().unwrap().conversations[0].id.clone();
        let messages = db.messages(&cid).unwrap();
        let mid = &messages[0].id;
        assert_eq!(messages[0].rich.reactions[0].count, 1);
        let public = serde_json::to_string(&messages).unwrap();
        assert!(!public.contains("secret"));
        assert!(!public.contains("private-sender"));
        assert_eq!(messages[0].sender_key.as_ref().unwrap().len(), 64);
        db.connection
            .execute("UPDATE messages SET sender_source='' WHERE id=?1", [mid])
            .unwrap();
        db.repair_message_senders(&vault).unwrap();
        assert_eq!(
            db.messages(&cid).unwrap()[0].sender_key,
            messages[0].sender_key
        );
        db.ingest_patches(
            &account,
            &[Patch {
                event_id: String::new(),
                thread_id: "thread".into(),
                kind: "user".into(),
                source_id: "source".into(),
                operation: "recall".into(),
                actor_id: "".into(),
                actor_name: "".into(),
                mine: false,
                body: "".into(),
                source_time: 300,
            }],
        )
        .unwrap();
        assert!(db.rich_view(mid).unwrap().recalled);
        assert_eq!(db.rich_view(mid).unwrap().attachments[0].state, "recalled");
    }
    #[test]
    fn mutation_queue_idempotency_scope_and_restart_do_not_resend() {
        let temp = tempfile::tempdir().unwrap();
        let path = temp.path().join("inbox.db");
        let mut db = Database::open(&path).unwrap();
        let mut vault = Vault::new(temp.path().join("vault")).unwrap();
        let account = db
            .provider_account("messenger", "self", "Synthetic")
            .unwrap();
        db.ingest_live(
            &account,
            &uuid::Uuid::new_v4().to_string(),
            &[event("source")],
        )
        .unwrap();
        let cid = db.snapshot().unwrap().conversations[0].id.clone();
        let mid = db.messages(&cid).unwrap()[0].id.clone();
        db.ingest_rich_metadata(
            &account,
            &[RichMessage {
                message: event("source"),
                context: json!({"sender":"self","self":true}),
                attachments: vec![],
                reply_source: None,
            }],
            &mut vault,
        )
        .unwrap();
        let command = input(&cid, &mid, "edit");
        let id = db.queue_operation(&command).unwrap();
        assert_eq!(db.queue_operation(&command).unwrap(), id);
        let mut conflict = command.clone();
        conflict.operation = "reply".into();
        assert!(db.queue_operation(&conflict).is_err());
        assert!(
            db.claim_operation(&account, &vault, OperationLane::Mutation)
                .unwrap()
                .is_some()
        );
        drop(db);
        let mut db = Database::open(&path).unwrap();
        assert_eq!(db.operations(&cid).unwrap()[0].state, "unknown");
        assert!(
            db.claim_operation(&account, &vault, OperationLane::Mutation)
                .unwrap()
                .is_none()
        );
        let id = db.queue_operation(&input(&cid, &mid, "recall")).unwrap();
        assert!(!db.cancel_operation(&id).unwrap());
        assert!(
            db.claim_operation(&account, &vault, OperationLane::Mutation)
                .unwrap()
                .is_none()
        );
        let mut foreign = input(&uuid::Uuid::new_v4().to_string(), &mid, "edit");
        assert!(db.queue_operation(&foreign).is_err());
        foreign.conversation_id = cid;
        foreign.target_id = Some(uuid::Uuid::new_v4().to_string());
        assert!(db.queue_operation(&foreign).is_err());
    }
    #[test]
    fn album_capability_and_queue_protect_staged_files() {
        let root = tempfile::tempdir().unwrap();
        let mut db = Database::open(&root.path().join("inbox.db")).unwrap();
        let account = db.provider_account("zalo", "self", "Synthetic").unwrap();
        db.ingest_live(
            &account,
            &uuid::Uuid::new_v4().to_string(),
            &[event("source")],
        )
        .unwrap();
        let cid = db.snapshot().unwrap().conversations[0].id.clone();
        let mid = db.messages(&cid).unwrap()[0].id.clone();
        let store = db.media_store.clone().unwrap();
        let png=base64::Engine::decode(&base64::engine::general_purpose::STANDARD,"iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/a9sAAAAASUVORK5CYII=").unwrap();
        let first = store.stage(&mut db, "one.png", &png, "upload").unwrap();
        let second = store.stage(&mut db, "two.png", &png, "upload").unwrap();
        let mut command = input(&cid, &mid, "album");
        command.target_id = None;
        command.files = vec![first.id.clone(), second.id.clone()];
        let id = db.queue_operation(&command).unwrap();
        store.cleanup(&mut db, true).unwrap();
        assert!(store.path(&first.id).unwrap().exists());
        db.cancel_operation(&id).unwrap();
        store.cleanup(&mut db, true).unwrap();
        assert!(!store.path(&first.id).unwrap().exists());
        let meta = db
            .provider_account("messenger", "self", "Synthetic")
            .unwrap();
        let mut encrypted = event("encrypted");
        encrypted.thread_id = "42@msgr".into();
        db.ingest_live(&meta, &uuid::Uuid::new_v4().to_string(), &[encrypted])
            .unwrap();
        let encrypted_cid: String = db
            .connection
            .query_row(
                "SELECT id FROM conversations WHERE source_id='42@msgr'",
                [],
                |r| r.get(0),
            )
            .unwrap();
        assert!(!db.capabilities(&encrypted_cid).unwrap().album);
    }
}
#[derive(Clone, Deserialize)]
#[serde(deny_unknown_fields, rename_all = "camelCase")]
pub struct IncomingAttachment {
    pub source_key: String,
    pub name: String,
    pub kind: String,
    pub mime: Option<String>,
    pub size: Option<i64>,
    pub descriptor: Value,
}
#[derive(Default, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct RichView {
    pub context_available: bool,
    pub attachments: Vec<AttachmentView>,
    #[serde(skip_serializing_if = "Vec::is_empty")]
    pub link_previews: Vec<LinkPreview>,
    #[serde(skip_serializing_if = "Vec::is_empty")]
    pub zalo_styles: Vec<crate::zalo_styles::ZaloStyle>,
    pub reactions: Vec<ReactionView>,
    pub reply_to: Option<String>,
    pub reply_text: Option<String>,
    pub edited: bool,
    pub recalled: bool,
}
#[derive(Deserialize, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct LinkPreview {
    pub url: String,
    pub title: String,
    pub description: String,
    pub thumbnail_id: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub thumbnail: Option<AttachmentView>,
}

fn link_url(value: &str) -> Option<tauri::Url> {
    if value.len() > 2048 || value.chars().any(char::is_control) {
        return None;
    }
    let url = tauri::Url::parse(value).ok()?;
    (matches!(url.scheme(), "http" | "https")
        && url.has_host()
        && url.username().is_empty()
        && url.password().is_none())
    .then_some(url)
}

fn displayed_links(stored: Option<String>, body: Option<String>) -> Vec<LinkPreview> {
    if let Some(previews) = stored.and_then(|data| serde_json::from_str(&data).ok()) {
        return previews;
    }
    body.and_then(|text| {
        let url = text.trim();
        if url.chars().any(char::is_whitespace) {
            return None;
        }
        link_url(url).map(|_| LinkPreview {
            url: url.into(),
            title: String::new(),
            description: String::new(),
            thumbnail_id: None,
            thumbnail: None,
        })
    })
    .into_iter()
    .collect()
}

fn link_previews(row: &RichMessage, plan: &RichMetadataPlan) -> Vec<LinkPreview> {
    let Some(previews) = row.context.get("linkPreviews").and_then(Value::as_array) else {
        return Vec::new();
    };
    let mut seen = std::collections::HashSet::new();
    previews
        .iter()
        .take(4)
        .filter_map(|preview| {
            let url = link_url(preview.get("url")?.as_str()?)?.to_string();
            if !seen.insert(url.clone()) {
                return None;
            }
            let text = |key: &str, limit| {
                preview
                    .get(key)
                    .and_then(Value::as_str)
                    .unwrap_or_default()
                    .trim()
                    .chars()
                    .filter(|ch| !ch.is_control())
                    .take(limit)
                    .collect()
            };
            let thumbnail_id = preview
                .get("thumbnailKey")
                .and_then(Value::as_str)
                .and_then(|key| {
                    row.attachments
                        .iter()
                        .zip(&plan.attachment_ids)
                        .find(|(a, _)| {
                            a.kind == "image"
                                && key == a.source_key
                                && key.starts_with("link-preview:")
                        })
                })
                .map(|(_, id)| id.clone());
            Some(LinkPreview {
                url,
                title: text("title", 256),
                description: text("description", 1024),
                thumbnail_id,
                thumbnail: None,
            })
        })
        .collect()
}
#[derive(Deserialize, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct AttachmentView {
    #[serde(skip_serializing_if = "Option::is_none")]
    pub preview: Option<Box<AttachmentView>>,
    pub error_code: Option<String>,
    pub id: String,
    pub name: String,
    pub kind: String,
    pub mime: Option<String>,
    pub size: Option<i64>,
    pub state: String,
    pub file_id: Option<String>,
}
#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ReactionView {
    pub emoji: String,
    pub count: i64,
    pub mine: bool,
    pub people: Vec<String>,
    pub my_count: i64,
}
#[derive(Deserialize)]
#[serde(deny_unknown_fields, rename_all = "camelCase")]
pub struct Patch {
    #[serde(default)]
    pub event_id: String,
    pub thread_id: String,
    pub kind: String,
    pub source_id: String,
    pub operation: String,
    #[serde(default)]
    pub actor_id: String,
    #[serde(default)]
    pub actor_name: String,
    #[serde(default)]
    pub mine: bool,
    #[serde(default)]
    pub body: String,
    pub source_time: i64,
}
#[derive(Clone, Deserialize)]
#[serde(deny_unknown_fields, rename_all = "camelCase")]
pub struct OperationInput {
    #[serde(default)]
    pub files: Vec<String>,
    pub version: u8,
    pub conversation_id: String,
    pub client_id: String,
    pub operation: String,
    pub target_id: Option<String>,
    #[serde(default)]
    pub body: String,
    #[serde(default)]
    pub file_id: Option<String>,
    #[serde(default)]
    pub thumbnail_id: Option<String>,
    #[serde(default)]
    pub width: u32,
    #[serde(default)]
    pub height: u32,
    #[serde(default)]
    pub seconds: f64,
}

pub(crate) enum OperationLane<'a> {
    Mutation,
    Download,
    VisibleDownload(&'a str),
}
#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct OperationView {
    pub id: String,
    pub operation: String,
    pub target_id: Option<String>,
    pub body: String,
    pub state: String,
    pub error_code: Option<String>,
    pub echoed: bool,
}
#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Capabilities {
    pub album: bool,
    pub media: bool,
    pub reply: bool,
    pub reaction: bool,
    pub edit: bool,
    pub recall: bool,
    pub sticker: bool,
    pub max_bytes: u64,
    pub cancel_upload: &'static str,
    pub cancel_download: bool,
    pub mention_mode: &'static str,
}

fn bounded(value: &str, max: usize) -> bool {
    value.len() <= max && !value.contains('\0')
}
impl Database {
    pub fn rich_view(&self, id: &str) -> Result<RichView, CoreError> {
        let mut q=self.connection.prepare("SELECT id,filename,kind,mime,size,state,cache_key,(SELECT error_code FROM operations WHERE operation='download' AND target_id=attachments.id ORDER BY created_at DESC,id DESC LIMIT 1),source_key FROM attachments WHERE message_id=?1 ORDER BY id")?;
        let mut media_previews = std::collections::HashMap::new();
        let mut thumbnails = Vec::new();
        let mut attachments = Vec::new();
        for row in q.query_map([id], |r| {
            Ok((
                AttachmentView {
                    preview: None,
                    id: r.get(0)?,
                    name: r.get(1)?,
                    kind: r.get(2)?,
                    mime: r.get(3)?,
                    size: r.get(4)?,
                    state: r.get(5)?,
                    file_id: r.get(6)?,
                    error_code: r.get(7)?,
                },
                r.get::<_, Option<String>>(8)?,
            ))
        })? {
            let (file, key) = row?;
            match key.as_deref() {
                Some(key) if key.starts_with("link-preview:") => thumbnails.push(file),
                Some(key) if key.starts_with("media-preview:") => {
                    media_previews.insert(key["media-preview:".len()..].to_owned(), Box::new(file));
                }
                _ => attachments.push((file, key)),
            }
        }
        let mut q=self.connection.prepare("SELECT reaction,count(*),max(mine) FROM reactions WHERE message_id=?1 AND reaction<>'' GROUP BY reaction ORDER BY reaction")?;
        let mut reactions = Vec::new();
        for row in q.query_map([id], |r| {
            Ok((
                r.get::<_, String>(0)?,
                r.get::<_, i64>(1)?,
                r.get::<_, bool>(2)?,
            ))
        })? {
            let (emoji, count, mine) = row?;
            let mut names=self.connection.prepare("SELECT actor_name FROM reactions WHERE message_id=?1 AND reaction=?2 ORDER BY actor_name LIMIT 100")?;
            let people = names
                .query_map(params![id, emoji], |r| r.get::<_, String>(0))?
                .collect::<Result<Vec<_>, _>>()?;
            reactions.push(ReactionView {
                emoji,
                count,
                mine,
                people,
                my_count: i64::from(mine),
            });
        }
        let zalo: bool = self.connection.query_row("SELECT a.platform='zalo' FROM messages m JOIN conversations c ON c.id=m.conversation_id JOIN accounts a ON a.id=c.account_id WHERE m.id=?1",[id],|r|r.get(0))?;
        if zalo {
            reactions = self.zalo_reactions(id)?;
        }
        let (edited, recalled, previews, link_body): (bool, bool, Option<String>, Option<String>) =
            self.connection.query_row(
                "SELECT m.edited,m.recalled,CASE WHEN m.recalled=0 AND m.edited=0 THEN p.data END,
                    CASE WHEN m.recalled=0 AND m.fixture=0 AND m.content_type='text' AND
                     (ltrim(m.body) LIKE 'https://%' OR ltrim(m.body) LIKE 'http://%') THEN m.body END
             FROM messages m LEFT JOIN message_link_previews p ON p.message_id=m.id WHERE m.id=?1",
                [id],
                |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?, r.get(3)?)),
            )?;
        let reply:Option<(Option<String>,Option<String>)>=self.connection.query_row("SELECT target.id,target.body FROM message_contexts x JOIN messages m ON m.id=x.message_id LEFT JOIN messages target ON target.conversation_id=m.conversation_id AND target.source_id=x.reply_source WHERE x.message_id=?1 AND x.reply_source IS NOT NULL",[id],|r|Ok((r.get(0)?,r.get(1)?))).optional()?;
        let (reply_to, reply_text) = reply
            .map(|(id, text)| {
                (
                    id,
                    Some(text.unwrap_or_else(|| "Tin nhắn gốc chưa được tải".into())),
                )
            })
            .unwrap_or_default();
        let mut link_previews = displayed_links(previews, link_body);
        for file in thumbnails {
            if let Some(preview) = link_previews
                .iter_mut()
                .find(|preview| preview.thumbnail_id.as_deref() == Some(&file.id))
            {
                preview.thumbnail = Some(file);
            }
        }
        let zalo_styles = if zalo && !edited && !recalled {
            let (body, data): (String, Option<String>) = self.connection.query_row(
                "SELECT m.body,coalesce(s.data,(SELECT z.data FROM outbox o JOIN outbox_zalo_styles z ON z.outbox_id=o.id WHERE o.conversation_id=m.conversation_id AND o.provider_id=m.source_id AND o.body=m.body AND m.self_sent=1 LIMIT 1),(SELECT json_extract(o.payload,'$.styles') FROM operations o WHERE o.conversation_id=m.conversation_id AND o.provider_id=m.source_id AND o.body=m.body AND o.operation='reply' AND m.self_sent=1 LIMIT 1)) FROM messages m LEFT JOIN message_zalo_styles s ON s.message_id=m.id WHERE m.id=?1",
                [id], |r| Ok((r.get(0)?,r.get(1)?)))?;
            data.and_then(|data| crate::zalo_styles::decode(&body, &data))
                .unwrap_or_default()
        } else {
            Vec::new()
        };
        Ok(RichView {
            context_available: self.connection.query_row(
                "SELECT EXISTS(SELECT 1 FROM message_contexts WHERE message_id=?1)",
                [id],
                |r| r.get(0),
            )?,
            attachments: attachments
                .into_iter()
                .map(|(mut file, key)| {
                    file.preview = key.and_then(|key| media_previews.remove(&key));
                    file
                })
                .collect(),
            link_previews,
            zalo_styles,
            reactions,
            reply_to,
            reply_text,
            edited,
            recalled,
        })
    }
    pub fn operation_scope(
        &self,
        conversation: &str,
    ) -> Result<(String, String, String, String), CoreError> {
        if !crate::media_store::valid_id(conversation) {
            return Err(CoreError::Invalid);
        }
        self.connection.query_row("SELECT a.id,a.platform,c.source_id,c.kind FROM conversations c JOIN accounts a ON a.id=c.account_id JOIN session_references s ON s.account_id=a.id AND s.vault_key=a.platform||'-primary' WHERE c.id=?1 AND c.fixture=0",[conversation],|r|Ok((r.get(0)?,r.get(1)?,r.get(2)?,r.get(3)?))).map_err(Into::into)
    }
    pub fn capabilities(&self, conversation: &str) -> Result<Capabilities, CoreError> {
        let (_, platform, thread, kind) = self.operation_scope(conversation)?;
        Ok(Capabilities {
            album: platform == "zalo" || thread.parse::<i64>().is_ok(),
            media: true,
            reply: true,
            reaction: true,
            edit: platform == "messenger",
            recall: true,
            sticker: true,
            max_bytes: MAX_BYTES,
            cancel_upload: "queued_only",
            cancel_download: true,
            mention_mode: crate::mentions::mode(&platform, &thread, &kind),
        })
    }
    #[cfg(test)]
    pub fn ingest_rich_metadata(
        &mut self,
        account: &str,
        rows: &[RichMessage],
        vault: &mut Vault,
    ) -> Result<(), CoreError> {
        let prepared = self.prepare_rich_metadata(account, rows)?;
        for (row, plan) in rows.iter().zip(&prepared) {
            plan.checkpoint(row, vault)?;
        }
        self.apply_rich_metadata(account, rows, &prepared)
    }
    pub(crate) fn prepare_rich_metadata(
        &self,
        account: &str,
        rows: &[RichMessage],
    ) -> Result<Vec<RichMetadataPlan>, CoreError> {
        RichMessage::validate_batch(rows)?;
        let mut prepared = Vec::with_capacity(rows.len());
        for row in rows {
            let m = &row.message;
            let mid:String=self.connection.query_row("SELECT m.id FROM messages m JOIN conversations c ON c.id=m.conversation_id WHERE c.account_id=?1 AND c.source_id=?2 AND c.kind=?3 AND m.source_id=?4",params![account,m.thread_id,m.kind,m.source_id],|r|r.get(0))?;
            let mut attachment_ids = Vec::with_capacity(row.attachments.len());
            for attachment in &row.attachments {
                let existing: Option<String> = self
                    .connection
                    .query_row(
                        "SELECT id FROM attachments WHERE message_id=?1 AND source_key=?2",
                        params![mid, attachment.source_key],
                        |row| row.get(0),
                    )
                    .optional()?;
                attachment_ids.push(existing.unwrap_or_else(|| uuid::Uuid::new_v4().to_string()));
            }
            prepared.push(RichMetadataPlan {
                message_id: mid,
                attachment_ids,
            });
        }
        Ok(prepared)
    }
    pub(crate) fn apply_rich_metadata(
        &mut self,
        account: &str,
        rows: &[RichMessage],
        prepared: &[RichMetadataPlan],
    ) -> Result<(), CoreError> {
        for (row, plan) in rows.iter().zip(prepared) {
            let m = &row.message;
            let mid = &plan.message_id;
            if let Some(sender) = row.context["sender"]
                .as_str()
                .filter(|s| !s.is_empty() && s.len() <= 128 && !s.contains('\0'))
            {
                self.connection.execute(
                    "UPDATE messages SET sender_source=?2 WHERE id=?1",
                    params![mid, sender],
                )?;
                let name = m.sender_name.trim();
                if !name.is_empty()
                    && !["Thành viên", "Người gửi chưa rõ", "Người gửi chưa có tên"].contains(&name)
                    && !name.starts_with("Thành viên ")
                {
                    // Repair old blank labels only from authenticated metadata.
                    self.connection.execute("UPDATE messages SET sender_name=?2 WHERE id=?1 AND self_sent=0 AND (sender_name='' OR sender_name IN ('Thành viên','Người gửi chưa rõ','Người gửi chưa có tên') OR sender_name LIKE 'Thành viên %')",params![mid,name])?;
                }
            }
            let repaired = self.connection.execute(
                "UPDATE messages SET body=?2 WHERE id=?1 AND recalled=0 AND edited=0 AND body<>?2
                 AND ((content_type='unsupported' AND body IN ('[Nội dung chưa hỗ trợ]','[Nội dung lịch sử chưa hỗ trợ]'))
                      OR (?3='call' AND content_type IN ('unsupported','call')))
                 AND ?2 NOT IN ('','[Nội dung chưa hỗ trợ]','[Nội dung lịch sử chưa hỗ trợ]')",
                params![mid, m.body, m.content_type],
            )?;
            self.connection.execute(
                "UPDATE messages SET content_type=?2 WHERE id=?1 AND content_type<>?2 AND recalled=0 AND edited=0
                 AND ?2<>'unsupported' AND NOT (?2='text' AND content_type IN ('system','call'))",
                params![mid, m.content_type],
            )?;
            if repaired != 0 {
                self.connection.execute(
                    "UPDATE conversations SET preview=?2 WHERE id=(SELECT conversation_id FROM messages WHERE id=?1)
                     AND ?1=(SELECT id FROM messages WHERE conversation_id=conversations.id ORDER BY source_time DESC,id DESC LIMIT 1)",
                    params![mid, m.body],
                )?;
            }
            if m.kind == "group"
                && m.content_type == "text"
                && let Ok(mentions) = serde_json::from_value::<Vec<crate::mentions::Mention>>(
                    row.context["mentions"].clone(),
                )
                && !mentions.is_empty()
                && crate::mentions::valid(&m.body, &mentions)
            {
                self.connection.execute("INSERT INTO message_mentions(message_id,data) SELECT messages.id,?2 FROM messages JOIN conversations c ON c.id=messages.conversation_id JOIN accounts a ON a.id=c.account_id WHERE messages.id=?1 AND a.platform IN ('zalo','messenger') AND messages.body=?3 AND messages.edited=0 AND messages.recalled=0 ON CONFLICT(message_id) DO UPDATE SET data=excluded.data WHERE message_mentions.data<>excluded.data",params![mid,row.context["mentions"].to_string(),m.body])?;
            }
            let key = format!("message-{mid}");
            self.connection.execute("INSERT INTO message_contexts(message_id,vault_key,reply_source) VALUES(?1,?2,?3) ON CONFLICT(message_id) DO UPDATE SET vault_key=excluded.vault_key,reply_source=excluded.reply_source",params![mid,key,row.reply_source])?;
            for (a, id) in row.attachments.iter().zip(&plan.attachment_ids) {
                let key = format!("attachment-{id}");
                self.connection.execute("INSERT INTO attachments(id,message_id,kind,mime,size,state,source_key,filename,private_key,updated_at) VALUES(?1,?2,?3,?4,?5,'pending',?6,?7,?8,unixepoch()) ON CONFLICT(message_id,source_key) DO UPDATE SET mime=CASE WHEN attachments.state='ready' THEN attachments.mime ELSE coalesce(excluded.mime,attachments.mime) END,size=CASE WHEN attachments.state='ready' THEN attachments.size ELSE coalesce(excluded.size,attachments.size) END,filename=CASE WHEN attachments.state='ready' THEN attachments.filename ELSE excluded.filename END,private_key=excluded.private_key,updated_at=excluded.updated_at",params![id,mid,a.kind,a.mime,a.size,a.source_key,crate::media_store::safe_name(&a.name),key])?;
            }
            if m.content_type == "text"
                && let Ok(styles) = serde_json::from_value::<Vec<crate::zalo_styles::ZaloStyle>>(
                    row.context["zaloStyles"].clone(),
                )
                && let Ok(Some(data)) = crate::zalo_styles::storage(&m.body, &styles)
            {
                self.connection.execute("INSERT INTO message_zalo_styles VALUES(?1,?2) ON CONFLICT(message_id) DO UPDATE SET data=excluded.data WHERE data<>excluded.data", params![mid,data])?;
            }
            let previews = link_previews(row, plan);
            if !previews.is_empty() {
                let data = serde_json::to_string(&previews).map_err(|_| CoreError::Protocol)?;
                self.connection.execute(
                    "INSERT INTO message_link_previews(message_id,data)
                     SELECT id,?2 FROM messages WHERE id=?1 AND edited=0 AND recalled=0
                     ON CONFLICT(message_id) DO UPDATE SET data=excluded.data WHERE message_link_previews.data<>excluded.data",
                    params![mid, data],
                )?;
            }
            self.apply_stored_patches(account, &m.thread_id, &m.kind, &m.source_id)?;
            if m.self_sent {
                self.connection.execute("UPDATE operations SET state='accepted',error_code=NULL WHERE state='unknown' AND provider_id=?1 AND conversation_id=(SELECT conversation_id FROM messages WHERE id=?2)",params![m.source_id,mid])?;
            }
        }
        Ok(())
    }
    pub fn message_link(&self, id: &str, index: usize) -> Result<tauri::Url, CoreError> {
        let (stored, body): (Option<String>, Option<String>) = self
            .connection
            .query_row(
                "SELECT CASE WHEN m.edited=0 THEN p.data END,
                    CASE WHEN m.content_type='text' THEN m.body END
                 FROM messages m LEFT JOIN message_link_previews p ON p.message_id=m.id
                 WHERE m.id=?1 AND m.recalled=0 AND m.fixture=0",
                [id],
                |row| Ok((row.get(0)?, row.get(1)?)),
            )
            .optional()?
            .ok_or(CoreError::Invalid)?;
        displayed_links(stored, body)
            .get(index)
            .and_then(|preview| link_url(&preview.url))
            .ok_or(CoreError::Invalid)
    }
    pub fn ingest_patches(&mut self, account: &str, patches: &[Patch]) -> Result<(), CoreError> {
        if patches.len() > 100 {
            return Err(CoreError::Protocol);
        }
        for p in patches {
            if p.thread_id.is_empty()
                || !bounded(&p.thread_id, 64)
                || !["user", "group"].contains(&p.kind.as_str())
                || p.source_id.is_empty()
                || !bounded(&p.source_id, 128)
                || !["edit", "recall", "reaction"].contains(&p.operation.as_str())
                || !bounded(&p.actor_id, 128)
                || !bounded(&p.actor_name, 1024)
                || !bounded(&p.body, 32000)
                || p.source_time <= 0
                || p.operation == "reaction"
                    && (p.actor_id.is_empty() || p.body.chars().count() > 32)
            {
                return Err(CoreError::Protocol);
            }
            if p.event_id.len() > 128 {
                return Err(CoreError::Protocol);
            }
            let zalo: bool = self.connection.query_row(
                "SELECT platform='zalo' FROM accounts WHERE id=?1",
                [account],
                |r| r.get(0),
            )?;
            if zalo && p.operation == "reaction" {
                let event = if p.event_id.is_empty() {
                    format!("{}:{}", p.source_time, p.body)
                } else {
                    p.event_id.clone()
                };
                self.connection.execute(
                    "INSERT OR IGNORE INTO reaction_events VALUES(?1,?2,?3,?4,?5,?6,?7,?8,?9,?10)",
                    params![
                        account,
                        p.thread_id,
                        p.kind,
                        p.source_id,
                        p.actor_id,
                        event,
                        p.body,
                        p.actor_name,
                        p.mine,
                        p.source_time
                    ],
                )?;
            }
            self.connection.execute("INSERT INTO message_patches(account_id,thread_id,kind,source_id,actor_id,actor_name,mine,operation,body,source_time) VALUES(?1,?2,?3,?4,?5,?6,?7,?8,?9,?10) ON CONFLICT(account_id,thread_id,kind,source_id,operation,actor_id) DO UPDATE SET actor_name=excluded.actor_name,mine=excluded.mine,body=excluded.body,source_time=excluded.source_time WHERE excluded.source_time>=source_time",params![account,p.thread_id,p.kind,p.source_id,p.actor_id,p.actor_name,p.mine,p.operation,p.body,p.source_time])?;
            self.apply_stored_patches(account, &p.thread_id, &p.kind, &p.source_id)?;
        }
        Ok(())
    }
    fn apply_stored_patches(
        &mut self,
        account: &str,
        thread: &str,
        kind: &str,
        source: &str,
    ) -> Result<(), CoreError> {
        let mid:Option<(String,String)>=self.connection.query_row("SELECT m.id,c.id FROM messages m JOIN conversations c ON c.id=m.conversation_id WHERE c.account_id=?1 AND c.source_id=?2 AND c.kind=?3 AND m.source_id=?4",params![account,thread,kind,source],|r|Ok((r.get(0)?,r.get(1)?))).optional()?;
        let Some((mid, cid)) = mid else { return Ok(()) };
        let tx = self.connection.transaction()?;
        tx.execute("UPDATE messages SET body=coalesce((SELECT body FROM message_patches WHERE account_id=?2 AND thread_id=?3 AND kind=?4 AND source_id=?5 AND operation='edit' ORDER BY source_time DESC LIMIT 1),body),edited=CASE WHEN EXISTS(SELECT 1 FROM message_patches WHERE account_id=?2 AND thread_id=?3 AND kind=?4 AND source_id=?5 AND operation='edit') THEN 1 ELSE edited END WHERE id=?1 AND recalled=0",params![mid,account,thread,kind,source])?;
        tx.execute("UPDATE messages SET body='Tin nhắn đã được thu hồi',recalled=1 WHERE id=?1 AND EXISTS(SELECT 1 FROM message_patches WHERE account_id=?2 AND thread_id=?3 AND kind=?4 AND source_id=?5 AND operation='recall')",params![mid,account,thread,kind,source])?;
        tx.execute("UPDATE attachments SET state='recalled' WHERE message_id=?1 AND EXISTS(SELECT 1 FROM messages WHERE id=?1 AND recalled=1)",[&mid])?;
        tx.execute("INSERT INTO reactions(message_id,actor_id,reaction,actor_name,mine,source_time) SELECT ?1,actor_id,body,actor_name,mine,source_time FROM message_patches WHERE account_id=?2 AND thread_id=?3 AND kind=?4 AND source_id=?5 AND operation='reaction' ON CONFLICT(message_id,actor_id) DO UPDATE SET reaction=excluded.reaction,actor_name=excluded.actor_name,mine=excluded.mine,source_time=excluded.source_time WHERE excluded.source_time>=source_time",params![mid,account,thread,kind,source])?;
        tx.execute("UPDATE conversations SET preview=(SELECT body FROM messages WHERE id=?2) WHERE id=?1 AND updated_at<=(SELECT source_time FROM messages WHERE id=?2)",params![cid,mid])?;
        tx.commit()?;
        Ok(())
    }
    pub fn queue_operation(&mut self, input: &OperationInput) -> Result<String, CoreError> {
        self.queue_operation_with_styles(input, &[])
    }

    pub(crate) fn queue_operation_with_styles(
        &mut self,
        input: &OperationInput,
        styles: &[crate::zalo_styles::ZaloStyle],
    ) -> Result<String, CoreError> {
        crate::domain::check_version(input.version)?;
        let (_, platform, _, _) = self.operation_scope(&input.conversation_id)?;
        if !styles.is_empty()
            && (platform != "zalo"
                || input.operation != "reply"
                || !crate::zalo_styles::valid(&input.body, styles))
        {
            return Err(CoreError::Invalid);
        }
        if !crate::media_store::valid_id(&input.client_id)
            || input.files.len() > 10
            || ![
                "media", "album", "download", "reply", "reaction", "edit", "recall", "sticker",
                "read",
            ]
            .contains(&input.operation.as_str())
            || !bounded(&input.body, 32000)
            || !input.seconds.is_finite()
            || !(0.0..=86400.0).contains(&input.seconds)
            || input.width > 38400
            || input.height > 38400
        {
            return Err(CoreError::Invalid);
        }
        if input.operation == "edit" && platform != "messenger" {
            return Err(CoreError::Invalid);
        }
        if ["reply", "edit"].contains(&input.operation.as_str()) && input.body.trim().is_empty() {
            return Err(CoreError::Invalid);
        }
        if input.operation == "reaction" && !crate::reactions::validate(&platform, &input.body) {
            return Err(CoreError::Invalid);
        }
        if input.operation == "album" {
            if !self.capabilities(&input.conversation_id)?.album
                || !(2..=10).contains(&input.files.len())
                || input
                    .files
                    .iter()
                    .collect::<std::collections::HashSet<_>>()
                    .len()
                    != input.files.len()
            {
                return Err(CoreError::Invalid);
            }
            let store = self.media_store.as_ref().ok_or(CoreError::Storage)?;
            for file in &input.files {
                if store.verify(self, file)?.kind != "image" {
                    return Err(CoreError::Invalid);
                }
            }
        } else if input.operation == "media" {
            let store = self.media_store.as_ref().ok_or(CoreError::Storage)?;
            let file = store.verify(self, input.file_id.as_deref().ok_or(CoreError::Invalid)?)?;
            if file.kind == "video"
                && (input.width == 0
                    || input.height == 0
                    || input.seconds <= 0.0
                    || input.thumbnail_id.is_none())
            {
                return Err(CoreError::Invalid);
            }
            if let Some(thumb) = &input.thumbnail_id
                && store.verify(self, thumb)?.kind != "image"
            {
                return Err(CoreError::Invalid);
            }
        } else {
            let target = input.target_id.as_deref().ok_or(CoreError::Invalid)?;
            let valid: bool = if input.operation == "download" {
                self.connection.query_row("SELECT EXISTS(SELECT 1 FROM attachments a JOIN messages m ON m.id=a.message_id WHERE a.id=?1 AND m.conversation_id=?2 AND a.state<>'recalled')",params![target,input.conversation_id],|r|r.get(0))?
            } else {
                self.connection.query_row("SELECT EXISTS(SELECT 1 FROM messages WHERE id=?1 AND conversation_id=?2 AND fixture=0 AND recalled=0 AND (?3=0 OR self_sent=1))",params![target,input.conversation_id,["edit","recall"].contains(&input.operation.as_str())],|r|r.get(0))?
            };
            if !valid {
                return Err(CoreError::Invalid);
            }
        }
        let mut payload = json!({"fileId":input.file_id,"files":input.files,"thumbnailId":input.thumbnail_id,"width":input.width,"height":input.height,"seconds":input.seconds});
        if !styles.is_empty() {
            payload["styles"] = json!(styles);
        }
        let payload = payload.to_string();
        if input.operation == "download" {
            let existing:Option<String>=self.connection.query_row("SELECT id FROM operations WHERE target_id=?1 AND conversation_id=?2 AND operation='download' AND state IN ('queued','sending')",params![input.target_id,input.conversation_id],|r|r.get(0)).optional()?;
            if let Some(id) = existing {
                return Ok(id);
            }
        }
        let existing:Option<(String,String,Option<String>,String,String,String)>=self.connection.query_row("SELECT id,conversation_id,target_id,body,payload,operation FROM operations WHERE client_id=?1",[&input.client_id],|r|Ok((r.get(0)?,r.get(1)?,r.get(2)?,r.get(3)?,r.get(4)?,r.get(5)?))).optional()?;
        if let Some((id, cid, target, body, old, operation)) = existing {
            let mut old: Value = serde_json::from_str(&old).map_err(|_| CoreError::Storage)?;
            if let Some(object) = old.as_object_mut() {
                object.remove("temporaryId");
            }
            return if cid == input.conversation_id
                && operation == input.operation
                && target == input.target_id
                && body == input.body
                && old == serde_json::from_str::<Value>(&payload).map_err(|_| CoreError::Storage)?
            {
                Ok(id)
            } else {
                Err(CoreError::Invalid)
            };
        }
        let id = uuid::Uuid::new_v4().to_string();
        self.connection.execute("INSERT INTO operations(id,client_id,conversation_id,operation,target_id,body,payload,state,created_at) VALUES(?1,?2,?3,?4,?5,?6,?7,'queued',CAST(unixepoch('subsec')*1000 AS INTEGER))",params![id,input.client_id,input.conversation_id,input.operation,input.target_id,input.body,payload])?;
        if input.operation == "download" {
            self.connection.execute(
                "UPDATE attachments SET state='pending' WHERE id=?1 AND state='failed'",
                [&input.target_id],
            )?;
        }
        Ok(id)
    }
    pub fn operations(&self, conversation: &str) -> Result<Vec<OperationView>, CoreError> {
        let mut q=self.connection.prepare("SELECT o.id,o.operation,o.target_id,o.body,o.state,o.error_code,EXISTS(SELECT 1 FROM messages m WHERE m.conversation_id=o.conversation_id AND m.source_id=o.provider_id AND m.self_sent=1) FROM operations o WHERE conversation_id=?1 AND operation<>'clear_unread' ORDER BY created_at DESC,id DESC LIMIT 100")?;
        Ok(q.query_map([conversation], |r| {
            Ok(OperationView {
                id: r.get(0)?,
                operation: r.get(1)?,
                target_id: r.get(2)?,
                body: r.get(3)?,
                state: r.get(4)?,
                error_code: r.get(5)?,
                echoed: r.get(6)?,
            })
        })?
        .collect::<Result<Vec<_>, _>>()?)
    }
    pub fn operation_pending(&self, id: &str) -> Result<bool, CoreError> {
        Ok(self.connection.query_row(
            "SELECT EXISTS(SELECT 1 FROM operations WHERE id=?1 AND state='sending')",
            [id],
            |r| r.get(0),
        )?)
    }
    pub fn interrupt_operations(&self, account: &str) -> Result<(), CoreError> {
        self.connection.execute("UPDATE operations SET state=CASE WHEN operation='download' THEN 'failed' WHEN operation='read' THEN 'queued' ELSE 'unknown' END,error_code='interrupted' WHERE state='sending' AND conversation_id IN (SELECT id FROM conversations WHERE account_id=?1)",[account])?;
        self.connection.execute("UPDATE attachments SET state='failed' WHERE state='downloading' AND message_id IN (SELECT m.id FROM messages m JOIN conversations c ON c.id=m.conversation_id WHERE c.account_id=?1)",[account])?;
        Ok(())
    }
    pub(crate) fn claim_operation(
        &mut self,
        account: &str,
        vault: &Vault,
        lane: OperationLane<'_>,
    ) -> Result<Option<Value>, CoreError> {
        let (download, only) = match lane {
            OperationLane::Mutation => (false, None),
            OperationLane::Download => (true, None),
            OperationLane::VisibleDownload(id) => (true, Some(id)),
        };
        let row:Option<(String,String,String,Option<String>,String,String)>=self.connection.query_row("SELECT o.id,o.conversation_id,o.operation,o.target_id,o.body,o.payload FROM operations o JOIN conversations c ON c.id=o.conversation_id WHERE c.account_id=?1 AND o.state='queued' AND (o.operation='download')=?2 AND (?3 IS NULL OR o.id=?3) ORDER BY o.created_at,o.id LIMIT 1",params![account,download,only],|r|Ok((r.get(0)?,r.get(1)?,r.get(2)?,r.get(3)?,r.get(4)?,r.get(5)?))).optional()?;
        let Some((id, cid, operation, target, body, payload)) = row else {
            return Ok(None);
        };
        let built = (|| -> Result<Value, CoreError> {
            let (_, platform, thread, kind) = self.operation_scope(&cid)?;
            let mut command = json!({"version":2,"kind":"g3_operation","id":id,"operation":operation,"threadId":thread,"threadKind":kind,"body":body});
            let created_at: i64 = self.connection.query_row(
                "SELECT created_at FROM operations WHERE id=?1",
                [&id],
                |r| r.get(0),
            )?;
            command["createdAt"] = json!(created_at);
            if operation == "reaction"
                && command["body"].as_str().is_some_and(|b| b.starts_with('{'))
            {
                command["reactionPlan"] = self.reaction_plan(
                    target.as_deref().ok_or(CoreError::Invalid)?,
                    command["body"].as_str().ok_or(CoreError::Invalid)?,
                )?;
            }
            let payload: Value = serde_json::from_str(&payload).map_err(|_| CoreError::Storage)?;
            if let Some(styles) = payload.get("styles") {
                command["styles"] = styles.clone();
            }
            if operation == "read" {
                let target = target.as_deref().ok_or(CoreError::Invalid)?;
                let stamp: i64 = self.connection.query_row(
                    "SELECT source_time FROM messages WHERE id=?1 AND conversation_id=?2",
                    params![target, cid],
                    |r| r.get(0),
                )?;
                command["throughTime"] = json!(stamp);
                let mut q=self.connection.prepare("SELECT m.source_id,m.source_time,m.sender_source,x.vault_key FROM messages m LEFT JOIN message_contexts x ON x.message_id=m.id WHERE m.conversation_id=?1 AND m.self_sent=0 AND m.source_time<=?2 ORDER BY m.source_time DESC,m.id DESC LIMIT 100")?;
                let rows = q
                    .query_map(params![cid, stamp], |r| {
                        Ok((
                            r.get::<_, String>(0)?,
                            r.get::<_, i64>(1)?,
                            r.get::<_, String>(2)?,
                            r.get::<_, Option<String>>(3)?,
                        ))
                    })?
                    .collect::<Result<Vec<_>, _>>()?;
                let mut reads = Vec::new();
                for (source, time, sender, key) in rows {
                    let context = if let Some(key) = key {
                        vault.restore(&key)?.map(|x| x.1).unwrap_or(Value::Null)
                    } else {
                        Value::Null
                    };
                    reads.push(json!({"sourceId":source,"sourceTime":time,"sender":sender,"context":context}));
                }
                command["readMessages"] = json!(reads);
            } else if operation == "clear_unread" {
                if platform != "zalo" {
                    return Err(CoreError::Invalid);
                }
            } else if operation == "album" {
                let store = self.media_store.as_ref().ok_or(CoreError::Storage)?;
                let files = payload["files"].as_array().ok_or(CoreError::Invalid)?;
                let mut staged = Vec::new();
                for id in files {
                    let id = id.as_str().ok_or(CoreError::Invalid)?;
                    let file = store.verify(self, id)?;
                    if file.kind != "image" {
                        return Err(CoreError::Invalid);
                    };
                    staged.push(json!({"path":store.path(id)?,"name":file.name,"mime":file.mime,"kind":file.kind,"size":file.size}));
                }
                command["files"] = json!(staged);
            } else if operation == "media" {
                let file_id = payload["fileId"].as_str().ok_or(CoreError::Invalid)?;
                let store = self.media_store.as_ref().ok_or(CoreError::Storage)?;
                let file = store.verify(self, file_id)?;
                command["file"] = json!({"path":store.path(file_id)?,"name":file.name,"mime":file.mime,"kind":file.kind,"size":file.size,"width":payload["width"],"height":payload["height"],"seconds":payload["seconds"]});
                if let Some(thumb) = payload["thumbnailId"].as_str() {
                    store.verify(self, thumb)?;
                    command["thumbnailPath"] = json!(store.path(thumb)?);
                }
            } else if operation == "download" {
                let target = target.as_deref().ok_or(CoreError::Invalid)?;
                let (size, key, state, source, time, source_key, kind): (Option<i64>, String, String, String, i64, Option<String>, String) = self.connection.query_row(
                    "SELECT a.size,a.private_key,a.state,m.source_id,m.source_time,a.source_key,a.kind
                     FROM attachments a JOIN messages m ON m.id=a.message_id WHERE a.id=?1",
                    [target],
                    |r| Ok((r.get(0)?,r.get(1)?,r.get(2)?,r.get(3)?,r.get(4)?,r.get(5)?,r.get(6)?)),
                )?;
                if size.is_some_and(|size| size > crate::media_store::MAX_BYTES as i64) {
                    return Err(CoreError::TooLarge);
                }
                self.media_store
                    .as_ref()
                    .ok_or(CoreError::Storage)?
                    .ensure_space(size.filter(|n| *n > 0).map(|n| n as u64).unwrap_or(1))?;
                if state == "recalled" {
                    return Err(CoreError::Invalid);
                }
                command["descriptor"] = vault.attachment(&key)?;
                if platform == "messenger" {
                    command["targetMessageId"] = json!(source);
                    command["attachmentKey"] = json!(source_key);
                    command["attachmentKind"] = json!(kind);
                    command["mediaTime"] = json!(time);
                    let next: Option<(String,i64)> = self.connection.query_row(
                        "SELECT source_id,source_time FROM messages
                         WHERE conversation_id=?1 AND source_time>?2 ORDER BY source_time,id LIMIT 1",
                        params![cid,time], |row| Ok((row.get(0)?,row.get(1)?)),
                    ).optional()?;
                    if let Some((id, time)) = next {
                        command["beforeId"] = json!(id);
                        command["before"] = json!(time);
                    }
                }
                let temporary = uuid::Uuid::new_v4().to_string();
                let mut value = payload.clone();
                value["temporaryId"] = json!(temporary);
                self.connection.execute(
                    "UPDATE operations SET payload=?2 WHERE id=?1",
                    params![id, value.to_string()],
                )?;
                command["destination"] = json!(
                    self.media_store
                        .as_ref()
                        .ok_or(CoreError::Storage)?
                        .path(&temporary)?
                );
                self.connection.execute(
                    "UPDATE attachments SET state='downloading' WHERE id=?1",
                    [target],
                )?;
            } else {
                let target = target.as_deref().ok_or(CoreError::Invalid)?;
                let (source,key):(String,Option<String>)=self.connection.query_row("SELECT m.source_id,x.vault_key FROM messages m LEFT JOIN message_contexts x ON x.message_id=m.id WHERE m.id=?1 AND m.conversation_id=?2",params![target,cid],|r|Ok((r.get(0)?,r.get(1)?)))?;
                command["targetMessageId"] = json!(source);
                let key = key.ok_or(CoreError::Invalid)?;
                command["context"] = vault.restore(&key)?.ok_or(CoreError::Vault)?.1;
            }
            Ok(command)
        })();
        let command = match built {
            Ok(command) => command,
            Err(error) => {
                let code = match error {
                    CoreError::DiskFull => "disk_full",
                    CoreError::TooLarge => "too_large",
                    _ => "context_missing",
                };
                self.connection.execute("UPDATE operations SET state='failed',error_code=?2 WHERE id=?1 AND state='queued'",params![id,code])?;
                if operation == "download" {
                    self.connection.execute(
                        "UPDATE attachments SET state='failed' WHERE id=?1 AND state<>'recalled'",
                        [target],
                    )?;
                }
                return Ok(None);
            }
        };
        self.connection.execute(
            "UPDATE operations SET state='sending' WHERE id=?1 AND state='queued'",
            [&id],
        )?;
        Ok(Some(command))
    }
    pub fn settle_operation(
        &mut self,
        account: &str,
        id: &str,
        state: &str,
        provider: Option<&str>,
        code: Option<&str>,
    ) -> Result<(), CoreError> {
        if !crate::media_store::valid_id(id)
            || !["accepted", "failed", "unknown", "cancelled"].contains(&state)
            || provider.is_some_and(|v| v.is_empty() || !bounded(v, 128))
            || code.is_some_and(|v| {
                ![
                    "unsupported",
                    "invalid_media",
                    "too_large",
                    "download_failed",
                    "media_expired",
                    "media_source_blocked",
                    "media_timeout",
                    "upload_failed",
                    "provider_failed",
                    "cancelled",
                    "interrupted",
                    "context_missing",
                    "disk_full",
                ]
                .contains(&v)
            })
        {
            return Err(CoreError::Protocol);
        }
        let row:Option<(String,Option<String>,String)>=self.connection.query_row("SELECT operation,target_id,payload FROM operations WHERE id=?1 AND state='sending' AND conversation_id IN (SELECT id FROM conversations WHERE account_id=?2)",params![id,account],|r|Ok((r.get(0)?,r.get(1)?,r.get(2)?))).optional()?;
        let Some((operation, target, payload)) = row else {
            return Ok(());
        };
        let mut settled = state;
        let mut code = code;
        if state == "accepted"
            && ["media", "album", "reply", "sticker"].contains(&operation.as_str())
            && provider.is_none()
        {
            settled = "unknown";
        }
        if operation == "download" {
            let target = target.ok_or(CoreError::Storage)?;
            if state == "accepted" {
                let payload: Value =
                    serde_json::from_str(&payload).map_err(|_| CoreError::Storage)?;
                let temp = payload["temporaryId"].as_str().ok_or(CoreError::Storage)?;
                let store = self.media_store.clone().ok_or(CoreError::Storage)?;
                if let Err(error) = store.finish_download(self, &target, temp) {
                    if matches!(error, CoreError::DiskFull) {
                        code = Some("disk_full");
                    } else if matches!(error, CoreError::Invalid) {
                        code = Some("invalid_media");
                    }
                    settled = "failed";
                    self.connection.execute(
                        "UPDATE attachments SET state='failed' WHERE id=?1 AND state<>'recalled'",
                        [&target],
                    )?;
                }
            } else {
                if state == "unknown" {
                    settled = "failed";
                }
                self.connection.execute("UPDATE attachments SET state=CASE WHEN state='recalled' THEN state ELSE 'failed' END WHERE id=?1",[&target])?;
            }
        }
        self.connection.execute("UPDATE operations SET state=?3,provider_id=?4,error_code=?5 WHERE id=?1 AND state='sending' AND conversation_id IN (SELECT id FROM conversations WHERE account_id=?2)",params![id,account,settled,provider,code])?;
        if settled == "unknown" && provider.is_some() {
            self.connection.execute("UPDATE operations SET state='accepted',error_code=NULL WHERE id=?1 AND EXISTS(SELECT 1 FROM messages m WHERE m.conversation_id=operations.conversation_id AND m.source_id=operations.provider_id AND m.self_sent=1)",[id])?;
        }
        Ok(())
    }
    pub fn cancel_operation(&self, id: &str) -> Result<bool, CoreError> {
        if !crate::media_store::valid_id(id) {
            return Err(CoreError::Invalid);
        }
        self.connection.execute("UPDATE operations SET state='cancelled',error_code='cancelled' WHERE id=?1 AND state='queued'",[id])?;
        Ok(self.connection.query_row("SELECT EXISTS(SELECT 1 FROM operations WHERE id=?1 AND operation='download' AND state='sending')",[id],|r|r.get(0))?)
    }
}
