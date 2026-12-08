use serde::{Deserialize, Serialize};
pub const PROTOCOL_VERSION: u8 = 1;

#[derive(Clone, Serialize, Deserialize, Debug, PartialEq)]
#[serde(rename_all = "snake_case")]
pub enum Platform {
    Messenger,
    Zalo,
}
pub fn check_version(version: u8) -> Result<(), crate::error::CoreError> {
    if version == PROTOCOL_VERSION {
        Ok(())
    } else {
        Err(crate::error::CoreError::Invalid)
    }
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Conversation {
    pub id: String,
    pub platform: Platform,
    pub title: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub original_title: Option<String>,
    pub preview: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub preview_sender_name: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub preview_self_sent: Option<bool>,
    pub updated_at: i64,
    pub unread: i64,
    #[serde(skip_serializing_if = "std::ops::Not::not")]
    pub marked_unread: bool,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub notification_mute: Option<crate::conversation_mutes::MuteView>,
    pub kind: String,
    pub fixture: bool,
}
#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Message {
    pub id: String,
    pub body: String,
    pub source_time: i64,
    pub self_sent: bool,
    pub content_type: String,
    pub sender_name: String,
    pub sender_key: Option<String>,
    pub delivery_state: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub read_by: Option<crate::activity::MessageReaders>,
    pub fixture: bool,
    pub mentions: Vec<crate::mentions::Mention>,
    #[serde(skip_serializing_if = "std::collections::HashMap::is_empty")]
    pub mention_names: std::collections::HashMap<String, String>,
    pub rich: crate::rich::RichView,
}
#[derive(Deserialize)]
#[serde(deny_unknown_fields, rename_all = "camelCase")]
pub struct DraftInput {
    pub version: u8,
    pub conversation_id: String,
    pub body: String,
}
impl DraftInput {
    pub fn validate(&self) -> Result<(), crate::error::CoreError> {
        if self.version != PROTOCOL_VERSION
            || self.conversation_id.len() > 128
            || self.body.len() > 32000
        {
            Err(crate::error::CoreError::Invalid)
        } else {
            Ok(())
        }
    }
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Snapshot {
    pub version: u8,
    pub schema_version: i64,
    pub conversations: Vec<Conversation>,
    pub conversation_next: Option<ConversationCursor>,
    pub storage_mode: &'static str,
    pub fixture_count: usize,
}

#[derive(Serialize, Deserialize, Clone)]
#[serde(deny_unknown_fields, rename_all = "camelCase")]
pub struct ConversationCursor {
    pub updated_at: i64,
    pub id: String,
}
#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ConversationPage {
    pub conversations: Vec<Conversation>,
    pub next: Option<ConversationCursor>,
}
