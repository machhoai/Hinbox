use crate::{database::Database, domain::Platform, error::CoreError};
use rusqlite::params;
use serde::{Deserialize, Serialize};
use std::collections::HashSet;

#[derive(Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub(crate) struct ZaloAlias {
    source_id: String,
    alias: String,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub(crate) struct MemberUpdate {
    thread_id: String,
    kind: String,
    source_id: String,
    name: String,
    nickname: Option<String>,
    removed: bool,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub(crate) struct ZaloMemberSnapshot {
    thread_id: String,
    complete: bool,
    total_member: Option<usize>,
    members: Vec<ZaloMember>,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
struct ZaloMember {
    source_id: String,
    name: String,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ConversationMember {
    pub(crate) source_id: String,
    pub(crate) name: String,
    profile_name: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    contact_id: Option<String>,
    is_self: bool,
}

fn valid_source_id(value: &str) -> bool {
    !value.is_empty()
        && value.len() <= 32
        && !value.starts_with('0')
        && value.bytes().all(|byte| byte.is_ascii_digit())
}

fn valid_member_thread(value: &str, kind: &str, platform: &Platform) -> bool {
    if valid_source_id(value) {
        return true;
    }
    let suffix = if kind == "user" { "@msgr" } else { "@g.us" };
    *platform == Platform::Messenger && value.strip_suffix(suffix).is_some_and(valid_source_id)
}

#[tauri::command]
pub fn get_conversation_members(
    version: u8,
    conversation_id: String,
    state: tauri::State<'_, crate::AppState>,
) -> Result<Vec<ConversationMember>, crate::error::AppError> {
    crate::domain::check_version(version)?;
    if conversation_id.len() > 128 {
        return Err(CoreError::Invalid.into());
    }
    Ok(state
        .db
        .lock()
        .map_err(|_| CoreError::Storage)?
        .conversation_members(&conversation_id)?)
}

impl Database {
    pub(crate) fn ingest_zalo_member_snapshot(
        &mut self,
        account: &str,
        snapshot: &ZaloMemberSnapshot,
    ) -> Result<(), CoreError> {
        let mut ids = HashSet::new();
        if !matches!(self.directory_account(account)?, (Platform::Zalo, true))
            || !valid_source_id(&snapshot.thread_id)
            || snapshot.members.len() > 2000
            || (snapshot.complete && snapshot.members.is_empty())
            || snapshot.total_member.is_some_and(|total| {
                !(1..=2000).contains(&total)
                    || total < snapshot.members.len()
                    || (snapshot.complete && total != snapshot.members.len())
            })
            || snapshot.members.iter().any(|row| {
                !valid_source_id(&row.source_id)
                    || !ids.insert(row.source_id.as_str())
                    || row.name.len() > 1024
                    || row.name.chars().any(char::is_control)
            })
        {
            return Err(CoreError::Protocol);
        }
        let tx = self.connection.transaction()?;
        if let Some(total) = snapshot
            .total_member
            .or_else(|| snapshot.complete.then_some(snapshot.members.len()))
        {
            tx.execute(
                "INSERT INTO zalo_group_member_counts(account_id,thread_id,total) VALUES(?1,?2,?3)
                 ON CONFLICT(account_id,thread_id) DO UPDATE SET total=excluded.total
                 WHERE excluded.total<>zalo_group_member_counts.total",
                params![account, snapshot.thread_id, total as u16],
            )?;
        } else {
            tx.execute(
                "DELETE FROM zalo_group_member_counts WHERE account_id=?1 AND thread_id=?2",
                params![account, snapshot.thread_id],
            )?;
        }
        {
            let mut upsert = tx.prepare(
                "INSERT INTO conversation_members(account_id,thread_id,kind,source_id,name)
                 VALUES(?1,?2,'group',?3,?4)
                 ON CONFLICT(account_id,thread_id,kind,source_id) DO UPDATE SET name=excluded.name
                 WHERE excluded.name<>'' AND excluded.name<>conversation_members.name",
            )?;
            for row in &snapshot.members {
                upsert.execute(params![
                    account,
                    snapshot.thread_id,
                    row.source_id,
                    row.name.trim()
                ])?;
            }
        }
        if snapshot.complete {
            let obsolete = {
                let mut query = tx.prepare(
                    "SELECT source_id FROM conversation_members WHERE account_id=?1 AND thread_id=?2 AND kind='group'",
                )?;
                query
                    .query_map(params![account, snapshot.thread_id], |row| {
                        row.get::<_, String>(0)
                    })?
                    .filter_map(|row| match row {
                        Ok(id) if ids.contains(id.as_str()) => None,
                        row => Some(row),
                    })
                    .collect::<Result<Vec<_>, _>>()?
            };
            for id in obsolete {
                tx.execute("DELETE FROM conversation_members WHERE account_id=?1 AND thread_id=?2 AND kind='group' AND source_id=?3",
                    params![account,snapshot.thread_id,id])?;
            }
        }
        tx.commit()?;
        Ok(())
    }
    pub(crate) fn ingest_member_updates(
        &mut self,
        account: &str,
        platform: Platform,
        rows: &[MemberUpdate],
    ) -> Result<(), CoreError> {
        let valid_text = |value: &str| value.len() <= 1024 && !value.chars().any(char::is_control);
        if !matches!(self.directory_account(account)?, (p, true) if p == platform)
            || rows.len() > 100
            || rows.iter().any(|row| {
                !valid_member_thread(&row.thread_id, &row.kind, &platform)
                    || !valid_source_id(&row.source_id)
                    || !["user", "group"].contains(&row.kind.as_str())
                    || !valid_text(&row.name)
                    || row
                        .nickname
                        .as_deref()
                        .is_some_and(|name| platform != Platform::Messenger || !valid_text(name))
            })
        {
            return Err(CoreError::Protocol);
        }
        let tx = self.connection.transaction()?;
        for row in rows {
            if row.removed {
                tx.execute("DELETE FROM conversation_members WHERE account_id=?1 AND thread_id=?2 AND kind=?3 AND source_id=?4",
                    params![account,row.thread_id,row.kind,row.source_id])?;
            } else {
                tx.execute(
                    "INSERT INTO conversation_members(account_id,thread_id,kind,source_id,name,nickname,search_nickname)
                     VALUES(?1,?2,?3,?4,?5,?6,?7)
                     ON CONFLICT(account_id,thread_id,kind,source_id) DO UPDATE SET
                      name=coalesce(nullif(excluded.name,''),conversation_members.name),
                      nickname=coalesce(excluded.nickname,conversation_members.nickname),
                      search_nickname=coalesce(excluded.search_nickname,conversation_members.search_nickname)
                     WHERE (excluded.name<>'' AND excluded.name<>conversation_members.name)
                       OR (excluded.nickname IS NOT NULL AND excluded.nickname IS NOT conversation_members.nickname)",
                    params![account,row.thread_id,row.kind,row.source_id,row.name.trim(),row.nickname.as_deref().map(str::trim),row.nickname.as_deref().map(|name| name.trim().to_lowercase())],
                )?;
            }
        }
        tx.commit()?;
        Ok(())
    }

    pub(crate) fn conversation_members(
        &self,
        id: &str,
    ) -> Result<Vec<ConversationMember>, CoreError> {
        let mut query = self.connection.prepare(
            "SELECT member.source_id,
                    coalesce(nullif(member.nickname,''),alias.alias,nullif(member.name,''),
                             nullif(contact.profile_name,''),nullif(contact.display_name,''),'Thành viên') AS name,
                    coalesce(nullif(member.name,''),nullif(contact.profile_name,''),contact.display_name,''),
                    CASE WHEN contact.present=1 THEN contact.id END, member.source_id=a.source_id
             FROM conversations c JOIN accounts a ON a.id=c.account_id
             JOIN conversation_members member ON member.account_id=c.account_id
                  AND member.thread_id=c.source_id AND member.kind=c.kind
             LEFT JOIN zalo_aliases alias ON alias.account_id=member.account_id AND alias.source_id=member.source_id
             LEFT JOIN contacts contact ON contact.account_id=member.account_id AND contact.source_id=member.source_id
             WHERE c.id=?1 AND c.fixture=0 ORDER BY name,member.source_id LIMIT 2000",
        )?;
        Ok(query
            .query_map([id], |row| {
                Ok(ConversationMember {
                    source_id: row.get(0)?,
                    name: row.get(1)?,
                    profile_name: row.get(2)?,
                    contact_id: row.get(3)?,
                    is_self: row.get(4)?,
                })
            })?
            .collect::<Result<_, _>>()?)
    }
    pub(crate) fn replace_zalo_aliases(
        &mut self,
        account: &str,
        rows: &[ZaloAlias],
    ) -> Result<(), CoreError> {
        if !matches!(self.directory_account(account)?, (Platform::Zalo, true)) {
            return Err(CoreError::Protocol);
        }
        let mut seen = HashSet::new();
        if rows.len() > 2000
            || rows.iter().any(|row| {
                row.source_id.is_empty()
                    || row.source_id.len() > 32
                    || row.source_id.starts_with('0')
                    || !row.source_id.bytes().all(|byte| byte.is_ascii_digit())
                    || !seen.insert(&row.source_id)
                    || row.alias.trim().is_empty()
                    || row.alias.len() > 1024
                    || row.alias.chars().any(char::is_control)
            })
        {
            return Err(CoreError::Protocol);
        }
        let tx = self.connection.transaction()?;
        {
            let mut upsert = tx.prepare(
                "INSERT INTO zalo_aliases(account_id,source_id,alias,search_alias) VALUES(?1,?2,?3,?4)
                 ON CONFLICT(account_id,source_id) DO UPDATE SET alias=excluded.alias,search_alias=excluded.search_alias
                 WHERE zalo_aliases.alias<>excluded.alias",
            )?;
            for row in rows {
                let name = row.alias.trim();
                upsert.execute(params![account, row.source_id, name, name.to_lowercase()])?;
            }
        }
        let obsolete = {
            let mut query = tx.prepare("SELECT source_id FROM zalo_aliases WHERE account_id=?1")?;
            query
                .query_map([account], |row| row.get::<_, String>(0))?
                .filter_map(|row| match row {
                    Ok(id) if seen.contains(&id) => None,
                    row => Some(row),
                })
                .collect::<Result<Vec<_>, _>>()?
        };
        for id in obsolete {
            tx.execute(
                "DELETE FROM zalo_aliases WHERE account_id=?1 AND source_id=?2",
                params![account, id],
            )?;
        }
        tx.commit()?;
        Ok(())
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::database::LiveMessage;

    #[test]
    fn zalo_partial_roster_keeps_cached_members_until_complete_snapshot() {
        let root = tempfile::tempdir().unwrap();
        let mut db = Database::open(&root.path().join("inbox.sqlite3")).unwrap();
        let account = db.provider_account("zalo", "100", "Zalo").unwrap();
        let roster = |complete, ids: &[&str]| ZaloMemberSnapshot {
            thread_id: "300".into(),
            complete,
            total_member: None,
            members: ids
                .iter()
                .map(|id| ZaloMember {
                    source_id: (*id).into(),
                    name: String::new(),
                })
                .collect(),
        };
        let count = |db: &Database| {
            db.connection.query_row(
            "SELECT count(*) FROM conversation_members WHERE account_id=?1 AND thread_id='300'",
            [&account], |row| row.get::<_,i64>(0),
        ).unwrap()
        };
        db.ingest_zalo_member_snapshot(&account, &roster(true, &["11", "22"]))
            .unwrap();
        db.ingest_zalo_member_snapshot(&account, &roster(false, &["33"]))
            .unwrap();
        assert_eq!(count(&db), 3);
        assert!(
            db.ingest_zalo_member_snapshot(&account, &roster(true, &["11", "11"]))
                .is_err()
        );
        assert_eq!(count(&db), 3);
        db.ingest_zalo_member_snapshot(&account, &roster(true, &["22", "33"]))
            .unwrap();
        assert_eq!(count(&db), 2);
        assert_eq!(
            db.connection
                .query_row(
                    "SELECT count(*) FROM conversation_members WHERE source_id='11'",
                    [],
                    |r| r.get::<_, i64>(0)
                )
                .unwrap(),
            0
        );
    }

    #[test]
    fn messenger_nicknames_are_scoped_by_thread_and_do_not_replace_group_titles() {
        let root = tempfile::tempdir().unwrap();
        let mut db = Database::open(&root.path().join("inbox.sqlite3")).unwrap();
        let account = db
            .provider_account("messenger", "100", "Messenger")
            .unwrap();
        for (thread, kind) in [
            ("200", "user"),
            ("300", "group"),
            ("400", "group"),
            ("300@g.us", "group"),
        ] {
            db.ingest_live(
                &account,
                &uuid::Uuid::new_v4().to_string(),
                &[LiveMessage {
                    thread_id: thread.into(),
                    source_id: "message".into(),
                    kind: kind.into(),
                    title: "Original title".into(),
                    body: "Original body".into(),
                    content_type: "text".into(),
                    source_time: 100,
                    self_sent: false,
                    historical: true,
                    sender_name: "Original author".into(),
                }],
            )
            .unwrap();
        }
        db.connection
            .execute("UPDATE messages SET sender_source='200'", [])
            .unwrap();
        let row = |thread: &str, kind: &str, name: Option<&str>, removed: bool| MemberUpdate {
            thread_id: thread.into(),
            kind: kind.into(),
            source_id: "200".into(),
            name: "Profile name".into(),
            nickname: name.map(str::to_owned),
            removed,
        };
        db.ingest_member_updates(
            &account,
            Platform::Messenger,
            &[
                row("200", "user", Some("Private nickname"), false),
                row("300", "group", Some("Group nickname"), false),
                row("300", "group", None, false),
            ],
        )
        .unwrap();
        let source_to_chat = |source: &str| -> String {
            db.connection
                .query_row(
                    "SELECT id FROM conversations WHERE account_id=?1 AND source_id=?2",
                    params![account, source],
                    |r| r.get(0),
                )
                .unwrap()
        };
        let direct = source_to_chat("200");
        let group = source_to_chat("300");
        let other = source_to_chat("400");
        let encrypted = source_to_chat("300@g.us");
        let snapshot = db.snapshot().unwrap();
        let private = snapshot
            .conversations
            .iter()
            .find(|chat| chat.id == direct)
            .unwrap();
        assert_eq!(private.title, "Private nickname");
        assert_eq!(private.original_title.as_deref(), Some("Original title"));
        assert!(
            snapshot
                .conversations
                .iter()
                .filter(|chat| chat.kind == "group")
                .all(|chat| chat.title == "Original title")
        );
        assert_eq!(
            db.messages(&group).unwrap()[0].sender_name,
            "Group nickname"
        );
        assert_eq!(
            db.messages(&other).unwrap()[0].sender_name,
            "Original author"
        );
        assert_eq!(
            db.messages(&encrypted).unwrap()[0].sender_name,
            "Original author"
        );
        db.ingest_member_updates(
            &account,
            Platform::Messenger,
            &[row("300@g.us", "group", Some("Encrypted only"), false)],
        )
        .unwrap();
        db.connection
            .execute(
                "UPDATE messages SET sender_source='200@msgr' WHERE conversation_id=?1",
                [&encrypted],
            )
            .unwrap();
        assert_eq!(
            db.messages(&encrypted).unwrap()[0].sender_name,
            "Encrypted only"
        );
        assert_eq!(
            db.messages(&group).unwrap()[0].sender_name,
            "Group nickname"
        );
        db.ingest_member_updates(
            &account,
            Platform::Messenger,
            &[row("300@g.us", "group", Some(""), false)],
        )
        .unwrap();
        assert_eq!(
            db.messages(&encrypted).unwrap()[0].sender_name,
            "Original author"
        );
        assert_eq!(
            db.conversation_members(&group).unwrap()[0].profile_name,
            "Profile name"
        );
        db.ingest_member_updates(
            &account,
            Platform::Messenger,
            &[row("300", "group", None, true)],
        )
        .unwrap();
        assert!(db.conversation_members(&group).unwrap().is_empty());
        assert_eq!(
            db.messages(&group).unwrap()[0].sender_name,
            "Original author"
        );
    }

    #[test]
    fn aliases_follow_account_and_sender_identity_without_rewriting_messages() {
        let root = tempfile::tempdir().unwrap();
        let mut db = Database::open(&root.path().join("inbox.sqlite3")).unwrap();
        let zalo = db.provider_account("zalo", "100", "Zalo").unwrap();
        let messenger = db
            .provider_account("messenger", "100", "Messenger")
            .unwrap();
        for (account, kind) in [(&zalo, "user"), (&zalo, "group"), (&messenger, "user")] {
            db.ingest_live(
                account,
                &uuid::Uuid::new_v4().to_string(),
                &[LiveMessage {
                    thread_id: "200".into(),
                    source_id: "message".into(),
                    kind: kind.into(),
                    title: format!("Original {kind}"),
                    body: "Nội dung gốc 😀".into(),
                    content_type: "text".into(),
                    source_time: 100,
                    self_sent: false,
                    historical: true,
                    sender_name: "Original author".into(),
                }],
            )
            .unwrap();
        }
        db.connection
            .execute("UPDATE messages SET sender_source='200'", [])
            .unwrap();
        db.connection.execute(
            "INSERT INTO contacts(id,account_id,source_id,display_name,profile_name,search_name,present)
             VALUES(?1,?2,'200','Original contact','Original profile','original contact original profile',1)",
            params![uuid::Uuid::new_v4().to_string(),zalo],
        ).unwrap();
        let rows = [ZaloAlias {
            source_id: "200".into(),
            alias: "Biệt Danh".into(),
        }];
        assert!(db.replace_zalo_aliases(&messenger, &rows).is_err());
        db.replace_zalo_aliases(&zalo, &rows).unwrap();
        assert_eq!(
            serde_json::to_value(db.contact_page(&zalo, "BIỆT DANH", 0).unwrap()).unwrap()["total"],
            1
        );
        assert_eq!(
            serde_json::to_value(db.contact_page(&zalo, "original profile", 0).unwrap()).unwrap()["total"],
            1
        );
        for chat in db.snapshot().unwrap().conversations {
            let is_zalo = matches!(chat.platform, Platform::Zalo);
            assert_eq!(
                chat.title,
                if is_zalo && chat.kind == "user" {
                    "Biệt Danh".into()
                } else {
                    format!("Original {}", chat.kind)
                }
            );
            let rows = db.messages(&chat.id).unwrap();
            assert_eq!(rows[0].body, "Nội dung gốc 😀");
            assert_eq!(
                rows[0].sender_name,
                if is_zalo {
                    "Biệt Danh"
                } else {
                    "Original author"
                }
            );
        }
        db.replace_zalo_aliases(&zalo, &[]).unwrap();
        assert!(
            db.snapshot()
                .unwrap()
                .conversations
                .iter()
                .all(|chat| chat.title.starts_with("Original"))
        );
        let original: i64 = db
            .connection
            .query_row(
                "SELECT count(*) FROM messages WHERE sender_name='Original author'",
                [],
                |r| r.get(0),
            )
            .unwrap();
        assert_eq!(original, 3);
    }
}
