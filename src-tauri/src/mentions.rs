use crate::{database::Database, domain::DraftInput, error::CoreError};
use rusqlite::{OptionalExtension, params};
use serde::{Deserialize, Serialize};

#[derive(Clone, Debug, Deserialize, Serialize)]
#[serde(deny_unknown_fields)]
pub struct Mention {
    pub uid: String,
    pub pos: usize,
    pub len: usize,
}

pub(crate) fn mode(platform: &str, thread: &str, kind: &str) -> &'static str {
    if kind != "group" {
        return "none";
    }
    match platform {
        "zalo" => "full",
        "messenger" if thread.parse::<i64>().is_ok_and(|id| id > 0) => "full",
        "messenger"
            if thread
                .strip_suffix("@g.us")
                .is_some_and(|id| id.parse::<i64>().is_ok_and(|id| id > 0)) =>
        {
            "person"
        }
        _ => "none",
    }
}

pub(crate) fn valid(body: &str, mentions: &[Mention]) -> bool {
    if mentions.is_empty() {
        return true;
    }
    let units: Vec<_> = body.encode_utf16().collect();
    let mut previous_end = 0;
    mentions.len() <= 100
        && mentions.iter().all(|m| {
            let Some(end) = m.pos.checked_add(m.len) else {
                return false;
            };
            let ok = m.pos >= previous_end
                && m.len > 1
                && end <= units.len()
                && units.get(m.pos) == Some(&64)
                && !units
                    .get(end)
                    .is_some_and(|n| (0xDC00..=0xDFFF).contains(n))
                && (m.uid == "-1"
                    || (m.uid.len() <= 32
                        && !m.uid.is_empty()
                        && !m.uid.starts_with('0')
                        && m.uid.bytes().all(|n| n.is_ascii_digit())));
            previous_end = end;
            ok
        })
}

#[derive(Default, Serialize)]
pub struct MentionDraft {
    pub body: String,
    pub mentions: Vec<Mention>,
    #[serde(skip_serializing_if = "Vec::is_empty")]
    pub styles: Vec<crate::zalo_styles::ZaloStyle>,
}

impl Database {
    pub(crate) fn save_formatted_draft(
        &mut self,
        input: DraftInput,
        mentions: &[Mention],
        styles: &[crate::zalo_styles::ZaloStyle],
    ) -> Result<(), CoreError> {
        input.validate()?;
        if !valid(&input.body, mentions) {
            return Err(CoreError::Invalid);
        }
        let style_data = crate::zalo_styles::storage(&input.body, styles)?;
        let tx = self.connection.transaction()?;
        tx.execute("INSERT INTO drafts(conversation_id,body,updated_at) VALUES(?1,?2,unixepoch()*1000) ON CONFLICT(conversation_id) DO UPDATE SET body=excluded.body,updated_at=excluded.updated_at",params![input.conversation_id,input.body])?;
        if mentions.is_empty() {
            tx.execute(
                "DELETE FROM draft_mentions WHERE conversation_id=?1",
                [&input.conversation_id],
            )?;
        } else {
            let data = serde_json::to_string(mentions).map_err(|_| CoreError::Invalid)?;
            tx.execute("INSERT INTO draft_mentions VALUES(?1,?2) ON CONFLICT(conversation_id) DO UPDATE SET data=excluded.data",params![input.conversation_id,data])?;
        }
        if let Some(data) = style_data {
            let zalo: bool = tx.query_row("SELECT EXISTS(SELECT 1 FROM conversations c JOIN accounts a ON a.id=c.account_id WHERE c.id=?1 AND a.platform='zalo')", [&input.conversation_id], |r| r.get(0))?;
            if !zalo {
                return Err(CoreError::Invalid);
            }
            tx.execute("INSERT INTO draft_zalo_styles VALUES(?1,?2) ON CONFLICT(conversation_id) DO UPDATE SET data=excluded.data", params![input.conversation_id,data])?;
        } else {
            tx.execute(
                "DELETE FROM draft_zalo_styles WHERE conversation_id=?1",
                [&input.conversation_id],
            )?;
        }
        tx.commit()?;
        Ok(())
    }

    pub(crate) fn mention_draft(&self, id: &str) -> Result<MentionDraft, CoreError> {
        if id.len() > 128 {
            return Err(CoreError::Invalid);
        }
        let row: Option<(String, Option<String>, Option<String>)> = self.connection.query_row(
            "SELECT d.body,m.data,s.data FROM drafts d LEFT JOIN draft_mentions m USING(conversation_id) LEFT JOIN draft_zalo_styles s USING(conversation_id) WHERE d.conversation_id=?1",
            [id], |r| Ok((r.get(0)?, r.get(1)?,r.get(2)?)),
        ).optional()?;
        let Some((body, data, style_data)) = row else {
            return Ok(MentionDraft::default());
        };
        let mentions = data
            .and_then(|data| serde_json::from_str::<Vec<Mention>>(&data).ok())
            .filter(|mentions| valid(&body, mentions))
            .unwrap_or_default();
        let styles = style_data
            .and_then(|data| crate::zalo_styles::decode(&body, &data))
            .unwrap_or_default();
        Ok(MentionDraft {
            body,
            mentions,
            styles,
        })
    }
}
