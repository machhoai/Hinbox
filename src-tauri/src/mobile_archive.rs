use crate::{
    AppState,
    error::{AppError, CoreError},
};
use rusqlite::{Connection, params};
use serde_json::{Value, json};

// Source IDs and protected media descriptors never cross this read-only API.
fn page(db: &Connection, thread: Option<&str>, offset: u32) -> Result<Value, CoreError> {
    if offset > 200_000
        || thread.is_some_and(|t| t.len() != 64 || !t.bytes().all(|b| b.is_ascii_hexdigit()))
    {
        return Err(CoreError::Invalid);
    }
    if let Some(thread) = thread {
        let mut stmt=db.prepare("SELECT m.id,m.source_time,m.self_sent,m.sender_name,m.body,m.content_type,m.reason,m.media_metadata FROM mobile_archive_messages m JOIN mobile_archive_threads t ON t.id=m.thread_id JOIN session_references s ON s.account_id=t.account_id WHERE s.vault_key='zalo-primary' AND t.id=?1 ORDER BY m.source_time DESC,m.id DESC LIMIT 101 OFFSET ?2")?;
        let rows=stmt.query_map(params![thread,offset],|r|Ok(json!({"id":r.get::<_,String>(0)?,"time":r.get::<_,i64>(1)?,"selfSent":r.get::<_,bool>(2)?,"sender":r.get::<_,String>(3)?,"body":r.get::<_,String>(4)?,"type":r.get::<_,String>(5)?,"reason":r.get::<_,String>(6)?,"media":serde_json::from_str::<Value>(&r.get::<_,String>(7)?).unwrap_or(json!([]))})))?.collect::<Result<Vec<_>,_>>()?;
        let more = rows.len() > 100;
        return Ok(json!({"items":rows.into_iter().take(100).collect::<Vec<_>>(),"hasMore":more}));
    }
    let mut stmt=db.prepare("SELECT t.id,t.kind,COUNT(m.id),MAX(m.source_time) FROM mobile_archive_threads t JOIN session_references s ON s.account_id=t.account_id JOIN mobile_archive_messages m ON m.thread_id=t.id WHERE s.vault_key='zalo-primary' GROUP BY t.id ORDER BY MAX(m.source_time) DESC,t.id LIMIT 51 OFFSET ?1")?;
    let rows=stmt.query_map([offset],|r|Ok(json!({"id":r.get::<_,String>(0)?,"kind":r.get::<_,String>(1)?,"count":r.get::<_,i64>(2)?,"time":r.get::<_,i64>(3)?})))?.collect::<Result<Vec<_>,_>>()?;
    let more = rows.len() > 50;
    Ok(json!({"items":rows.into_iter().take(50).collect::<Vec<_>>(),"hasMore":more}))
}
#[tauri::command]
pub fn get_mobile_archive(
    version: u8,
    thread_id: Option<String>,
    offset: u32,
    state: tauri::State<'_, AppState>,
) -> Result<Value, AppError> {
    crate::domain::check_version(version)?;
    Ok(page(
        &state.db.lock().map_err(|_| CoreError::Storage)?.connection,
        thread_id.as_deref(),
        offset,
    )?)
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn read_api_scopes_primary_account_and_keeps_private_fields_hidden() {
        let dir = tempfile::tempdir().unwrap();
        let db = crate::database::Database::open(&dir.path().join("inbox.sqlite3")).unwrap();
        db.connection.execute_batch("INSERT INTO accounts(id,platform,source_id,display_name)VALUES('a','zalo','own','A'),('b','zalo','other','B'); INSERT INTO session_references(account_id,vault_key)VALUES('a','zalo-primary');").unwrap();
        for (id, account) in [("a".repeat(64), "a"), ("b".repeat(64), "b")] {
            db.connection.execute("INSERT INTO mobile_archive_threads(id,account_id,kind,source_thread)VALUES(?1,?2,'user','private-source')",params![id,account]).unwrap();
            db.connection.execute("INSERT INTO mobile_archive_messages(id,thread_id,source_id,source_time,self_sent,sender_source,sender_name,body,content_type,reason)VALUES(?1,?2,'private-source',1,0,'private-sender','Unknown','fixture','text','unmapped_conversation')",params![account,id]).unwrap();
        }
        let threads = page(&db.connection, None, 0).unwrap();
        assert_eq!(threads["items"].as_array().unwrap().len(), 1);
        let private = page(&db.connection, Some(&"b".repeat(64)), 0).unwrap();
        assert_eq!(private["items"], json!([]));
        let messages = page(&db.connection, Some(&"a".repeat(64)), 0).unwrap();
        assert!(!messages.to_string().contains("private-source"));
        assert!(!messages.to_string().contains("private-sender"));
        assert!(page(&db.connection, Some("bad"), 0).is_err());
    }
}
