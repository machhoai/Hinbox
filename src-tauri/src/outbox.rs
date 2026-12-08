use crate::{database::Database, domain::DraftInput, error::CoreError};
use rusqlite::{OptionalExtension, params};
use serde::{Deserialize, Serialize};

#[derive(Deserialize)]
#[serde(rename_all = "snake_case")]
pub(crate) enum OutboxAction {
    Retry,
    Delete,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct OutboxItem {
    pub created_at: i64,
    pub id: String,
    pub body: String,
    pub state: String,
    pub provider_id: Option<String>,
    pub echoed: bool,
    #[serde(skip_serializing_if = "Vec::is_empty")]
    pub zalo_styles: Vec<crate::zalo_styles::ZaloStyle>,
}
pub struct Dispatch {
    pub id: String,
    pub body: String,
    pub thread: String,
    pub kind: String,
    pub mentions: Vec<crate::mentions::Mention>,
    pub styles: Vec<crate::zalo_styles::ZaloStyle>,
}
impl Database {
    pub fn outbox_pending(&self, id: &str) -> Result<bool, CoreError> {
        Ok(self.connection.query_row(
            "SELECT EXISTS(SELECT 1 FROM outbox WHERE id=?1 AND state='sending')",
            [id],
            |r| r.get(0),
        )?)
    }
    pub fn interrupt_sends(&self, account: &str) -> Result<(), CoreError> {
        self.connection.execute("UPDATE outbox SET state='unknown' WHERE state='sending' AND conversation_id IN (SELECT id FROM conversations WHERE account_id=?1)", [account])?;
        Ok(())
    }
    #[cfg(test)]
    pub fn queue_text(&mut self, input: DraftInput, client_id: &str) -> Result<String, CoreError> {
        self.queue_text_with_mentions(input, client_id, &[])
    }
    #[cfg(test)]
    pub fn queue_text_with_mentions(
        &mut self,
        input: DraftInput,
        client_id: &str,
        mentions: &[crate::mentions::Mention],
    ) -> Result<String, CoreError> {
        self.queue_formatted_text(input, client_id, mentions, &[])
    }

    pub fn queue_formatted_text(
        &mut self,
        input: DraftInput,
        client_id: &str,
        mentions: &[crate::mentions::Mention],
        styles: &[crate::zalo_styles::ZaloStyle],
    ) -> Result<String, CoreError> {
        input.validate()?;
        if !crate::mentions::valid(&input.body, mentions) {
            return Err(CoreError::Invalid);
        }
        let mention_data = if mentions.is_empty() {
            None
        } else {
            Some(serde_json::to_string(mentions).map_err(|_| CoreError::Invalid)?)
        };
        if input.body.trim().is_empty() || uuid::Uuid::parse_str(client_id).is_err() {
            return Err(CoreError::Invalid);
        }
        let style_data = crate::zalo_styles::storage(&input.body, styles)?;
        let tx = self.connection.transaction()?;
        let valid: bool = tx.query_row("SELECT EXISTS(SELECT 1 FROM conversations c JOIN accounts a ON a.id=c.account_id JOIN session_references s ON s.account_id=a.id WHERE c.id=?1 AND c.fixture=0 AND a.platform IN ('zalo','messenger') AND s.vault_key=a.platform||'-primary' AND (?2 IS NULL OR a.platform='zalo'))", params![input.conversation_id,style_data], |r| r.get(0))?;
        if !valid {
            return Err(CoreError::Invalid);
        }
        struct ExistingMessage {
            id: String,
            conversation_id: String,
            body: String,
            mentions: Option<String>,
            styles: Option<String>,
        }
        let existing = tx
            .query_row(
                "SELECT o.id,o.conversation_id,o.body,m.data,s.data FROM outbox o LEFT JOIN outbox_mentions m ON m.outbox_id=o.id LEFT JOIN outbox_zalo_styles s ON s.outbox_id=o.id WHERE o.client_id=?1",
                [client_id],
                |r| {
                    Ok(ExistingMessage {
                        id: r.get(0)?,
                        conversation_id: r.get(1)?,
                        body: r.get(2)?,
                        mentions: r.get(3)?,
                        styles: r.get(4)?,
                    })
                },
            )
            .optional()?;
        if let Some(existing) = existing {
            return if existing.conversation_id == input.conversation_id
                && existing.body == input.body
                && existing.mentions == mention_data
                && existing.styles == style_data
            {
                Ok(existing.id)
            } else {
                Err(CoreError::Invalid)
            };
        }
        if !mention_targets_valid(&tx, &input.conversation_id, mentions)? {
            return Err(CoreError::Invalid);
        }
        let id = uuid::Uuid::new_v4().to_string();
        tx.execute("INSERT INTO outbox(id,conversation_id,client_id,body,state,created_at) VALUES(?1,?2,?3,?4,'queued',unixepoch()*1000)", params![id,input.conversation_id,client_id,input.body])?;
        if let Some(data) = &mention_data {
            tx.execute(
                "INSERT INTO outbox_mentions VALUES(?1,?2)",
                params![id, data],
            )?;
        }
        if let Some(data) = &style_data {
            tx.execute(
                "INSERT INTO outbox_zalo_styles VALUES(?1,?2)",
                params![id, data],
            )?;
        }
        tx.execute(
            "DELETE FROM drafts WHERE conversation_id=?1 AND body=?2 AND (SELECT data FROM draft_mentions WHERE conversation_id=?1) IS ?3 AND (SELECT data FROM draft_zalo_styles WHERE conversation_id=?1) IS ?4",
            params![input.conversation_id, input.body, mention_data,style_data],
        )?;
        tx.commit()?;
        Ok(id)
    }
    pub fn outbox(&self, conversation: &str) -> Result<Vec<OutboxItem>, CoreError> {
        if conversation.is_empty() || conversation.len() > 128 {
            return Err(CoreError::Invalid);
        }
        let mut q = self.connection.prepare("SELECT o.id,o.body,o.state,o.provider_id,EXISTS(SELECT 1 FROM messages m WHERE m.conversation_id=o.conversation_id AND m.source_id=o.provider_id AND m.self_sent=1),o.created_at,s.data FROM (SELECT * FROM outbox WHERE conversation_id=?1 ORDER BY created_at DESC,id DESC LIMIT 200) o LEFT JOIN outbox_zalo_styles s ON s.outbox_id=o.id ORDER BY o.created_at,o.id")?;
        Ok(q.query_map([conversation], |r| {
            let body: String = r.get(1)?;
            let data: Option<String> = r.get(6)?;
            let zalo_styles = data
                .and_then(|data| crate::zalo_styles::decode(&body, &data))
                .unwrap_or_default();
            Ok(OutboxItem {
                id: r.get(0)?,
                body,
                state: r.get(2)?,
                provider_id: r.get(3)?,
                echoed: r.get(4)?,
                zalo_styles,
                created_at: r.get(5)?,
            })
        })?
        .collect::<Result<Vec<_>, _>>()?)
    }
    pub(crate) fn update_outbox(
        &self,
        conversation: &str,
        id: &str,
        action: OutboxAction,
    ) -> Result<(), CoreError> {
        if conversation.is_empty() || conversation.len() > 128 || uuid::Uuid::parse_str(id).is_err()
        {
            return Err(CoreError::Invalid);
        }
        let changed = match action {
            OutboxAction::Retry => self.connection.execute(
                "UPDATE outbox SET state='queued',created_at=unixepoch()*1000
                 WHERE id=?1 AND conversation_id=?2 AND state='failed' AND provider_id IS NULL
                 AND EXISTS(SELECT 1 FROM conversations c
                            JOIN accounts a ON a.id=c.account_id
                            JOIN session_references s ON s.account_id=a.id
                            WHERE c.id=?2 AND c.fixture=0 AND a.platform IN ('messenger','zalo')
                            AND s.vault_key=a.platform||'-primary')",
                params![id, conversation],
            )?,
            OutboxAction::Delete => self.connection.execute(
                "DELETE FROM outbox WHERE id=?1 AND conversation_id=?2 AND state IN ('failed','unknown')",
                params![id, conversation],
            )?,
        };
        if changed == 0 {
            return Err(CoreError::Invalid);
        }
        Ok(())
    }
    pub fn claim_text(&mut self, account: &str) -> Result<Option<Dispatch>, CoreError> {
        let tx = self.connection.transaction()?;
        loop {
            let row = tx.query_row(
                "SELECT o.id,o.body,c.source_id,c.kind,m.data,c.id,s.data FROM outbox o JOIN conversations c ON c.id=o.conversation_id LEFT JOIN outbox_mentions m ON m.outbox_id=o.id LEFT JOIN outbox_zalo_styles s ON s.outbox_id=o.id WHERE c.account_id=?1 AND o.state='queued' ORDER BY o.created_at,o.id LIMIT 1",
                [account],
                |r| Ok((Dispatch {id:r.get(0)?,body:r.get(1)?,thread:r.get(2)?,kind:r.get(3)?,mentions:Vec::new(),styles:Vec::new()}, r.get::<_,Option<String>>(4)?, r.get::<_,String>(5)?,r.get::<_,Option<String>>(6)?)),
            ).optional()?;
            let Some((mut item, stored, conversation, style_data)) = row else {
                tx.commit()?;
                return Ok(None);
            };
            if let Some(data) = style_data {
                let Some(styles) = crate::zalo_styles::decode(&item.body, &data) else {
                    tx.execute("UPDATE outbox SET state='failed' WHERE id=?1", [&item.id])?;
                    continue;
                };
                item.styles = styles;
            }
            if let Some(data) = stored {
                let mentions = serde_json::from_str::<Vec<crate::mentions::Mention>>(&data).ok();
                if let Some(mentions) = mentions
                    && !mentions.is_empty()
                    && crate::mentions::valid(&item.body, &mentions)
                    && mention_targets_valid(&tx, &conversation, &mentions)?
                {
                    item.mentions = mentions;
                } else {
                    tx.execute("UPDATE outbox SET state='failed' WHERE id=?1", [&item.id])?;
                    continue;
                }
            }
            tx.execute("UPDATE outbox SET state='sending' WHERE id=?1", [&item.id])?;
            tx.commit()?;
            return Ok(Some(item));
        }
    }
    pub fn settle_text(
        &self,
        account: &str,
        id: &str,
        state: &str,
        provider: Option<&str>,
    ) -> Result<(), CoreError> {
        if !["accepted", "failed", "unknown"].contains(&state)
            || provider.is_some_and(|s| s.is_empty() || s.len() > 128)
            || state == "accepted" && provider.is_none()
        {
            return Err(CoreError::Protocol);
        }
        self.connection.execute("UPDATE outbox SET state=?3,provider_id=?4 WHERE id=?1 AND state='sending' AND conversation_id IN (SELECT id FROM conversations WHERE account_id=?2)", params![id,account,state,provider])?;
        // Echo may have committed before the send_result frame arrived.
        self.connection.execute("UPDATE outbox SET state='accepted' WHERE id=?1 AND state='unknown' AND conversation_id IN (SELECT id FROM conversations WHERE account_id=?2) AND EXISTS(SELECT 1 FROM messages m WHERE m.conversation_id=outbox.conversation_id AND m.source_id=outbox.provider_id AND m.self_sent=1)",params![id,account])?;
        Ok(())
    }
}

fn mention_targets_valid(
    connection: &rusqlite::Connection,
    conversation: &str,
    mentions: &[crate::mentions::Mention],
) -> Result<bool, CoreError> {
    if mentions.is_empty() {
        return Ok(true);
    }
    let (platform, thread, kind, own): (String, String, String, String) = connection.query_row(
        "SELECT a.platform,c.source_id,c.kind,a.source_id FROM conversations c JOIN accounts a ON a.id=c.account_id WHERE c.id=?1",
        [conversation], |r| Ok((r.get(0)?,r.get(1)?,r.get(2)?,r.get(3)?)))?;
    let mode = crate::mentions::mode(&platform, &thread, &kind);
    if mode == "none" {
        return Ok(false);
    }
    let mut member = connection.prepare(
        "SELECT EXISTS(SELECT 1 FROM conversations c JOIN conversation_members m ON m.account_id=c.account_id AND m.thread_id=c.source_id AND m.kind=c.kind WHERE c.id=?1 AND m.source_id=?2)")?;
    for mention in mentions {
        let valid = if mention.uid == "-1" {
            mode == "full"
        } else {
            mention.uid != own
                && member.query_row(params![conversation, mention.uid], |r| r.get::<_, bool>(0))?
        };
        if !valid {
            return Ok(false);
        }
    }
    Ok(true)
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::database::LiveMessage;
    fn input(cid: &str) -> DraftInput {
        DraftInput {
            version: 1,
            conversation_id: cid.into(),
            body: "Synthetic text".into(),
        }
    }
    #[test]
    fn zalo_mentions_survive_draft_and_outbox_and_require_exact_group_member() {
        let temp = tempfile::tempdir().unwrap();
        let path = temp.path().join("mentions.db");
        let mut db = Database::open(&path).unwrap();
        let account = db.live_account("42", "Synthetic").unwrap();
        db.ingest_live(
            &account,
            &uuid::Uuid::new_v4().to_string(),
            &[LiveMessage {
                thread_id: "123".into(),
                source_id: "original".into(),
                kind: "group".into(),
                title: "Group".into(),
                body: "Seed".into(),
                content_type: "text".into(),
                source_time: 100,
                self_sent: false,
                historical: false,
                sender_name: "Member".into(),
            }],
        )
        .unwrap();
        db.connection.execute(
            "INSERT INTO conversation_members(account_id,thread_id,kind,source_id,name) VALUES(?1,'123','group','101','Ánh')",
            [&account],
        ).unwrap();
        db.connection.execute(
            "INSERT INTO conversation_members(account_id,thread_id,kind,source_id,name) VALUES(?1,'123','group','42','Own account')",
            [&account],
        ).unwrap();
        let id = db.snapshot().unwrap().conversations[0].id.clone();
        let input = || DraftInput {
            version: 1,
            conversation_id: id.clone(),
            body: "😀 @Ánh🚀 @Mọi người".into(),
        };
        let mut mentions = [
            crate::mentions::Mention {
                uid: "101".into(),
                pos: 3,
                len: 6,
            },
            crate::mentions::Mention {
                uid: "-1".into(),
                pos: 10,
                len: 10,
            },
        ];
        let styles = [crate::zalo_styles::ZaloStyle {
            start: 0,
            len: 2,
            st: "f_20".into(),
        }];
        db.save_formatted_draft(input(), &mentions, &styles)
            .unwrap();
        drop(db);
        let mut db = Database::open(&path).unwrap();
        assert_eq!(db.mention_draft(&id).unwrap().mentions[0].uid, "101");
        assert_eq!(db.mention_draft(&id).unwrap().styles[0].st, "f_20");
        let key = uuid::Uuid::new_v4().to_string();
        mentions[0].uid = "102".into();
        assert!(
            db.queue_text_with_mentions(input(), &key, &mentions)
                .is_err()
        );
        mentions[0].uid = "42".into();
        assert!(
            db.queue_text_with_mentions(input(), &key, &mentions)
                .is_err()
        );
        mentions[0].uid = "101".into();
        let queued = db
            .queue_formatted_text(input(), &key, &mentions, &styles)
            .unwrap();
        assert_eq!(
            db.queue_formatted_text(input(), &key, &mentions, &styles)
                .unwrap(),
            queued
        );
        assert!(db.queue_text(input(), &key).is_err());
        assert!(
            db.queue_text_with_mentions(input(), &key, &mentions)
                .is_err()
        );
        assert!(db.mention_draft(&id).unwrap().mentions.is_empty());
        let item = db.claim_text(&account).unwrap().unwrap();
        assert_eq!(item.styles[0].st, "f_20");
        assert_eq!(db.outbox(&id).unwrap()[0].zalo_styles[0].len, 2);
        assert_eq!(
            serde_json::to_string(&item.mentions).unwrap(),
            serde_json::to_string(&mentions).unwrap()
        );
        let pending = db
            .queue_text_with_mentions(input(), &uuid::Uuid::new_v4().to_string(), &mentions)
            .unwrap();
        db.connection.execute("DELETE FROM conversation_members WHERE account_id=?1 AND thread_id='123' AND source_id='101'", [&account]).unwrap();
        let plain = db
            .queue_text(input(), &uuid::Uuid::new_v4().to_string())
            .unwrap();
        // Ensure the invalid mention is examined before the valid item.
        db.connection
            .execute("UPDATE outbox SET created_at=0 WHERE id=?1", [&pending])
            .unwrap();
        assert_eq!(db.claim_text(&account).unwrap().unwrap().id, plain);
        assert_eq!(
            db.outbox(&id)
                .unwrap()
                .iter()
                .find(|row| row.id == pending)
                .unwrap()
                .state,
            "failed"
        );
    }
    #[test]
    fn durable_queue_routes_by_account_and_never_retries_unknown() {
        let temp = tempfile::tempdir().unwrap();
        let path = temp.path().join("outbox.db");
        let mut db = Database::open(&path).unwrap();
        let account = db.live_account("42", "Synthetic").unwrap();
        let event = LiveMessage {
            thread_id: "123".into(),
            source_id: "original".into(),
            kind: "group".into(),
            title: "Synthetic".into(),
            body: "Seed".into(),
            content_type: "text".into(),
            source_time: 100,
            self_sent: false,
            historical: false,
            sender_name: "Synthetic peer".into(),
        };
        db.ingest_live(&account, &uuid::Uuid::new_v4().to_string(), &[event])
            .unwrap();
        let cid = db.snapshot().unwrap().conversations[0].id.clone();
        db.save_draft(input(&cid)).unwrap();
        let client = uuid::Uuid::new_v4().to_string();
        let id = db.queue_text(input(&cid), &client).unwrap();
        assert_eq!(db.queue_text(input(&cid), &client).unwrap(), id);
        assert_eq!(db.outbox(&cid).unwrap().len(), 1);
        assert_eq!(db.draft(&cid).unwrap(), "");
        assert!(db.claim_text("another-account").unwrap().is_none());
        let claimed = db.claim_text(&account).unwrap().unwrap();
        assert_eq!(claimed.thread, "123");
        assert_eq!(claimed.kind, "group");
        db.settle_text("another-account", &id, "accepted", Some("remote"))
            .unwrap();
        assert!(db.outbox_pending(&id).unwrap());
        drop(db);
        let mut db = Database::open(&path).unwrap();
        assert_eq!(db.outbox(&cid).unwrap()[0].state, "unknown");
        assert!(db.claim_text(&account).unwrap().is_none());
        let sent = db
            .queue_text(input(&cid), &uuid::Uuid::new_v4().to_string())
            .unwrap();
        db.claim_text(&account).unwrap().unwrap();
        db.settle_text(&account, &sent, "accepted", Some("echo-id"))
            .unwrap();
        let echo = LiveMessage {
            thread_id: "123".into(),
            source_id: "echo-id".into(),
            kind: "group".into(),
            title: "Synthetic".into(),
            body: "Synthetic text".into(),
            content_type: "text".into(),
            source_time: 200,
            self_sent: true,
            historical: false,
            sender_name: "Synthetic peer".into(),
        };
        db.ingest_live(&account, &uuid::Uuid::new_v4().to_string(), &[echo])
            .unwrap();
        assert!(
            db.outbox(&cid)
                .unwrap()
                .iter()
                .any(|item| item.id == sent && item.echoed)
        );
        assert!(
            !db.outbox(&cid)
                .unwrap()
                .iter()
                .find(|item| item.id == id)
                .unwrap()
                .echoed
        );
        assert!(db.update_outbox(&cid, &id, OutboxAction::Retry).is_err());
        assert!(db.update_outbox(&cid, &sent, OutboxAction::Delete).is_err());
        let failed = db
            .queue_text(input(&cid), &uuid::Uuid::new_v4().to_string())
            .unwrap();
        db.claim_text(&account).unwrap().unwrap();
        db.settle_text(&account, &failed, "failed", None).unwrap();
        assert!(
            db.update_outbox("other-conversation", &failed, OutboxAction::Delete)
                .is_err()
        );
        db.update_outbox(&cid, &failed, OutboxAction::Retry)
            .unwrap();
        assert!(
            db.update_outbox(&cid, &failed, OutboxAction::Retry)
                .is_err()
        );
        assert_eq!(db.claim_text(&account).unwrap().unwrap().id, failed);
        db.settle_text(&account, &failed, "failed", None).unwrap();
        db.update_outbox(&cid, &failed, OutboxAction::Delete)
            .unwrap();
        db.update_outbox(&cid, &id, OutboxAction::Delete).unwrap();
        assert_eq!(db.outbox(&cid).unwrap().len(), 1);
        db.seed_fixture().unwrap();
        assert!(
            db.queue_text(input("fixture-z-user"), &uuid::Uuid::new_v4().to_string())
                .is_err()
        );
    }
}

#[cfg(test)]
mod echo_race_tests {
    use super::*;
    use crate::database::LiveMessage;
    #[test]
    fn unknown_resolves_only_with_matching_source_self_echo_before_or_after_result() {
        let temp = tempfile::tempdir().unwrap();
        let mut db = Database::open(&temp.path().join("echo.db")).unwrap();
        let account = db
            .provider_account("messenger", "self", "Synthetic")
            .unwrap();
        let event = |id: &str, self_sent: bool| LiveMessage {
            thread_id: "thread".into(),
            source_id: id.into(),
            kind: "user".into(),
            title: "Synthetic".into(),
            body: "Identical text".into(),
            content_type: "text".into(),
            source_time: 100,
            self_sent,
            historical: false,
            sender_name: "Synthetic peer".into(),
        };
        db.ingest_live(
            &account,
            &uuid::Uuid::new_v4().to_string(),
            &[event("seed", false)],
        )
        .unwrap();
        let cid = db.snapshot().unwrap().conversations[0].id.clone();
        for early in [false, true] {
            let id = db
                .queue_text(
                    DraftInput {
                        version: 1,
                        conversation_id: cid.clone(),
                        body: "Identical text".into(),
                    },
                    &uuid::Uuid::new_v4().to_string(),
                )
                .unwrap();
            db.claim_text(&account).unwrap();
            let source = if early { "early-echo" } else { "late-echo" };
            if early {
                db.ingest_live(
                    &account,
                    &uuid::Uuid::new_v4().to_string(),
                    &[event(source, true)],
                )
                .unwrap();
            }
            db.settle_text(&account, &id, "unknown", Some(source))
                .unwrap();
            if !early {
                db.ingest_live(
                    &account,
                    &uuid::Uuid::new_v4().to_string(),
                    &[event("peer-unrelated", false)],
                )
                .unwrap();
                assert_eq!(
                    db.outbox(&cid)
                        .unwrap()
                        .iter()
                        .find(|o| o.id == id)
                        .unwrap()
                        .state,
                    "unknown"
                );
                // Different source ID with identical text is not an echo.
                db.ingest_live(
                    &account,
                    &uuid::Uuid::new_v4().to_string(),
                    &[event("other-id", true)],
                )
                .unwrap();
                assert_eq!(
                    db.outbox(&cid)
                        .unwrap()
                        .iter()
                        .find(|o| o.id == id)
                        .unwrap()
                        .state,
                    "unknown"
                );
                db.ingest_live(
                    &account,
                    &uuid::Uuid::new_v4().to_string(),
                    &[event(source, true)],
                )
                .unwrap();
            }
            let row = db
                .outbox(&cid)
                .unwrap()
                .into_iter()
                .find(|o| o.id == id)
                .unwrap();
            assert_eq!(row.state, "accepted");
            assert!(row.echoed);
            assert!(db.claim_text(&account).unwrap().is_none());
        }
    }
}
