use crate::error::CoreError;
use std::sync::{
    Arc,
    atomic::{AtomicBool, Ordering},
};
use tauri::{Emitter, Manager};
use tauri_plugin_notification::NotificationExt;
pub struct Notifications {
    pub enabled: Arc<AtomicBool>,
    pub path: std::path::PathBuf,
}
impl Notifications {
    pub fn set(&self, enabled: bool) -> Result<(), CoreError> {
        std::fs::write(&self.path, if enabled { b"1" } else { b"0" })
            .map_err(|_| CoreError::Storage)?;
        self.enabled.store(enabled, Ordering::Relaxed);
        Ok(())
    }
}
pub fn start(
    app: tauri::AppHandle,
    path: std::path::PathBuf,
    mut events: tokio::sync::mpsc::Receiver<String>,
) -> Notifications {
    let enabled = Arc::new(AtomicBool::new(
        std::fs::read(&path).ok().as_deref() == Some(b"1"),
    ));
    let active = enabled.clone();
    let handle = app.clone();
    let _ = app.notification().on_action(move |action| {
        if let Ok(value) = serde_json::to_value(action)
            && let Some(id) = value
                .pointer("/notification/extra/conversationId")
                .and_then(|id| id.as_str())
        {
            if uuid::Uuid::parse_str(id).is_err() {
                return;
            }
            if let Some(w) = handle.get_webview_window("main") {
                let _ = w.unminimize();
                let _ = w.show();
                let _ = w.set_focus();
            }
            let _ = handle.emit("open-conversation", id);
        }
    });
    tauri::async_runtime::spawn(async move {
        while let Some(id) = events.recv().await {
            if active.load(Ordering::Relaxed) {
                let _ = app
                    .notification()
                    .builder()
                    .title("UnifiedInbox")
                    .body("Bạn có tin nhắn mới. Bấm để mở hội thoại.")
                    .extra("conversationId", id)
                    .show();
            }
        }
    });
    Notifications { enabled, path }
}
