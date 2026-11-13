use crate::{
    AppState,
    database::Database,
    domain::{Platform, check_version},
    error::{AppError, CoreError},
    media_store::unix_seconds,
    phone_lookup::with_lookup,
};
use rusqlite::{OptionalExtension, params};
use serde::{Deserialize, Serialize};
use serde_json::{Value, json};

#[derive(Clone, Copy, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum FriendAction {
    Send,
    Accept,
    Reject,
    Undo,
}

impl FriendAction {
    fn key(self) -> &'static str {
        match self {
            Self::Send => "send",
            Self::Accept => "accept",
            Self::Reject => "reject",
            Self::Undo => "undo",
        }
    }
}

#[derive(Deserialize)]
#[serde(rename_all = "snake_case")]
pub(crate) enum FriendOutcome {
    NotDispatched,
    Acknowledged,
    Unknown,
}

#[derive(Deserialize, Serialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub(crate) struct RelationshipFlags {
    is_friend: bool,
    is_requested: bool,
    is_requesting: bool,
}

#[derive(Serialize)]
pub struct FriendActionView {
    id: String,
    state: String,
    flags: Option<RelationshipFlags>,
}

impl Database {
    fn check_zalo_action_account(&self, account: &str) -> Result<(), CoreError> {
        if matches!(self.directory_account(account)?, (Platform::Zalo, true)) {
            Ok(())
        } else {
            Err(CoreError::Invalid)
        }
    }

    fn queue_friend_action(
        &self,
        account: &str,
        source: &str,
        id: &str,
        action: FriendAction,
        message: &str,
    ) -> Result<FriendActionView, CoreError> {
        self.check_zalo_action_account(account)?;
        if uuid::Uuid::parse_str(id).is_err()
            || source.is_empty()
            || source.len() > 32
            || source.starts_with('0')
            || !source.bytes().all(|b| b.is_ascii_digit())
            || message.len() > 512
            || message.chars().any(char::is_control)
        {
            return Err(CoreError::Invalid);
        }
        let key = action.key();
        let tx = self.connection.unchecked_transaction()?;
        let existing: Option<(String, String, String)> = tx
            .query_row(
                "SELECT account_id,source_id,action FROM friend_actions WHERE id=?1",
                [id],
                |row| Ok((row.get(0)?, row.get(1)?, row.get(2)?)),
            )
            .optional()?;
        if let Some((owner, peer, previous)) = existing {
            if owner != account || peer != source || previous != key {
                return Err(CoreError::Invalid);
            }
        } else {
            let now = unix_seconds();
            let inserted = tx.execute(
                "INSERT INTO friend_actions(id,account_id,source_id,action,message,state,updated_at)
                 SELECT ?1,?2,?3,?4,?5,'queued',?6
                 WHERE NOT EXISTS(SELECT 1 FROM accounts WHERE id=?2 AND source_id=?3)
                 AND NOT EXISTS(SELECT 1 FROM friend_actions WHERE account_id=?2 AND source_id=?3
                    AND (state IN ('queued','sending','unknown') OR (state='acknowledged' AND updated_at>=?6-60)))",
                params![id,account,source,key,message,now],
            )?;
            if inserted == 0 {
                return Err(CoreError::Invalid);
            }
        }
        tx.commit()?;
        self.friend_action_view(account, id)
    }

    fn friend_action_view(&self, account: &str, id: &str) -> Result<FriendActionView, CoreError> {
        self.connection
            .query_row(
                "SELECT state,flags FROM friend_actions WHERE account_id=?1 AND id=?2",
                params![account, id],
                |row| {
                    let flags = row.get::<_, Option<u8>>(1)?.map(|bits| RelationshipFlags {
                        is_friend: bits & 1 != 0,
                        is_requested: bits & 2 != 0,
                        is_requesting: bits & 4 != 0,
                    });
                    Ok(FriendActionView {
                        id: id.into(),
                        state: row.get(0)?,
                        flags,
                    })
                },
            )
            .optional()?
            .ok_or(CoreError::Invalid)
    }

    pub(crate) fn claim_friend_action(&self, account: &str) -> Result<Option<Value>, CoreError> {
        let row: Option<(String, String, String, String, String, i64)> = self
            .connection
            .query_row(
                "SELECT id,source_id,action,message,state,updated_at FROM friend_actions
                 WHERE account_id=?1 AND state IN ('queued','sending')
                 ORDER BY state DESC,updated_at,id LIMIT 1",
                [account],
                |row| {
                    Ok((
                        row.get(0)?,
                        row.get(1)?,
                        row.get(2)?,
                        row.get(3)?,
                        row.get(4)?,
                        row.get(5)?,
                    ))
                },
            )
            .optional()?;
        let Some((id, source, action, message, state, updated)) = row else {
            return Ok(None);
        };
        let now = unix_seconds();
        let sending = state == "sending";
        let expired = now - updated > if sending { 35 } else { 60 };
        if expired {
            self.connection.execute(
                "UPDATE friend_actions SET state=?2,message='',updated_at=?3 WHERE id=?1",
                params![id, if sending { "unknown" } else { "not_dispatched" }, now],
            )?;
        }
        if sending || expired {
            return Ok(None);
        }
        self.connection.execute(
            "UPDATE friend_actions SET state='sending',updated_at=?2,message='' WHERE id=?1",
            params![id, now],
        )?;
        Ok(Some(
            json!({"version":2,"kind":"friend_action","actionId":id,"sourceId":source,"action":action,"message":message}),
        ))
    }

    pub(crate) fn settle_friend_action(
        &self,
        account: &str,
        id: &str,
        outcome: FriendOutcome,
        flags: Option<RelationshipFlags>,
    ) -> Result<bool, CoreError> {
        let state = match outcome {
            FriendOutcome::NotDispatched => "not_dispatched",
            FriendOutcome::Acknowledged => "acknowledged",
            FriendOutcome::Unknown => "unknown",
        };
        let flags = flags.map(|f| {
            u8::from(f.is_friend) | u8::from(f.is_requested) << 1 | u8::from(f.is_requesting) << 2
        });
        Ok(self.connection.execute(
            "UPDATE friend_actions SET state=?3,flags=?4,updated_at=?5 WHERE account_id=?1 AND id=?2 AND state='sending'",
            params![account,id,state,flags,unix_seconds()],
        )? == 1)
    }

    pub(crate) fn interrupt_friend_actions(&self, account: &str) -> Result<(), CoreError> {
        self.connection.execute(
            "UPDATE friend_actions SET state=CASE state WHEN 'sending' THEN 'unknown' ELSE 'not_dispatched' END,message='' WHERE account_id=?1 AND state IN ('queued','sending')",
            [account],
        )?;
        Ok(())
    }
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct FriendActionInput {
    account_id: String,
    client_id: String,
    action: FriendAction,
    lookup_id: Option<String>,
    contact_id: Option<String>,
    message: Option<String>,
}

#[tauri::command]
pub fn queue_zalo_friend_action(
    version: u8,
    input: FriendActionInput,
    state: tauri::State<'_, AppState>,
) -> Result<FriendActionView, AppError> {
    check_version(version)?;
    if state.live.status(&state.vault)?.phase != "connected" {
        return Err(CoreError::Connector.into());
    }
    let account = &input.account_id;
    let id = &input.client_id;
    if matches!(input.action, FriendAction::Send) {
        if input.contact_id.is_some() {
            return Err(CoreError::Invalid.into());
        }
        let lookup = input.lookup_id.as_deref().ok_or(CoreError::Invalid)?;
        return with_lookup(&state, lookup, |db, grant| {
            if &grant.account != account {
                return Err(CoreError::Invalid);
            }
            db.queue_friend_action(
                account,
                &grant.source,
                id,
                input.action,
                input.message.as_deref().unwrap_or(""),
            )
        });
    }
    if input.lookup_id.is_some() || input.message.is_some() {
        return Err(CoreError::Invalid.into());
    }
    let contact = input.contact_id.as_deref().ok_or(CoreError::Invalid)?;
    let direction = if matches!(input.action, FriendAction::Undo) {
        "outgoing"
    } else {
        "incoming"
    };
    let db = state.db.lock().map_err(|_| CoreError::Storage)?;
    let source: String = db
        .connection
        .query_row(
            "SELECT c.source_id FROM contacts c JOIN friend_requests f ON f.contact_id=c.id
         WHERE c.account_id=?1 AND c.id=?2 AND f.direction=?3",
            params![account, contact, direction],
            |row| row.get(0),
        )
        .optional()?
        .ok_or(CoreError::Invalid)?;
    Ok(db.queue_friend_action(account, &source, id, input.action, "")?)
}

#[tauri::command]
pub fn get_zalo_friend_action(
    version: u8,
    account_id: String,
    action_id: String,
    state: tauri::State<'_, AppState>,
) -> Result<FriendActionView, AppError> {
    check_version(version)?;
    Ok(state
        .db
        .lock()
        .map_err(|_| CoreError::Storage)?
        .friend_action_view(&account_id, &action_id)?)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[cfg(windows)]
    #[tokio::test]
    async fn actor_dispatches_and_persists_a_worker_result() {
        use std::{
            path::Path,
            sync::{Arc, Mutex},
            time::Duration,
        };
        let root = tempfile::tempdir().unwrap();
        let db = Arc::new(Mutex::new(
            Database::open(&root.path().join("inbox.db")).unwrap(),
        ));
        let vault = Arc::new(Mutex::new(
            crate::vault::Vault::new(root.path().join("vault")).unwrap(),
        ));
        let live = crate::live::LiveManager::new("zalo");
        let fixture = Path::new(env!("CARGO_MANIFEST_DIR")).join("../tests/g2/fixture-worker.mjs");
        live.start(&fixture, db.clone(), vault.clone())
            .await
            .unwrap();
        tokio::time::timeout(Duration::from_secs(5), async {
            while live.status(&vault).unwrap().phase != "connected" {
                tokio::time::sleep(Duration::from_millis(20)).await;
            }
        })
        .await
        .unwrap();
        let id = uuid::Uuid::new_v4().to_string();
        let account: String = {
            let db = db.lock().unwrap();
            let account: String = db
                .connection
                .query_row(
                    "SELECT account_id FROM session_references WHERE vault_key='zalo-primary'",
                    [],
                    |row| row.get(0),
                )
                .unwrap();
            db.queue_friend_action(&account, "200", &id, FriendAction::Send, "")
                .unwrap();
            account
        };
        let result = tokio::time::timeout(Duration::from_secs(5), async {
            loop {
                let view = db
                    .lock()
                    .unwrap()
                    .friend_action_view(&account, &id)
                    .unwrap();
                if view.state == "acknowledged" {
                    break view;
                }
                tokio::time::sleep(Duration::from_millis(20)).await;
            }
        })
        .await
        .unwrap();
        assert!(result.flags.unwrap().is_requested);
        live.stop(false, &vault).await.unwrap();
    }

    #[test]
    fn dispatch_is_scoped_idempotent_and_never_replayed_after_restart() {
        let root = tempfile::tempdir().unwrap();
        let path = root.path().join("inbox.db");
        let db = Database::open(&path).unwrap();
        let zalo = db.provider_account("zalo", "100", "Zalo").unwrap();
        let messenger = db
            .provider_account("messenger", "300", "Messenger")
            .unwrap();
        let id = uuid::Uuid::new_v4().to_string();
        let second = uuid::Uuid::new_v4().to_string();
        let duplicate = uuid::Uuid::new_v4().to_string();
        assert!(
            db.queue_friend_action(&messenger, "200", &id, FriendAction::Send, "")
                .is_err()
        );
        assert!(
            db.queue_friend_action(&zalo, "100", &id, FriendAction::Send, "")
                .is_err()
        );
        for _ in 0..2 {
            assert_eq!(
                db.queue_friend_action(&zalo, "200", &id, FriendAction::Send, "hello")
                    .unwrap()
                    .id,
                id
            );
        }
        assert!(
            db.queue_friend_action(&zalo, "200", &duplicate, FriendAction::Send, "")
                .is_err()
        );
        let command = db.claim_friend_action(&zalo).unwrap().unwrap();
        assert_eq!(command["actionId"], id);
        assert_eq!(command["message"], "hello");
        assert!(
            !db.settle_friend_action(&messenger, &id, FriendOutcome::Acknowledged, None)
                .unwrap()
        );
        db.queue_friend_action(&zalo, "201", &second, FriendAction::Send, "")
            .unwrap();
        assert!(db.claim_friend_action(&zalo).unwrap().is_none());
        drop(db);

        let db = Database::open(&path).unwrap();
        assert_eq!(db.friend_action_view(&zalo, &id).unwrap().state, "unknown");
        assert_eq!(
            db.friend_action_view(&zalo, &second).unwrap().state,
            "not_dispatched"
        );
        assert!(db.claim_friend_action(&zalo).unwrap().is_none());
        assert!(
            db.queue_friend_action(&zalo, "200", &duplicate, FriendAction::Send, "")
                .is_err()
        );
        assert!(
            !db.settle_friend_action(&zalo, &id, FriendOutcome::Acknowledged, None)
                .unwrap()
        );
        let private_messages: i64 = db
            .connection
            .query_row(
                "SELECT count(*) FROM friend_actions WHERE message<>''",
                [],
                |row| row.get(0),
            )
            .unwrap();
        assert_eq!(private_messages, 0);
    }
}
