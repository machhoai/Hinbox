mod database;
mod domain;
mod error;
mod supervisor;
mod vault;

use database::Database;
use domain::*;
use error::{AppError, CoreError};
use std::sync::{Arc, Mutex};
use tauri::Manager;
use vault::Vault;
struct AppState {
    db: Mutex<Database>,
    vault: Arc<Mutex<Vault>>,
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
            let state = AppState {
                db: Mutex::new(Database::open(&root.join("inbox.sqlite3"))?),
                vault: Arc::new(Mutex::new(Vault::new(root.join("sessions"))?)),
            };
            app.manage(state);
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            get_snapshot,
            load_fixture,
            get_messages,
            get_draft,
            save_draft,
            run_diagnostics
        ])
        .run(tauri::generate_context!())
        .expect("UnifiedInbox could not start");
}
