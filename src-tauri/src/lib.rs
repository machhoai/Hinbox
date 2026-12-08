mod activity;
mod aliases;
mod avatars;
mod contacts;
mod conversation_mutes;
mod conversation_wallpaper;
mod database;
mod domain;
mod error;
mod friend_actions;
mod friend_requests;
mod g3;
mod image_decode;
mod live;
mod media_store;
mod mentions;
mod messenger_mailbox;
mod messenger_theme;
mod mobile_archive;
mod mobile_import;
mod mobile_sync;
mod notifications;
mod outbox;
mod phone_lookup;
mod reactions;
mod rich;
mod storage_paths;
#[cfg(test)]
mod supervisor;
mod vault;
mod zalo_styles;

use database::Database;
use domain::*;
use error::{AppError, CoreError};
use std::sync::{Arc, Mutex};
use tauri::Manager;
use vault::Vault;
pub fn import_mobile_history(
    data_dir: &std::path::Path,
    plan_path: &std::path::Path,
    apply: bool,
) -> Result<serde_json::Value, String> {
    (|| -> Result<serde_json::Value, CoreError> {
        let (plan, hash) = mobile_import::load(plan_path)?;
        if !apply {
            let connection = rusqlite::Connection::open_with_flags(
                data_dir.join("inbox.sqlite3"),
                rusqlite::OpenFlags::SQLITE_OPEN_READ_ONLY,
            )?;
            return plan.preview(&connection);
        }
        let mut database = Database::open_mobile_import(&data_dir.join("inbox.sqlite3"))?;
        let mut vault = Vault::new(data_dir.join("sessions"))?;
        mobile_import::apply(&mut database, &mut vault, &plan, &hash)
    })()
    .map_err(|error| error.to_string())
}
pub(crate) struct AppState {
    db: Arc<Mutex<Database>>,
    vault: Arc<Mutex<Vault>>,
    live: live::LiveManager,
    messenger: live::LiveManager,
    notifications: notifications::Notifications,
    mobile_sync: mobile_sync::MobileSync,
    messenger_mailbox: tokio::sync::Mutex<()>,
    phone_lookup: Mutex<Option<phone_lookup::PhoneLookupGrant>>,
}

#[tauri::command]
fn get_notification_diagnostics(
    version: u8,
    state: tauri::State<'_, AppState>,
) -> Result<serde_json::Value, AppError> {
    check_version(version)?;
    use std::sync::atomic::Ordering;
    let n = &state.notifications;
    #[cfg(windows)]
    let windows_setting =
        windows::UI::Notifications::ToastNotificationManager::CreateToastNotifierWithId(
            &windows::core::HSTRING::from("dev.unifiedinbox.desktop"),
        )
        .and_then(|n| n.Setting())
        .ok()
        .map(|s| s.0);
    #[cfg(not(windows))]
    let windows_setting: Option<i32> = None;
    Ok(
        serde_json::json!({"appId":"dev.unifiedinbox.desktop","windowsSetting":windows_setting,"identityReady":n.identity_ready,"shown":n.shown.load(Ordering::Relaxed),"failed":n.failed.load(Ordering::Relaxed),"lastErrorCode":n.last_error.load(Ordering::Relaxed)}),
    )
}
#[tauri::command]
fn show_test_notification(
    version: u8,
    conversation_id: String,
    state: tauri::State<'_, AppState>,
) -> Result<(), AppError> {
    check_version(version)?;
    if !cfg!(debug_assertions) || uuid::Uuid::parse_str(&conversation_id).is_err() {
        return Err(CoreError::Invalid.into());
    }
    let db = state.db.lock().map_err(|_| CoreError::Storage)?;
    db.notification_preview(&conversation_id)?;
    db.notification_sink
        .as_ref()
        .ok_or(CoreError::Connector)?
        .try_send(conversation_id)
        .map_err(|_| CoreError::Connector)?;
    Ok(())
}
#[tauri::command]
fn get_notification_preview(
    version: u8,
    state: tauri::State<'_, AppState>,
) -> Result<bool, AppError> {
    check_version(version)?;
    Ok(state
        .notifications
        .preview
        .load(std::sync::atomic::Ordering::Relaxed))
}
#[tauri::command]
fn set_notification_preview(
    version: u8,
    enabled: bool,
    state: tauri::State<'_, AppState>,
) -> Result<(), AppError> {
    check_version(version)?;
    state.notifications.set_preview(enabled).map_err(Into::into)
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
fn get_do_not_disturb(version: u8, state: tauri::State<'_, AppState>) -> Result<bool, AppError> {
    check_version(version)?;
    Ok(state
        .notifications
        .do_not_disturb
        .load(std::sync::atomic::Ordering::Relaxed))
}
#[tauri::command]
fn set_do_not_disturb(
    version: u8,
    enabled: bool,
    state: tauri::State<'_, AppState>,
) -> Result<(), AppError> {
    check_version(version)?;
    state
        .notifications
        .set_do_not_disturb(enabled)
        .map_err(Into::into)
}
#[tauri::command]
fn queue_text(
    input: DraftInput,
    client_id: String,
    mentions: Option<Vec<mentions::Mention>>,
    styles: Option<Vec<zalo_styles::ZaloStyle>>,
    state: tauri::State<'_, AppState>,
) -> Result<String, AppError> {
    state
        .db
        .lock()
        .map_err(|_| CoreError::Storage)?
        .queue_formatted_text(
            input,
            &client_id,
            &mentions.unwrap_or_default(),
            &styles.unwrap_or_default(),
        )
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
fn update_outbox(
    version: u8,
    conversation_id: String,
    id: String,
    action: outbox::OutboxAction,
    state: tauri::State<'_, AppState>,
) -> Result<(), AppError> {
    check_version(version)?;
    state
        .db
        .lock()
        .map_err(|_| CoreError::Storage)?
        .update_outbox(&conversation_id, &id, action)
        .map_err(Into::into)
}
#[tauri::command]
async fn get_messenger_connection(
    version: u8,
    state: tauri::State<'_, AppState>,
) -> Result<live::ConnectionView, AppError> {
    check_version(version)?;
    let live = state.messenger.clone();
    let vault = state.vault.clone();
    tauri::async_runtime::spawn_blocking(move || live.status(&vault))
        .await
        .map_err(|_| CoreError::Storage)?
        .map_err(Into::into)
}
#[tauri::command]
async fn connect_messenger(
    version: u8,
    app: tauri::AppHandle,
    state: tauri::State<'_, AppState>,
) -> Result<live::ConnectionView, AppError> {
    check_version(version)?;
    let path = connector_directory(&app)?.join("messenger/worker.mjs");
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
async fn refresh_recent_messenger_messages(
    version: u8,
    conversation_id: String,
    state: tauri::State<'_, AppState>,
) -> Result<(), AppError> {
    check_version(version)?;
    let thread = state
        .db
        .lock()
        .map_err(|_| CoreError::Storage)?
        .messenger_thread(&conversation_id)?;
    if !thread.contains('@') {
        return Ok(());
    }
    state
        .messenger
        .submit(serde_json::json!({"version":2,"kind":"refresh_recent_history","threadId":thread}))
        .await
        .map_err(Into::into)
}
#[tauri::command]
async fn test_connection_recovery(
    version: u8,
    platform: String,
    hold: Option<bool>,
    resume: Option<bool>,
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
    if !resume.unwrap_or(false) && manager.status(&state.vault)?.phase != "connected" {
        return Err(CoreError::Invalid.into());
    }
    manager.hold_recovery(hold.unwrap_or(false) && !resume.unwrap_or(false));
    let result = manager
        .submit(serde_json::json!({"version":2,"kind":if resume.unwrap_or(false) {"network_resume"} else {"network_test"},"hold":hold.unwrap_or(false)}))
        .await;
    if result.is_err() {
        manager.hold_recovery(false);
    }
    result.map_err(Into::into)
}
#[tauri::command]
async fn get_connection(
    version: u8,
    state: tauri::State<'_, AppState>,
) -> Result<live::ConnectionView, AppError> {
    check_version(version)?;
    let live = state.live.clone();
    let vault = state.vault.clone();
    tauri::async_runtime::spawn_blocking(move || live.status(&vault))
        .await
        .map_err(|_| CoreError::Storage)?
        .map_err(Into::into)
}
#[tauri::command]
async fn connect_zalo(
    version: u8,
    app: tauri::AppHandle,
    state: tauri::State<'_, AppState>,
) -> Result<live::ConnectionView, AppError> {
    check_version(version)?;
    let path = connector_directory(&app)?.join("zalo/worker.mjs");
    state
        .live
        .start(&path, state.db.clone(), state.vault.clone())
        .await
        .map_err(Into::into)
}

fn connector_directory(app: &tauri::AppHandle) -> Result<std::path::PathBuf, CoreError> {
    if cfg!(debug_assertions) {
        return Ok(std::path::Path::new(env!("CARGO_MANIFEST_DIR")).join("../connectors"));
    }
    app.path()
        .resource_dir()
        .map(|path| path.join("_up_/connectors"))
        .map_err(|_| CoreError::Connector)
}
#[tauri::command]
async fn sync_zalo(version: u8, state: tauri::State<'_, AppState>) -> Result<(), AppError> {
    check_version(version)?;
    let view = state.live.status(&state.vault)?;
    if view.phase != "connected" || matches!(view.history_state.as_str(), "waiting" | "loading") {
        return Err(CoreError::Invalid.into());
    }
    state
        .live
        .submit(serde_json::json!({"version":2,"kind":"sync_history"}))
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
fn get_conversation_page(
    version: u8,
    before: Option<ConversationCursor>,
    state: tauri::State<'_, AppState>,
) -> Result<ConversationPage, AppError> {
    check_version(version)?;
    state
        .db
        .lock()
        .map_err(|_| CoreError::Storage)?
        .conversation_page(before.as_ref())
        .map_err(Into::into)
}
#[tauri::command]
fn get_conversations_by_id(
    version: u8,
    ids: Vec<String>,
    state: tauri::State<'_, AppState>,
) -> Result<Vec<Conversation>, AppError> {
    check_version(version)?;
    state
        .db
        .lock()
        .map_err(|_| CoreError::Storage)?
        .conversations_by_id(&ids)
        .map_err(Into::into)
}
#[tauri::command]
async fn get_snapshot(
    version: u8,
    state: tauri::State<'_, AppState>,
) -> Result<Snapshot, AppError> {
    check_version(version)?;
    let db = state.db.clone();
    tauri::async_runtime::spawn_blocking(move || {
        db.lock().map_err(|_| CoreError::Storage)?.snapshot()
    })
    .await
    .map_err(|_| CoreError::Storage)?
    .map_err(Into::into)
}
#[tauri::command]
async fn get_ui_revision(
    version: u8,
    state: tauri::State<'_, AppState>,
) -> Result<String, AppError> {
    check_version(version)?;
    let db = state.db.clone();
    tauri::async_runtime::spawn_blocking(move || {
        db.lock().map_err(|_| CoreError::Storage)?.ui_revision()
    })
    .await
    .map_err(|_| CoreError::Storage)?
    .map_err(Into::into)
}
#[tauri::command]
fn get_messenger_read_markers(
    version: u8,
    conversation_id: String,
    state: tauri::State<'_, AppState>,
) -> Result<Vec<activity::MessengerReadMarker>, AppError> {
    check_version(version)?;
    state
        .db
        .lock()
        .map_err(|_| CoreError::Storage)?
        .messenger_read_markers(&conversation_id)
        .map_err(Into::into)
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
fn get_shared_media_page(
    version: u8,
    conversation_id: String,
    before: Option<String>,
    kind: String,
    state: tauri::State<'_, AppState>,
) -> Result<Vec<Message>, AppError> {
    check_version(version)?;
    state
        .db
        .lock()
        .map_err(|_| CoreError::Storage)?
        .shared_media_page(&conversation_id, before.as_deref(), &kind)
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
fn mark_unread_local(
    version: u8,
    conversation_id: String,
    state: tauri::State<'_, AppState>,
) -> Result<(), AppError> {
    check_version(version)?;
    state
        .db
        .lock()
        .map_err(|_| CoreError::Storage)?
        .mark_unread_local(&conversation_id)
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
fn save_draft(
    input: DraftInput,
    mentions: Option<Vec<mentions::Mention>>,
    styles: Option<Vec<zalo_styles::ZaloStyle>>,
    state: tauri::State<'_, AppState>,
) -> Result<(), AppError> {
    state
        .db
        .lock()
        .map_err(|_| CoreError::Storage)?
        .save_formatted_draft(
            input,
            &mentions.unwrap_or_default(),
            &styles.unwrap_or_default(),
        )
        .map_err(Into::into)
}
#[tauri::command]
fn get_mention_draft(
    version: u8,
    conversation_id: String,
    state: tauri::State<'_, AppState>,
) -> Result<mentions::MentionDraft, AppError> {
    check_version(version)?;
    state
        .db
        .lock()
        .map_err(|_| CoreError::Storage)?
        .mention_draft(&conversation_id)
        .map_err(Into::into)
}
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_notification::init())
        .plugin(tauri_plugin_dialog::init())
        .register_asynchronous_uri_scheme_protocol("uim", g3::asset)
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
            let mut database=Database::open(&root.join("inbox.sqlite3")).map_err(|e|std::io::Error::other(format!("database_open: {e}")))?;
            let vault=Vault::new(root.join("sessions"))?;
            database.repair_zalo_own_messages(&vault).map_err(|e|std::io::Error::other(format!("repair_zalo: {e}")))?;
            database.repair_message_senders(&vault).map_err(|e|std::io::Error::other(format!("repair_senders: {e}")))?;
            database.notification_sink=Some(notify_tx);
            let db=Arc::new(Mutex::new(database));
            let cache_db=db.clone();
            tauri::async_runtime::spawn(async move{
                let mut interval=tokio::time::interval(std::time::Duration::from_secs(3600));
                interval.set_missed_tick_behavior(tokio::time::MissedTickBehavior::Skip);
                loop{interval.tick().await;let db=cache_db.clone();let _=tauri::async_runtime::spawn_blocking(move||{if let Ok(mut db)=db.lock()&&let Some(store)=db.media_store.clone(){let _=store.cleanup(&mut db,false);}}).await;}
            });
            let state = AppState {
                db: db.clone(),
                vault: Arc::new(Mutex::new(vault)),
                live: live::LiveManager::default().with_app(app.handle()),
                messenger: live::LiveManager::new("messenger").with_app(app.handle()),
                notifications: notifications::start(app.handle().clone(),root.join("notifications.enabled"),notify_rx,db.clone()),
                mobile_sync: mobile_sync::MobileSync::default(),
                phone_lookup: Mutex::new(None),
                messenger_mailbox: tokio::sync::Mutex::new(()),
            };
            #[cfg(debug_assertions)]
            {let diagnostic_root=std::path::Path::new(env!("CARGO_MANIFEST_DIR")).join("../.g2");
             if std::fs::create_dir_all(&diagnostic_root).is_ok(){let _=std::fs::write(diagnostic_root.join("runtime.json"),serde_json::to_vec(&serde_json::json!({"pid":std::process::id(),"dataDir":root,"schemaVersion":state.db.lock().ok().and_then(|db|db.stored_version().ok()),"databaseFile":state.db.lock().ok().and_then(|db|db.file_path().ok())})).unwrap_or_default());}}
            let connectors=connector_directory(app.handle())?;
            #[cfg(debug_assertions)]
            if let Ok(db)=state.db.lock(){avatars::diagnostics(&db);media_store::binary_diagnostics(&db);}
            image_decode::repair_cache(state.db.clone());
            live::supervise(state.live.clone(),connectors.join("zalo/worker.mjs"),state.db.clone(),state.vault.clone());
            live::supervise(state.messenger.clone(),connectors.join("messenger/worker.mjs"),state.db.clone(),state.vault.clone());
            app.manage(state);
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            conversation_wallpaper::get_conversation_wallpaper,
            conversation_wallpaper::pick_conversation_wallpaper,
            conversation_wallpaper::clear_conversation_wallpaper,
            messenger_mailbox::read_messenger_mailbox,
            messenger_mailbox::read_messenger_mailbox_history,
            messenger_theme::read_messenger_theme,
            messenger_theme::messenger_theme_generation,
            contacts::get_contact_accounts,
            contacts::get_contact_page,
            contacts::refresh_contacts,
            contacts::open_contact_chat,
            aliases::get_conversation_members,
            contacts::get_contact_avatar,
            friend_requests::get_friend_requests,
            friend_requests::refresh_friend_requests,
            friend_actions::queue_zalo_friend_action,
            friend_actions::get_zalo_friend_action,
            phone_lookup::lookup_zalo_phone,
            phone_lookup::open_zalo_phone_chat,
            phone_lookup::get_zalo_phone_avatar,
            avatars::get_avatar,
            mobile_sync::get_mobile_sync,mobile_sync::start_mobile_sync,mobile_sync::cancel_mobile_sync,mobile_sync::apply_mobile_sync,mobile_sync::resume_mobile_sync,mobile_archive::get_mobile_archive,
            g3::read_conversation,g3::g3_visible_media,g3::g3_attachment,g3::g3_set_retention,g3::g3_reveal,g3::g3_open_message_link,
            g3::g3_pick_media,g3::g3_stage_blob,g3::g3_capabilities,g3::g3_queue,g3::g3_operations,g3::g3_cancel,g3::g3_export,g3::g3_cache_status,g3::g3_clear_cache,g3::g3_stage_fixture,
            get_snapshot,
            get_ui_revision,
            get_conversation_page,
            queue_text,
            get_notifications,
            test_connection_recovery,
            set_notifications,
            get_do_not_disturb,
            set_do_not_disturb,
            get_notification_preview,
            show_test_notification,
            get_notification_diagnostics,
            set_notification_preview,
            get_outbox,
            update_outbox,
            get_messages,
            get_messenger_read_markers,
            get_message_page,
            get_shared_media_page,
            mark_read_local,
            mark_unread_local,
            conversation_mutes::set_conversation_mute,
            get_conversations_by_id,
            get_draft,
            get_mention_draft,
            save_draft,
            get_connection,
            get_messenger_connection,
            connect_messenger,
            disconnect_messenger,
            restore_messenger_history,
            fetch_messenger_history,
            refresh_recent_messenger_messages,
            connect_zalo,
            sync_zalo,
            disconnect_zalo
        ])
        .run(tauri::generate_context!())
        .expect("Hinbox could not start");
}
