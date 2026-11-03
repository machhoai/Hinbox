mod database;
mod domain;
mod error;
mod live;
mod notifications;
mod outbox;
mod supervisor;
mod vault;

use database::Database;
use domain::*;
use error::{AppError, CoreError};
use std::sync::{Arc, Mutex};
use tauri::Manager;
use vault::Vault;
struct AppState {
    db: Arc<Mutex<Database>>,
    vault: Arc<Mutex<Vault>>,
    live: live::LiveManager,
    messenger: live::LiveManager,
    notifications: notifications::Notifications,
}

#[tauri::command]
fn set_notifications(
    version: u8,
    enabled: bool,
    state: tauri::State<'_, AppState>,
) -> Result<(), AppError> {
    check_version(version)?;
    state.notifications.set(enabled).map_err(Into::into)
}
#[tauri::command]
fn get_notifications(version: u8, state: tauri::State<'_, AppState>) -> Result<bool, AppError> {
    check_version(version)?;
    Ok(state
        .notifications
        .enabled
        .load(std::sync::atomic::Ordering::Relaxed))
}
#[tauri::command]
fn queue_text(
    input: DraftInput,
    client_id: String,
    state: tauri::State<'_, AppState>,
) -> Result<String, AppError> {
    state
        .db
        .lock()
        .map_err(|_| CoreError::Storage)?
        .queue_text(input, &client_id)
        .map_err(Into::into)
}
#[tauri::command]
fn get_outbox(
    version: u8,
    conversation_id: String,
    state: tauri::State<'_, AppState>,
) -> Result<Vec<outbox::OutboxItem>, AppError> {
    check_version(version)?;
    state
        .db
        .lock()
        .map_err(|_| CoreError::Storage)?
        .outbox(&conversation_id)
        .map_err(Into::into)
}
#[tauri::command]
fn get_messenger_connection(
    version: u8,
    state: tauri::State<'_, AppState>,
) -> Result<live::ConnectionView, AppError> {
    check_version(version)?;
    state.messenger.status(&state.vault).map_err(Into::into)
}
#[tauri::command]
async fn connect_messenger(
    version: u8,
    state: tauri::State<'_, AppState>,
) -> Result<live::ConnectionView, AppError> {
    check_version(version)?;
    let path =
        std::path::Path::new(env!("CARGO_MANIFEST_DIR")).join("../connectors/messenger/worker.mjs");
    state
        .messenger
        .start(&path, state.db.clone(), state.vault.clone())
        .await
        .map_err(Into::into)
}
#[tauri::command]
async fn disconnect_messenger(
    version: u8,
    forget: bool,
    state: tauri::State<'_, AppState>,
) -> Result<live::ConnectionView, AppError> {
    check_version(version)?;
    state
        .messenger
        .stop(forget, &state.vault)
        .await
        .map_err(Into::into)
}
#[tauri::command]
async fn restore_messenger_history(
    version: u8,
    pin: String,
    state: tauri::State<'_, AppState>,
) -> Result<(), AppError> {
    check_version(version)?;
    let pin = zeroize::Zeroizing::new(pin);
    if pin.len() != 6 || !pin.bytes().all(|b| b.is_ascii_digit()) {
        return Err(CoreError::Invalid.into());
    }
    state
        .messenger
        .submit(serde_json::json!({"version":2,"kind":"restore_history","pin":pin.as_str()}))
        .await
        .map_err(Into::into)
}
#[tauri::command]
async fn fetch_messenger_history(
    version: u8,
    conversation_id: String,
    before: i64,
    state: tauri::State<'_, AppState>,
) -> Result<(), AppError> {
    check_version(version)?;
    if before < 0 {
        return Err(CoreError::Invalid.into());
    }
    let (thread, before_id) = {
        let db = state.db.lock().map_err(|_| CoreError::Storage)?;
        (
            db.messenger_thread(&conversation_id)?,
            db.history_reference(&conversation_id, before)?,
        )
    };
    state
        .messenger
        .submit(serde_json::json!({"version":2,"kind":"history","threadId":thread,"before":before,"beforeId":before_id}))
        .await
        .map_err(Into::into)
}
#[tauri::command]
async fn test_connection_recovery(
    version: u8,
    platform: String,
    state: tauri::State<'_, AppState>,
) -> Result<(), AppError> {
    check_version(version)?;
    if !cfg!(debug_assertions) {
        return Err(CoreError::Invalid.into());
    }
    let manager = match platform.as_str() {
        "zalo" => &state.live,
        "messenger" => &state.messenger,
        _ => return Err(CoreError::Invalid.into()),
    };
    if manager.status(&state.vault)?.phase != "connected" {
        return Err(CoreError::Invalid.into());
    }
    manager
        .submit(serde_json::json!({"version":2,"kind":"network_test"}))
        .await
        .map_err(Into::into)
}
#[tauri::command]
fn get_connection(
    version: u8,
    state: tauri::State<'_, AppState>,
) -> Result<live::ConnectionView, AppError> {
    check_version(version)?;
    state.live.status(&state.vault).map_err(Into::into)
}
#[tauri::command]
async fn connect_zalo(
    version: u8,
    app: tauri::AppHandle,
    state: tauri::State<'_, AppState>,
) -> Result<live::ConnectionView, AppError> {
    check_version(version)?;
    let path = if cfg!(debug_assertions) {
        std::path::Path::new(env!("CARGO_MANIFEST_DIR")).join("../connectors/zalo/worker.mjs")
    } else {
        app.path()
            .resource_dir()
            .map_err(|_| CoreError::Connector)?
            .join("_up_/connectors/zalo/worker.mjs")
    };
    state
        .live
        .start(&path, state.db.clone(), state.vault.clone())
        .await
        .map_err(Into::into)
}
#[tauri::command]
async fn disconnect_zalo(
    version: u8,
    forget: bool,
    state: tauri::State<'_, AppState>,
) -> Result<live::ConnectionView, AppError> {
    check_version(version)?;
    state
        .live
        .stop(forget, &state.vault)
        .await
        .map_err(Into::into)
}

#[tauri::command]
fn get_snapshot(version: u8, state: tauri::State<'_, AppState>) -> Result<Snapshot, AppError> {
    check_version(version)?;
    state
        .db
        .lock()
        .map_err(|_| CoreError::Storage)?
        .snapshot()
        .map_err(Into::into)
}
#[tauri::command]
fn load_fixture(version: u8, state: tauri::State<'_, AppState>) -> Result<Snapshot, AppError> {
    check_version(version)?;
    let mut db = state.db.lock().map_err(|_| CoreError::Storage)?;
    db.seed_fixture()?;
    db.snapshot().map_err(Into::into)
}
#[tauri::command]
fn get_messages(
    version: u8,
    conversation_id: String,
    state: tauri::State<'_, AppState>,
) -> Result<Vec<Message>, AppError> {
    check_version(version)?;
    state
        .db
        .lock()
        .map_err(|_| CoreError::Storage)?
        .messages(&conversation_id)
        .map_err(Into::into)
}
#[tauri::command]
fn get_message_page(
    version: u8,
    conversation_id: String,
    before: Option<String>,
    state: tauri::State<'_, AppState>,
) -> Result<Vec<Message>, AppError> {
    check_version(version)?;
    state
        .db
        .lock()
        .map_err(|_| CoreError::Storage)?
        .message_page(&conversation_id, before.as_deref())
        .map_err(Into::into)
}
#[tauri::command]
fn mark_read_local(
    version: u8,
    conversation_id: String,
    state: tauri::State<'_, AppState>,
) -> Result<(), AppError> {
    check_version(version)?;
    state
        .db
        .lock()
        .map_err(|_| CoreError::Storage)?
        .mark_read_local(&conversation_id)
        .map_err(Into::into)
}
#[tauri::command]
fn get_draft(
    version: u8,
    conversation_id: String,
    state: tauri::State<'_, AppState>,
) -> Result<String, AppError> {
    check_version(version)?;
    state
        .db
        .lock()
        .map_err(|_| CoreError::Storage)?
        .draft(&conversation_id)
        .map_err(Into::into)
}
#[tauri::command]
fn save_draft(input: DraftInput, state: tauri::State<'_, AppState>) -> Result<(), AppError> {
    state
        .db
        .lock()
        .map_err(|_| CoreError::Storage)?
        .save_draft(input)
        .map_err(Into::into)
}
#[tauri::command]
async fn run_diagnostics(
    version: u8,
    app: tauri::AppHandle,
    state: tauri::State<'_, AppState>,
) -> Result<supervisor::Diagnostics, AppError> {
    check_version(version)?;
    let path = if cfg!(debug_assertions) {
        std::path::Path::new(env!("CARGO_MANIFEST_DIR")).join("../connectors/fixture/worker.mjs")
    } else {
        app.path()
            .resource_dir()
            .map_err(|_| CoreError::Connector)?
            .join("_up_/connectors/fixture/worker.mjs")
    };
    supervisor::exercise_fixture(&path, state.vault.clone())
        .await
        .map_err(Into::into)
}
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_notification::init())
        .plugin(tauri_plugin_single_instance::init(|app, _, _| {
            if let Some(window) = app.get_webview_window("main") {
                let _ = window.unminimize();
                let _ = window.show();
                let _ = window.set_focus();
            }
        }))
        .setup(|app| {
            let root = app.path().app_local_data_dir()?;
            std::fs::create_dir_all(&root)?;
            let (notify_tx,notify_rx)=tokio::sync::mpsc::channel(128);
            let mut database=Database::open(&root.join("inbox.sqlite3"))?;
            database.notification_sink=Some(notify_tx);
            let state = AppState {
                db: Arc::new(Mutex::new(database)),
                vault: Arc::new(Mutex::new(Vault::new(root.join("sessions"))?)),
                live: live::LiveManager::default(),
                messenger: live::LiveManager::new("messenger"),
                notifications: notifications::start(app.handle().clone(),root.join("notifications.enabled"),notify_rx),
            };
            #[cfg(debug_assertions)]
            {let diagnostic_root=std::path::Path::new(env!("CARGO_MANIFEST_DIR")).join("../.g2");
             if std::fs::create_dir_all(&diagnostic_root).is_ok(){let _=std::fs::write(diagnostic_root.join("runtime.json"),serde_json::to_vec(&serde_json::json!({"pid":std::process::id(),"dataDir":root,"schemaVersion":state.db.lock().ok().and_then(|db|db.stored_version().ok()),"databaseFile":std::fs::canonicalize(root.join("inbox.sqlite3")).ok()})).unwrap_or_default());}}
            let connectors=if cfg!(debug_assertions){std::path::Path::new(env!("CARGO_MANIFEST_DIR")).join("../connectors")}else{app.path().resource_dir()?.join("_up_/connectors")};
            live::supervise(state.live.clone(),connectors.join("zalo/worker.mjs"),state.db.clone(),state.vault.clone());
            live::supervise(state.messenger.clone(),connectors.join("messenger/worker.mjs"),state.db.clone(),state.vault.clone());
            app.manage(state);
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            get_snapshot,
            queue_text,
            get_notifications,
            test_connection_recovery,
            set_notifications,
            get_outbox,
            load_fixture,
            get_messages,
            get_message_page,
            mark_read_local,
            get_draft,
            save_draft,
            run_diagnostics,
            get_connection,
            get_messenger_connection,
            connect_messenger,
            disconnect_messenger,
            restore_messenger_history,
            fetch_messenger_history,
            connect_zalo,
            disconnect_zalo
        ])
        .run(tauri::generate_context!())
        .expect("UnifiedInbox could not start");
}
