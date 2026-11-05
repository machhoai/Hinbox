use crate::{database::Database, error::CoreError, rich::ReactionView};
use serde::Deserialize;
use serde_json::{Value, json};
use std::collections::BTreeMap;

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
pub struct ReactionRequest {
    pub emoji: String,
    pub count: u8,
    pub remove: bool,
}
pub fn request(body: &str) -> Result<ReactionRequest, CoreError> {
    let value: ReactionRequest = serde_json::from_str(body).map_err(|_| CoreError::Invalid)?;
    if value.emoji.is_empty()
        || ![
            "👍", "❤️", "😂", "😮", "😢", "😡", "😘", "🥲", "💩", "🌹", "💔", "👎", "😍", "😕",
            "😉", "☀️", "🎂", "💣", "👌", "✌️", "🙏", "👊", "🤟", "😎", "👋", "😴", "👏", "🤐",
            "🍺",
        ]
        .contains(&value.emoji.as_str())
        || value.emoji.chars().count() > 32
        || value
            .emoji
            .chars()
            .any(|c| c.is_ascii_alphanumeric() || c.is_control())
        || !(1..=20).contains(&value.count)
    {
        return Err(CoreError::Invalid);
    }
    Ok(value)
}

pub fn validate(platform: &str, body: &str) -> bool {
    if platform == "zalo" && body.starts_with('{') {
        return request(body).is_ok();
    }
    // Keycap emoji contain an ASCII digit, # or * followed by an enclosing keycap.
    if platform == "messenger" {
        let mut chars = body.chars();
        if matches!(chars.next(), Some('0'..='9' | '#' | '*')) {
            let next = chars.next();
            return (next == Some('\u{20e3}')
                || (next == Some('\u{fe0f}') && chars.next() == Some('\u{20e3}')))
                && chars.next().is_none();
        }
    }
    body.chars().count() <= 32
        && (body.is_empty()
            || !body
                .chars()
                .any(|c| c.is_ascii_alphanumeric() || c.is_control()))
}
impl Database {
    pub fn zalo_reactions(&self, mid: &str) -> Result<Vec<ReactionView>, CoreError> {
        let mut q=self.connection.prepare("SELECT e.emoji,e.actor_id,max(e.actor_name),max(e.mine),count(*) FROM reaction_events e JOIN conversations c ON c.account_id=e.account_id AND c.source_id=e.thread_id AND c.kind=e.kind JOIN messages m ON m.conversation_id=c.id AND m.source_id=e.source_id WHERE m.id=?1 AND e.emoji<>'' AND NOT EXISTS(SELECT 1 FROM reaction_events x WHERE x.account_id=e.account_id AND x.thread_id=e.thread_id AND x.kind=e.kind AND x.source_id=e.source_id AND x.actor_id=e.actor_id AND x.emoji='' AND (x.source_time,x.event_id)>=(e.source_time,e.event_id)) GROUP BY e.emoji,e.actor_id ORDER BY e.emoji,e.actor_id")?;
        let mut grouped: BTreeMap<String, ReactionView> = BTreeMap::new();
        for row in q.query_map([mid], |r| {
            Ok((
                r.get::<_, String>(0)?,
                r.get::<_, String>(2)?,
                r.get::<_, bool>(3)?,
                r.get::<_, i64>(4)?,
            ))
        })? {
            let (emoji, name, mine, count) = row?;
            let entry = grouped.entry(emoji.clone()).or_insert(ReactionView {
                emoji,
                count: 0,
                mine: false,
                my_count: 0,
                people: vec![],
            });
            entry.count += count;
            entry.mine |= mine;
            if mine {
                entry.my_count += count;
            }
            if entry.people.len() < 100 {
                entry.people.push(format!(
                    "{} × {}",
                    if mine {
                        "Bạn"
                    } else if name.is_empty() {
                        "Thành viên"
                    } else {
                        &name
                    },
                    count
                ));
            }
        }
        Ok(grouped.into_values().collect())
    }
    pub fn reaction_plan(&self, mid: &str, body: &str) -> Result<Value, CoreError> {
        let r = request(body)?;
        let own = self.zalo_reactions(mid)?;
        let mut restore = Vec::new();
        if r.remove {
            for reaction in own.into_iter().filter(|v| v.mine && v.emoji != r.emoji) {
                if reaction.my_count > 100 {
                    return Err(CoreError::Invalid);
                }
                restore.push(json!({"emoji":reaction.emoji,"count":reaction.my_count}));
            }
            if restore
                .iter()
                .map(|v| v["count"].as_i64().unwrap_or(0))
                .sum::<i64>()
                > 100
            {
                return Err(CoreError::Invalid);
            }
        }
        Ok(json!({"emoji":r.emoji,"count":r.count,"remove":r.remove,"restore":restore}))
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::{database::LiveMessage, rich::Patch};
    fn patch(emoji: &str, event: &str, time: i64, mine: bool) -> Patch {
        Patch {
            event_id: event.into(),
            thread_id: "thread".into(),
            kind: "user".into(),
            source_id: "base".into(),
            operation: "reaction".into(),
            actor_id: if mine { "own" } else { "peer" }.into(),
            actor_name: if mine { "Bạn" } else { "Synthetic peer" }.into(),
            mine,
            body: emoji.into(),
            source_time: time,
        }
    }
    #[test]
    fn multiple_icons_repetitions_replay_removal_and_reordering() {
        let temp = tempfile::tempdir().unwrap();
        let mut db = Database::open(&temp.path().join("inbox.db")).unwrap();
        let account = db.provider_account("zalo", "own", "Synthetic").unwrap();
        // Events may precede the base message. Identical event IDs must not count twice.
        db.ingest_patches(
            &account,
            &[
                patch("❤️", "a", 100, true),
                patch("❤️", "b", 101, true),
                patch("👍", "c", 102, true),
                patch("❤️", "b", 101, true),
                patch("❤️", "d", 103, false),
            ],
        )
        .unwrap();
        db.ingest_live(
            &account,
            &uuid::Uuid::new_v4().to_string(),
            &[LiveMessage {
                thread_id: "thread".into(),
                source_id: "base".into(),
                kind: "user".into(),
                title: "Synthetic".into(),
                body: "Synthetic".into(),
                content_type: "text".into(),
                sender_name: "Peer".into(),
                source_time: 90,
                self_sent: false,
                historical: false,
            }],
        )
        .unwrap();
        let cid = db.snapshot().unwrap().conversations[0].id.clone();
        let mid = db.messages(&cid).unwrap()[0].id.clone();
        let rows = db.zalo_reactions(&mid).unwrap();
        let heart = rows.iter().find(|v| v.emoji == "❤️").unwrap();
        assert_eq!(heart.count, 3);
        assert_eq!(heart.my_count, 2);
        assert!(heart.people.iter().any(|p| p.contains("Synthetic peer")));
        let plan = db
            .reaction_plan(&mid, r#"{"emoji":"❤️","count":1,"remove":true}"#)
            .unwrap();
        assert_eq!(plan["restore"], json!([{"emoji":"👍","count":1}]));
        db.ingest_patches(
            &account,
            &[
                patch("", "clear", 200, true),
                patch("👍", "restore", 201, true),
                patch("❤️", "late", 150, true),
            ],
        )
        .unwrap();
        let rows = db.zalo_reactions(&mid).unwrap();
        let heart = rows.iter().find(|v| v.emoji == "❤️").unwrap();
        assert_eq!(heart.count, 1);
        assert!(!heart.mine);
        assert_eq!(rows.iter().find(|v| v.emoji == "👍").unwrap().count, 1);
    }
    #[test]
    fn reaction_requests_reject_unbounded_batches_and_unsupported_zalo_emoji() {
        assert!(!validate(
            "zalo",
            r#"{"emoji":"❤️","count":21,"remove":false}"#
        ));
        assert!(!validate(
            "zalo",
            r#"{"emoji":"🛸","count":1,"remove":false}"#
        ));
        assert!(validate("messenger", "🛸"));
        assert!(validate("messenger", "1️⃣"));
        assert!(validate("messenger", "#️⃣"));
        assert!(validate("messenger", "🇻🇳"));
        assert!(validate("messenger", "👨‍👩‍👧‍👦"));
        assert!(!validate("messenger", "1"));
        assert!(!validate("messenger", "1️⃣2"));
        assert!(!validate("messenger", "not an emoji"));
    }
}
