use crate::{
    AppState, check_version,
    database::Database,
    error::{AppError, CoreError},
};
use rusqlite::{Connection, OptionalExtension, Row, params};
use serde::{Deserialize, Serialize};
use serde_json::{Value, json};

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct MuteView {
    pub expires_at: i64,
    pub sync_state: String,
}

impl MuteView {
    pub(crate) fn from_row(row: &Row<'_>, column: usize) -> rusqlite::Result<Option<Self>> {
        let Some(expires_at) = row.get(column)? else {
            return Ok(None);
        };
        Ok(Some(Self {
            expires_at,
            sync_state: row.get(column + 1)?,
        }))
    }
}

pub(crate) fn is_muted(db: &Connection, conversation: &str, now: i64) -> rusqlite::Result<bool> {
    db.query_row(
        "SELECT EXISTS(SELECT 1 FROM conversation_mutes WHERE conversation_id=?1 AND (expires_at=-1 OR expires_at>?2))",
        params![conversation, now], |row| row.get(0),
    )
}

#[derive(Deserialize)]
#[serde(rename_all = "snake_case")]
pub(crate) enum MuteChoice {
    Unmute,
    Forever,
    Minutes15,
    Hour1,
    Hours4,
    Hours8,
    Hours24,
    Morning,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub(crate) struct MuteUpdate {
    thread_id: String,
    thread_kind: String,
    expires_at: i64,
    #[serde(default)]
    is_update: bool,
}

pub(crate) fn now_ms() -> i64 {
    std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .unwrap_or_default()
        .as_millis() as i64
}

impl MuteChoice {
    fn expires_at(self, platform: &str, morning: Option<i64>, now: i64) -> Result<i64, CoreError> {
        let minutes = match (self, platform) {
            (Self::Unmute, _) => return Ok(0),
            (Self::Forever, _) => return Ok(-1),
            (Self::Hour1, _) => 60,
            (Self::Minutes15, "messenger") => 15,
            (Self::Hours4, "zalo") => 240,
            (Self::Hours8, "messenger") => 480,
            (Self::Hours24, "messenger") => 1440,
            (Self::Morning, "zalo") => {
                return morning
                    .filter(|value| *value > now && *value <= now + 90_000_000)
                    .ok_or(CoreError::Invalid);
            }
            _ => return Err(CoreError::Invalid),
        };
        Ok(now + minutes * 60_000)
    }
}

#[tauri::command]
pub(crate) fn set_conversation_mute(
    version: u8,
    conversation_id: String,
    choice: MuteChoice,
    morning: Option<i64>,
    state: tauri::State<'_, AppState>,
) -> Result<MuteView, AppError> {
    check_version(version)?;
    let db = state.db.lock().map_err(|_| CoreError::Storage)?;
    Ok(db.set_conversation_mute(&conversation_id, choice, morning)?)
}

impl Database {
    pub(crate) fn set_conversation_mute(
        &self,
        id: &str,
        choice: MuteChoice,
        morning: Option<i64>,
    ) -> Result<MuteView, CoreError> {
        let (platform, fixture): (String, bool) = self.connection.query_row(
            "SELECT a.platform,c.fixture FROM conversations c JOIN accounts a ON a.id=c.account_id WHERE c.id=?1",
            [id], |row| Ok((row.get(0)?, row.get(1)?)),
        ).optional()?.ok_or(CoreError::Invalid)?;
        let expires_at = choice.expires_at(&platform, morning, now_ms())?;
        let sync_state = if fixture { "local" } else { "queued" };
        let request_id = (!fixture).then(|| uuid::Uuid::new_v4().to_string());
        let changed = self.connection.execute(
            "INSERT INTO conversation_mutes(conversation_id,expires_at,sync_state,request_id)
             VALUES(?1,?2,?3,?4) ON CONFLICT(conversation_id) DO UPDATE SET
             expires_at=excluded.expires_at,sync_state=excluded.sync_state,
             request_id=excluded.request_id,sent_at=NULL WHERE sync_state!='sending'",
            params![id, expires_at, sync_state, request_id],
        )?;
        if changed == 0 {
            return Err(CoreError::Invalid);
        }
        Ok(MuteView {
            expires_at,
            sync_state: sync_state.into(),
        })
    }

    pub(crate) fn claim_conversation_mute(
        &self,
        account: &str,
    ) -> Result<Option<Value>, CoreError> {
        let now = now_ms();
        self.connection.execute(
            "UPDATE conversation_mutes SET sync_state='unconfirmed',request_id=NULL,sent_at=NULL
             WHERE sync_state='sending' AND sent_at<?2-45000
             AND conversation_id IN (SELECT id FROM conversations WHERE account_id=?1)",
            params![account, now],
        )?;
        // A timed mute that expires before dispatch must never turn into a remote unmute.
        self.connection.execute(
            "UPDATE conversation_mutes SET expires_at=coalesce(provider_expires_at,0),sync_state='synced',
             request_id=NULL,sent_at=NULL WHERE sync_state='queued' AND expires_at>0 AND expires_at<=?2
             AND conversation_id IN (SELECT id FROM conversations WHERE account_id=?1)",
            params![account, now],
        )?;
        let next: Option<(String, String, String, i64)> = self.connection.query_row(
            "SELECT m.request_id,c.source_id,c.kind,m.expires_at FROM conversation_mutes m
             JOIN conversations c ON c.id=m.conversation_id WHERE c.account_id=?1 AND m.sync_state='queued'
             AND NOT EXISTS (SELECT 1 FROM conversation_mutes s JOIN conversations sc ON s.conversation_id=sc.id
                            WHERE sc.account_id=?1 AND s.sync_state='sending')
             ORDER BY c.id LIMIT 1",
            [account], |row| Ok((row.get(0)?,row.get(1)?,row.get(2)?,row.get(3)?)),
        ).optional()?;
        let Some((request, thread, kind, expires)) = next else {
            return Ok(None);
        };
        self.connection.execute(
            "UPDATE conversation_mutes SET sync_state='sending',sent_at=?2,provider_expires_at=NULL
             WHERE request_id=?1",
            params![request, now],
        )?;
        Ok(Some(
            json!({"version":2,"kind":"set_conversation_mute","id":request,
            "threadId":thread,"threadKind":kind,"muteExpiresAt":expires}),
        ))
    }

    pub(crate) fn settle_conversation_mute(
        &self,
        account: &str,
        request: &str,
        confirmed_expiry: Option<i64>,
    ) -> Result<(), CoreError> {
        if confirmed_expiry.is_some_and(|expires| !(-1..=9_007_199_254_740_991).contains(&expires))
        {
            return Err(CoreError::Protocol);
        }
        self.connection.execute(
            "UPDATE conversation_mutes SET expires_at=coalesce(?3,expires_at),
             provider_expires_at=coalesce(?3,provider_expires_at),
             sync_state=CASE WHEN ?3 IS NOT NULL OR provider_expires_at=expires_at
                             THEN 'synced' ELSE 'unconfirmed' END,request_id=NULL,sent_at=NULL
             WHERE request_id=?2 AND sync_state='sending'
             AND conversation_id IN (SELECT id FROM conversations WHERE account_id=?1)",
            params![account, request, confirmed_expiry],
        )?;
        Ok(())
    }

    pub(crate) fn interrupt_conversation_mutes(&self, account: &str) -> Result<(), CoreError> {
        self.connection.execute(
            "UPDATE conversation_mutes SET sync_state='unconfirmed',request_id=NULL,sent_at=NULL
             WHERE sync_state='sending' AND conversation_id IN (SELECT id FROM conversations WHERE account_id=?1)",
            [account],
        )?;
        Ok(())
    }

    pub(crate) fn sync_conversation_mutes(
        &mut self,
        account: &str,
        updates: &[MuteUpdate],
        complete: bool,
    ) -> Result<(), CoreError> {
        if updates.len() > 10_000
            || updates.iter().any(|row| {
                row.thread_id.is_empty()
                    || row.thread_id.len() > 128
                    || !matches!(row.thread_kind.as_str(), "user" | "group")
                    || !(-1..=9_007_199_254_740_991).contains(&row.expires_at)
            })
        {
            return Err(CoreError::Protocol);
        }
        let now = now_ms();
        let tx = self.connection.transaction()?;
        if complete {
            let ids = serde_json::to_string(
                &updates
                    .iter()
                    .map(|row| (&row.thread_id, &row.thread_kind))
                    .collect::<Vec<_>>(),
            )
            .map_err(|_| CoreError::Protocol)?;
            tx.execute(
                "UPDATE conversation_mutes AS m SET provider_expires_at=0,
                 expires_at=CASE WHEN m.sync_state='synced' THEN 0 ELSE m.expires_at END,
                 sync_state=CASE WHEN m.sync_state='unconfirmed' AND m.expires_at=0 THEN 'synced' ELSE m.sync_state END
                 WHERE (m.provider_expires_at IS NOT 0 OR (m.sync_state='unconfirmed' AND m.expires_at=0))
                 AND EXISTS (SELECT 1 FROM conversations c WHERE c.id=m.conversation_id AND c.account_id=?1
                   AND NOT EXISTS (SELECT 1 FROM json_each(?2) AS j
                     WHERE json_extract(j.value,'$[0]')=c.source_id AND json_extract(j.value,'$[1]')=c.kind))",
                params![account, ids],
            )?;
        }
        {
            let mut observe = tx.prepare(
                "INSERT INTO conversation_mutes(conversation_id,expires_at,provider_expires_at,sync_state)
                 SELECT id,?4,?4,'synced' FROM conversations
                 WHERE account_id=?1 AND source_id=?2 AND kind=?3 AND fixture=0
                   AND (?4!=0 OR id IN (SELECT conversation_id FROM conversation_mutes))
                 ON CONFLICT(conversation_id) DO UPDATE SET provider_expires_at=excluded.provider_expires_at
                 WHERE provider_expires_at IS NOT excluded.provider_expires_at",
            )?;
            let mut reconcile = tx.prepare(
                "UPDATE conversation_mutes SET expires_at=?4,sync_state='synced'
                 WHERE conversation_id=(SELECT id FROM conversations
                    WHERE account_id=?1 AND source_id=?2 AND kind=?3 AND fixture=0)
                   AND ((sync_state='synced' AND expires_at!=?4) OR
                      (sync_state='unconfirmed' AND (?6 OR expires_at=?4 OR
                       (expires_at>?5 AND ?4>?5 AND abs(expires_at-?4)<=2000))))",
            )?;
            for row in updates {
                let expires = if row.expires_at > 0 && row.expires_at <= now {
                    0
                } else {
                    row.expires_at
                };
                observe.execute(params![account, row.thread_id, row.thread_kind, expires])?;
                reconcile.execute(params![
                    account,
                    row.thread_id,
                    row.thread_kind,
                    expires,
                    now,
                    row.is_update
                ])?;
            }
        }
        tx.commit()?;
        Ok(())
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::database::LiveConversation;

    #[test]
    fn upgrading_schema_30_preserves_confirmed_mutes() {
        let temp = tempfile::tempdir().unwrap();
        let path = temp.path().join("mute-upgrade.db");
        let mut db = Database::open(&path).unwrap();
        let account = db.provider_account("zalo", "42", "A").unwrap();
        db.ingest_conversations(
            &account,
            &[LiveConversation {
                thread_id: "123".into(),
                kind: "group".into(),
                title: "Group".into(),
                source_time: 1,
                preview: String::new(),
            }],
        )
        .unwrap();
        db.connection
            .execute_batch(
                "ALTER TABLE conversation_mutes DROP COLUMN provider_expires_at;
             INSERT INTO conversation_mutes(conversation_id,expires_at,sync_state)
             SELECT id,-1,'synced' FROM conversations WHERE source_id='123';
             PRAGMA user_version=30;",
            )
            .unwrap();
        drop(db);

        let db = Database::open(&path).unwrap();
        let row = db
            .connection
            .query_row(
                "SELECT expires_at,provider_expires_at,sync_state FROM conversation_mutes",
                [],
                |row| {
                    Ok((
                        row.get::<_, i64>(0)?,
                        row.get::<_, i64>(1)?,
                        row.get::<_, String>(2)?,
                    ))
                },
            )
            .unwrap();
        assert_eq!(row, (-1, -1, "synced".into()));
    }

    #[test]
    fn provider_updates_reconcile_only_the_matching_account_and_conversation_kind() {
        let temp = tempfile::tempdir().unwrap();
        let mut db = Database::open(&temp.path().join("mute-sync.db")).unwrap();
        let account = db.provider_account("zalo", "42", "A").unwrap();
        let other = db.provider_account("messenger", "42", "B").unwrap();
        let row = |kind: &str| LiveConversation {
            thread_id: "123".into(),
            kind: kind.into(),
            title: kind.into(),
            source_time: 1,
            preview: String::new(),
        };
        db.ingest_conversations(&account, &[row("user"), row("group")])
            .unwrap();
        db.ingest_conversations(&other, &[row("group")]).unwrap();
        let rows = db.conversation_page(None).unwrap().conversations;
        let id = &rows
            .iter()
            .find(|row| row.kind == "group" && row.platform == crate::Platform::Zalo)
            .unwrap()
            .id;
        db.sync_conversation_mutes(
            &account,
            &[MuteUpdate {
                thread_id: "123".into(),
                thread_kind: "group".into(),
                expires_at: -1,
                is_update: false,
            }],
            true,
        )
        .unwrap();
        let view = |db: &Database| {
            db.conversations_by_id(std::slice::from_ref(id))
                .unwrap()
                .remove(0)
                .notification_mute
                .unwrap()
        };
        assert_eq!(view(&db).expires_at, -1);
        assert_eq!(
            db.conversation_page(None)
                .unwrap()
                .conversations
                .iter()
                .filter(|row| row.notification_mute.is_some())
                .count(),
            1
        );
        db.set_conversation_mute(id, MuteChoice::Unmute, None)
            .unwrap();
        assert!(db.claim_conversation_mute(&other).unwrap().is_none());
        let frame = db.claim_conversation_mute(&account).unwrap().unwrap();
        assert_eq!(frame["threadKind"], "group");
        assert_eq!(frame["muteExpiresAt"], 0);
        let request = frame["id"].as_str().unwrap();
        db.settle_conversation_mute(&account, request, None)
            .unwrap();
        assert_eq!(view(&db).sync_state, "unconfirmed");
        assert!(db.claim_conversation_mute(&account).unwrap().is_none());
        db.sync_conversation_mutes(&account, &[], true).unwrap();
        assert_eq!(view(&db).sync_state, "synced");
        assert_eq!(view(&db).expires_at, 0);
        db.set_conversation_mute(id, MuteChoice::Unmute, None)
            .unwrap();
        let frame = db.claim_conversation_mute(&account).unwrap().unwrap();
        db.settle_conversation_mute(&account, frame["id"].as_str().unwrap(), None)
            .unwrap();
        let mut external = MuteUpdate {
            thread_id: "123".into(),
            thread_kind: "group".into(),
            expires_at: -1,
            is_update: false,
        };
        db.sync_conversation_mutes(&account, std::slice::from_ref(&external), false)
            .unwrap();
        assert_eq!(view(&db).sync_state, "unconfirmed");
        assert_eq!(view(&db).expires_at, 0);

        external.is_update = true;
        db.sync_conversation_mutes(&account, &[external], false)
            .unwrap();
        assert_eq!(view(&db).sync_state, "synced");
        assert_eq!(view(&db).expires_at, -1);

        db.set_conversation_mute(id, MuteChoice::Forever, None)
            .unwrap();
        let frame = db.claim_conversation_mute(&account).unwrap().unwrap();
        db.sync_conversation_mutes(
            &account,
            &[MuteUpdate {
                thread_id: "123".into(),
                thread_kind: "group".into(),
                expires_at: -1,
                is_update: false,
            }],
            false,
        )
        .unwrap();
        assert_eq!(view(&db).sync_state, "sending");
        db.settle_conversation_mute(&account, frame["id"].as_str().unwrap(), None)
            .unwrap();
        assert_eq!(view(&db).sync_state, "synced");
    }
}
