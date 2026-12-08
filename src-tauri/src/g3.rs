use crate::{
    AppState,
    domain::check_version,
    error::{AppError, CoreError},
    media_store::MediaFile,
    rich::{Capabilities, OperationInput, OperationView},
};
use base64::Engine;
use serde_json::json;
use tauri::Manager;
use tauri_plugin_dialog::DialogExt;

#[tauri::command]
pub fn read_conversation(
    version: u8,
    conversation_id: String,
    through_message_id: String,
    state: tauri::State<'_, AppState>,
) -> Result<(), AppError> {
    check_version(version)?;
    state
        .db
        .lock()
        .map_err(|_| CoreError::Storage)?
        .read_through(&conversation_id, &through_message_id)?;
    Ok(())
}
#[tauri::command]
pub fn g3_visible_media(
    version: u8,
    conversation_id: Option<String>,
    attachment_ids: Vec<String>,
    state: tauri::State<'_, AppState>,
) -> Result<(), AppError> {
    check_version(version)?;
    state
        .db
        .lock()
        .map_err(|_| CoreError::Storage)?
        .set_visible_media(conversation_id, attachment_ids)?;
    state.live.wake_downloads();
    state.messenger.wake_downloads();
    Ok(())
}
#[tauri::command]
pub fn g3_attachment(
    version: u8,
    attachment_id: String,
    state: tauri::State<'_, AppState>,
) -> Result<crate::rich::AttachmentView, AppError> {
    check_version(version)?;
    let db = state.db.lock().map_err(|_| CoreError::Storage)?;
    db.connection
        .query_row(
            "SELECT id,filename,kind,mime,size,state,cache_key,(SELECT error_code FROM operations WHERE target_id=attachments.id AND operation='download' ORDER BY created_at DESC,id DESC LIMIT 1) FROM attachments WHERE id=?1",
            [attachment_id],
            |r| {
                Ok(crate::rich::AttachmentView {
                    preview: None,
                    id: r.get(0)?,
                    name: r.get(1)?,
                    kind: r.get(2)?,
                    mime: r.get(3)?,
                    size: r.get(4)?,
                    state: r.get(5)?,
                    file_id: r.get(6)?,
                    error_code:r.get(7)?,
                })
            },
        )
        .map_err(Into::into)
}
#[tauri::command]
pub fn g3_set_retention(
    version: u8,
    days: i64,
    state: tauri::State<'_, AppState>,
) -> Result<(), AppError> {
    check_version(version)?;
    state
        .db
        .lock()
        .map_err(|_| CoreError::Storage)?
        .set_retention_days(days)?;
    Ok(())
}
#[tauri::command]
pub async fn g3_open_message_link(
    version: u8,
    message_id: String,
    index: usize,
    state: tauri::State<'_, AppState>,
) -> Result<(), AppError> {
    check_version(version)?;
    let url = state
        .db
        .lock()
        .map_err(|_| CoreError::Storage)?
        .message_link(&message_id, index)?;
    #[cfg(windows)]
    {
        use windows::{
            Win32::UI::{Shell::ShellExecuteW, WindowsAndMessaging::SW_SHOWNORMAL},
            core::{HSTRING, PCWSTR, w},
        };
        let url = HSTRING::from(url.as_str());
        // The URL was loaded from this message and validated as HTTP(S).
        let result = unsafe {
            ShellExecuteW(
                None,
                w!("open"),
                &url,
                PCWSTR::null(),
                PCWSTR::null(),
                SW_SHOWNORMAL,
            )
        };
        if result.0 as isize <= 32 {
            return Err(CoreError::Storage.into());
        }
        Ok(())
    }
    #[cfg(not(windows))]
    {
        let _ = url;
        Err(CoreError::Invalid.into())
    }
}

#[tauri::command]
pub async fn g3_reveal(
    version: u8,
    attachment_id: String,
    state: tauri::State<'_, AppState>,
) -> Result<(), AppError> {
    check_version(version)?;
    let path = {
        let db = state.db.lock().map_err(|_| CoreError::Storage)?;
        use rusqlite::OptionalExtension;
        let exported: Option<String> = db
            .connection
            .query_row(
                "SELECT path FROM attachment_exports WHERE attachment_id=?1",
                [&attachment_id],
                |r| r.get(0),
            )
            .optional()?;
        if let Some(path) = exported.filter(|p| std::path::Path::new(p).is_file()) {
            std::path::PathBuf::from(path)
        } else {
            let id: String = db.connection.query_row(
                "SELECT cache_key FROM attachments WHERE id=?1 AND state='ready'",
                [&attachment_id],
                |r| r.get(0),
            )?;
            let store = db.media_store.as_ref().ok_or(CoreError::Storage)?;
            store.verify(&db, &id)?;
            store.path(&id)?
        }
    };
    #[cfg(windows)]
    {
        tokio::process::Command::new("explorer.exe")
            .arg(format!("/select,{}", path.to_string_lossy()))
            .creation_flags(0x08000000)
            .spawn()
            .map_err(CoreError::from)?;
    }
    #[cfg(not(windows))]
    {
        let _ = path;
        return Err(CoreError::Invalid.into());
    }
    Ok(())
}

#[tauri::command]
pub async fn g3_pick_media(
    version: u8,
    images_only: Option<bool>,
    app: tauri::AppHandle,
    state: tauri::State<'_, AppState>,
) -> Result<Vec<MediaFile>, AppError> {
    check_version(version)?;
    let paths = tauri::async_runtime::spawn_blocking(move || {
        let dialog = app.dialog().file().set_title("Chọn tệp gửi");
        let dialog = if images_only.unwrap_or(false) {
            dialog.add_filter("Hình ảnh", &["jpg", "jpeg", "png", "webp", "gif"])
        } else {
            dialog
        };
        dialog.blocking_pick_files()
    })
    .await
    .map_err(|_| CoreError::Storage)?;
    let Some(paths) = paths else {
        return Ok(vec![]);
    };
    if paths.len() > 10 {
        return Err(CoreError::Invalid.into());
    }
    let mut db = state.db.lock().map_err(|_| CoreError::Storage)?;
    let store = db.media_store.clone().ok_or(CoreError::Storage)?;
    let mut result = Vec::new();
    for path in paths {
        result.push(store.import(&mut db, &path.into_path().map_err(|_| CoreError::Invalid)?)?);
    }
    Ok(result)
}
fn blob_name(mime: &str, thumbnail: bool, encoded_len: usize) -> Result<&'static str, CoreError> {
    let max_encoded = if mime == "image/gif" {
        (crate::media_store::MAX_BYTES as usize).div_ceil(3) * 4
    } else {
        12 * 1024 * 1024
    };
    if encoded_len > max_encoded {
        return Err(CoreError::Invalid);
    }
    match (mime, thumbnail) {
        ("audio/mp4", false) => Ok("Tin-thoai.m4a"),
        ("audio/webm", false) => Ok("Tin-thoai.webm"),
        ("audio/ogg", false) => Ok("Tin-thoai.ogg"),
        ("image/gif", false) => Ok("GIPHY.gif"),
        ("image/jpeg", true) => Ok("Thumbnail.jpg"),
        ("image/png", true) => Ok("Thumbnail.png"),
        _ => Err(CoreError::Invalid),
    }
}

#[cfg(test)]
mod blob_tests {
    use super::blob_name;

    #[test]
    fn accepts_gif_uploads_without_changing_audio_or_thumbnail_rules() {
        let max = (crate::media_store::MAX_BYTES as usize).div_ceil(3) * 4;
        assert_eq!(blob_name("image/gif", false, max).unwrap(), "GIPHY.gif");
        assert!(blob_name("image/gif", false, max + 1).is_err());
        assert!(blob_name("image/gif", true, 100).is_err());
        assert!(blob_name("image/jpeg", false, 100).is_err());
        assert!(blob_name("image/png", true, 100).is_ok());
        assert!(blob_name("audio/webm", false, 100).is_ok());
        assert!(blob_name("audio/webm", true, 100).is_err());
        assert!(blob_name("text/html", false, 100).is_err());
    }
}

#[tauri::command]
pub fn g3_stage_blob(
    version: u8,
    data: String,
    mime: String,
    thumbnail: bool,
    state: tauri::State<'_, AppState>,
) -> Result<MediaFile, AppError> {
    check_version(version)?;
    let name = blob_name(&mime, thumbnail, data.len())?;
    let bytes = base64::engine::general_purpose::STANDARD
        .decode(data)
        .map_err(|_| CoreError::Invalid)?;
    if thumbnail && bytes.len() > 512 * 1024 {
        return Err(CoreError::Invalid.into());
    }
    let mut db = state.db.lock().map_err(|_| CoreError::Storage)?;
    let store = db.media_store.clone().ok_or(CoreError::Storage)?;
    let mut file = store.stage(
        &mut db,
        name,
        &bytes,
        if thumbnail { "thumbnail" } else { "upload" },
    )?;
    if !thumbnail
        && ["audio", "video"].contains(&file.kind.as_str())
        && (file.mime.contains("mp4") || file.mime.contains("webm") || file.mime.contains("ogg"))
    {
        file.kind = "audio".into();
        file.mime = mime.clone();
        db.connection.execute(
            "UPDATE media_files SET kind=?2,mime=?3 WHERE id=?1",
            rusqlite::params![file.id, file.kind, file.mime],
        )?;
    }
    if (thumbnail && file.kind != "image")
        || (!thumbnail && mime == "image/gif" && file.mime != "image/gif")
        || (!thumbnail && mime != "image/gif" && file.kind != "audio")
    {
        return Err(CoreError::Invalid.into());
    }
    Ok(file)
}
#[tauri::command]
pub fn g3_capabilities(
    version: u8,
    conversation_id: String,
    state: tauri::State<'_, AppState>,
) -> Result<Capabilities, AppError> {
    check_version(version)?;
    state
        .db
        .lock()
        .map_err(|_| CoreError::Storage)?
        .capabilities(&conversation_id)
        .map_err(Into::into)
}
#[tauri::command]
pub fn g3_queue(
    input: OperationInput,
    styles: Option<Vec<crate::zalo_styles::ZaloStyle>>,
    state: tauri::State<'_, AppState>,
) -> Result<String, AppError> {
    let id = state
        .db
        .lock()
        .map_err(|_| CoreError::Storage)?
        .queue_operation_with_styles(&input, &styles.unwrap_or_default())?;
    if input.operation == "download" {
        state.live.wake_downloads();
        state.messenger.wake_downloads();
    }
    Ok(id)
}
#[tauri::command]
pub fn g3_operations(
    version: u8,
    conversation_id: String,
    state: tauri::State<'_, AppState>,
) -> Result<Vec<OperationView>, AppError> {
    check_version(version)?;
    state
        .db
        .lock()
        .map_err(|_| CoreError::Storage)?
        .operations(&conversation_id)
        .map_err(Into::into)
}
#[tauri::command]
pub async fn g3_cancel(
    version: u8,
    id: String,
    state: tauri::State<'_, AppState>,
) -> Result<(), AppError> {
    check_version(version)?;
    let (sending, platform) = {
        let db = state.db.lock().map_err(|_| CoreError::Storage)?;
        let platform:String=db.connection.query_row("SELECT a.platform FROM operations o JOIN conversations c ON c.id=o.conversation_id JOIN accounts a ON a.id=c.account_id WHERE o.id=?1",[&id],|r|r.get(0))?;
        (db.cancel_operation(&id)?, platform)
    };
    if sending {
        let manager = if platform == "messenger" {
            &state.messenger
        } else {
            &state.live
        };
        manager
            .submit(json!({"version":2,"kind":"cancel_operation","operationId":id}))
            .await?;
    }
    Ok(())
}
#[tauri::command]
pub async fn g3_export(
    version: u8,
    attachment_id: String,
    app: tauri::AppHandle,
    state: tauri::State<'_, AppState>,
) -> Result<bool, AppError> {
    check_version(version)?;
    let (store, file) = {
        let db = state.db.lock().map_err(|_| CoreError::Storage)?;
        let id: String = db.connection.query_row(
            "SELECT cache_key FROM attachments WHERE id=?1 AND state='ready'",
            [&attachment_id],
            |r| r.get(0),
        )?;
        let store = db.media_store.clone().ok_or(CoreError::Storage)?;
        let file = store.verify(&db, &id)?;
        (store, file)
    };
    let name = file.name.clone();
    let destination = tauri::async_runtime::spawn_blocking(move || {
        app.dialog()
            .file()
            .set_title("Lưu tệp · không tự mở sau khi lưu")
            .set_file_name(name)
            .blocking_save_file()
    })
    .await
    .map_err(|_| CoreError::Storage)?;
    let Some(destination) = destination else {
        return Ok(false);
    };
    let destination = destination.into_path().map_err(|_| CoreError::Invalid)?;
    std::fs::copy(store.path(&file.id)?, &destination).map_err(CoreError::from)?;
    state.db.lock().map_err(|_|CoreError::Storage)?.connection.execute("INSERT INTO attachment_exports VALUES(?1,?2) ON CONFLICT(attachment_id) DO UPDATE SET path=excluded.path",rusqlite::params![attachment_id,destination.to_string_lossy()])?;
    Ok(true)
}
#[tauri::command]
pub fn g3_cache_status(
    version: u8,
    state: tauri::State<'_, AppState>,
) -> Result<serde_json::Value, AppError> {
    check_version(version)?;
    let db = state.db.lock().map_err(|_| CoreError::Storage)?;
    let (count, bytes): (i64, i64) = db.connection.query_row(
        "SELECT count(*),coalesce(sum(size),0) FROM media_files",
        [],
        |r| Ok((r.get(0)?, r.get(1)?)),
    )?;
    Ok(
        json!({"fileCount":count,"bytes":bytes,"quota":null,"freeBytes":db.media_store.as_ref().and_then(|s|s.free_bytes()),"ttlSeconds":db.retention_days()?*86400}),
    )
}
#[tauri::command]
pub fn g3_clear_cache(version: u8, state: tauri::State<'_, AppState>) -> Result<u64, AppError> {
    check_version(version)?;
    let mut db = state.db.lock().map_err(|_| CoreError::Storage)?;
    let store = db.media_store.clone().ok_or(CoreError::Storage)?;
    store.cleanup(&mut db, true).map_err(Into::into)
}
#[tauri::command]
pub fn g3_stage_fixture(
    version: u8,
    fixture: String,
    state: tauri::State<'_, AppState>,
) -> Result<MediaFile, AppError> {
    check_version(version)?;
    if !cfg!(debug_assertions) {
        return Err(CoreError::Invalid.into());
    }
    let filename = match fixture.as_str() {
        "image" => "image.png",
        "file" => "file.txt",
        "document" => "document.pdf",
        "video" => "video.mp4",
        "audio" => "audio.m4a",
        _ => return Err(CoreError::Invalid.into()),
    };
    let source = std::path::Path::new(env!("CARGO_MANIFEST_DIR"))
        .join("../.g0/media/fixtures")
        .join(filename);
    let mut db = state.db.lock().map_err(|_| CoreError::Storage)?;
    let store = db.media_store.clone().ok_or(CoreError::Storage)?;
    store.import(&mut db, &source).map_err(Into::into)
}

pub fn asset(
    context: tauri::UriSchemeContext<'_, tauri::Wry>,
    request: tauri::http::Request<Vec<u8>>,
    responder: tauri::UriSchemeResponder,
) {
    use crate::media_store::{MediaStore, valid_id};
    fn not_found() -> tauri::http::Response<Vec<u8>> {
        tauri::http::Response::builder()
            .status(404)
            .header("Cache-Control", "no-store")
            .body(vec![])
            .unwrap()
    }
    let path = request.uri().path().trim_start_matches('/');
    let (id, attachment) = match path.split_once("/thumbnail/") {
        Some((id, attachment)) if valid_id(attachment) => (id, Some(attachment.to_owned())),
        _ => (path, None),
    };
    if !valid_id(id) || context.webview_label() != "main" {
        responder.respond(not_found());
        return;
    }
    let id = id.to_owned();
    let db = context.app_handle().state::<AppState>().db.clone();
    tauri::async_runtime::spawn(async move {
        static THUMBNAILS: tokio::sync::Semaphore = tokio::sync::Semaphore::const_new(2);
        let _permit = if attachment.is_some() {
            Some(THUMBNAILS.acquire().await.expect("semaphore stays open"))
        } else {
            None
        };
        let result = tauri::async_runtime::spawn_blocking(move || {
            if let Some(attachment) = attachment {
                return MediaStore::thumbnail_response(&db, &id, &attachment);
            }
            let media = {
                let db = db.lock().map_err(|_| CoreError::Storage)?;
                let store = db.media_store.as_ref().ok_or(CoreError::Storage)?;
                store.prepare_read(&db, &id)?
            };
            let range = request.headers().get("Range").and_then(|v| v.to_str().ok());
            media.response(range)
        })
        .await;
        responder.respond(result.ok().and_then(Result::ok).unwrap_or_else(not_found));
    });
}
