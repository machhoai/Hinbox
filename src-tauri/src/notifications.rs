use crate::{database::Database, error::CoreError};
use std::sync::{
    Arc, Mutex,
    atomic::{AtomicBool, AtomicI32, AtomicUsize, Ordering},
};
use tauri::{Emitter, Manager};
#[cfg(not(windows))]
use tauri_plugin_notification::NotificationExt;
const APP_ID: &str = "dev.unifiedinbox.desktop";
pub struct Notifications {
    pub enabled: Arc<AtomicBool>,
    pub do_not_disturb: Arc<AtomicBool>,
    pub preview: Arc<AtomicBool>,
    pub path: std::path::PathBuf,
    pub shown: Arc<AtomicUsize>,
    pub failed: Arc<AtomicUsize>,
    pub last_error: Arc<AtomicI32>,
    pub identity_ready: bool,
}
impl Notifications {
    pub fn set(&self, enabled: bool) -> Result<(), CoreError> {
        std::fs::write(&self.path, if enabled { b"1" } else { b"0" })
            .map_err(|_| CoreError::Storage)?;
        self.enabled.store(enabled, Ordering::Relaxed);
        Ok(())
    }
    pub fn set_do_not_disturb(&self, enabled: bool) -> Result<(), CoreError> {
        std::fs::write(
            self.path.with_extension("do-not-disturb"),
            if enabled { b"1" } else { b"0" },
        )
        .map_err(|_| CoreError::Storage)?;
        self.do_not_disturb.store(enabled, Ordering::Relaxed);
        Ok(())
    }
    pub fn set_preview(&self, enabled: bool) -> Result<(), CoreError> {
        std::fs::write(
            self.path.with_extension("preview"),
            if enabled { b"1" } else { b"0" },
        )
        .map_err(|_| CoreError::Storage)?;
        self.preview.store(enabled, Ordering::Relaxed);
        Ok(())
    }
}
fn open_conversation(app: &tauri::AppHandle, id: &str) {
    if uuid::Uuid::parse_str(id).is_err() {
        return;
    }
    if let Some(w) = app.get_webview_window("main") {
        let _ = w.unminimize();
        let _ = w.show();
        let _ = w.set_focus();
    }
    let _ = app.emit("open-conversation", id);
}
#[cfg(windows)]
fn register_shortcut() -> windows::core::Result<()> {
    use windows::{
        Win32::{
            Storage::EnhancedStorage::PKEY_AppUserModel_ID,
            System::Com::{
                CLSCTX_INPROC_SERVER, CoCreateInstance, CoTaskMemFree, IPersistFile,
                StructuredStorage::PROPVARIANT,
            },
            UI::Shell::{
                FOLDERID_Programs, IShellLinkW, KF_FLAG_DEFAULT, PropertiesSystem::IPropertyStore,
                SHGetKnownFolderPath, ShellLink,
            },
        },
        core::{HSTRING, Interface},
    };
    unsafe {
        windows::Win32::System::WinRT::RoInitialize(
            windows::Win32::System::WinRT::RO_INIT_MULTITHREADED,
        )?;
        let path = SHGetKnownFolderPath(&FOLDERID_Programs, KF_FLAG_DEFAULT, None)?;
        let directory = path.to_string();
        CoTaskMemFree(Some(path.0.cast()));
        let path = std::path::PathBuf::from(directory?).join("Hinbox.lnk");
        let executable = std::env::current_exe().map_err(|_| {
            windows::core::Error::from_hresult(windows::core::HRESULT(0x80004005u32 as i32))
        })?;
        let link: IShellLinkW = CoCreateInstance(&ShellLink, None, CLSCTX_INPROC_SERVER)?;
        link.SetPath(&HSTRING::from(executable.to_string_lossy().as_ref()))?;
        link.SetWorkingDirectory(&HSTRING::from(
            executable
                .parent()
                .unwrap_or(std::path::Path::new("."))
                .to_string_lossy()
                .as_ref(),
        ))?;
        link.SetDescription(windows::core::w!("Hinbox"))?;
        let properties: IPropertyStore = link.cast()?;
        properties.SetValue(&PKEY_AppUserModel_ID, &PROPVARIANT::from(APP_ID))?;
        properties.Commit()?;
        let persist: IPersistFile = link.cast()?;
        persist.Save(&HSTRING::from(path.to_string_lossy().as_ref()), true)?;
    }
    Ok(())
}
#[cfg(windows)]
fn register_identity() -> Result<(), CoreError> {
    use winreg::{RegKey, enums::HKEY_CURRENT_USER};
    let root = RegKey::predef(HKEY_CURRENT_USER);
    let (key, _) = root
        .create_subkey(format!("Software\\Classes\\AppUserModelId\\{APP_ID}"))
        .map_err(|_| CoreError::Storage)?;
    key.set_value("DisplayName", &"Hinbox")
        .map_err(|_| CoreError::Storage)?;
    let icon = std::path::Path::new(env!("CARGO_MANIFEST_DIR")).join("icons/icon.ico");
    if cfg!(debug_assertions) && icon.is_file() {
        key.set_value("IconUri", &icon.to_string_lossy().as_ref())
            .map_err(|_| CoreError::Storage)?;
    }
    let registered = std::thread::spawn(|| register_shortcut().is_ok())
        .join()
        .unwrap_or(false);
    if !registered {
        return Err(CoreError::Storage);
    }
    unsafe {
        windows::Win32::UI::Shell::SetCurrentProcessExplicitAppUserModelID(
            &windows::core::HSTRING::from(APP_ID),
        )
        .map_err(|_| CoreError::Storage)?;
    }
    Ok(())
}
pub fn start(
    app: tauri::AppHandle,
    path: std::path::PathBuf,
    mut events: tokio::sync::mpsc::Receiver<String>,
    db: Arc<Mutex<Database>>,
) -> Notifications {
    let enabled = Arc::new(AtomicBool::new(
        std::fs::read(&path).ok().as_deref() == Some(b"1"),
    ));
    let do_not_disturb = Arc::new(AtomicBool::new(
        std::fs::read(path.with_extension("do-not-disturb"))
            .ok()
            .as_deref()
            == Some(b"1"),
    ));
    let preview = Arc::new(AtomicBool::new(
        std::fs::read(path.with_extension("preview"))
            .ok()
            .as_deref()
            != Some(b"0"),
    ));
    let shown = Arc::new(AtomicUsize::new(0));
    let failed = Arc::new(AtomicUsize::new(0));
    let last_error = Arc::new(AtomicI32::new(0));
    let shown_worker = shown.clone();
    let failed_worker = failed.clone();
    let error_worker = last_error.clone();
    let active = enabled.clone();
    let quiet = do_not_disturb.clone();
    let show_preview = preview.clone();
    #[cfg(windows)]
    let identity_ready = register_identity().is_ok();
    #[cfg(not(windows))]
    let identity_ready = true;
    #[cfg(not(windows))]
    {
        let handle = app.clone();
        let _ = app.notification().on_action(move |action| {
            if let Ok(v) = serde_json::to_value(action)
                && let Some(id) = v
                    .pointer("/notification/extra/conversationId")
                    .and_then(|v| v.as_str())
            {
                open_conversation(&handle, id);
            }
        });
    }
    let _ = std::thread::Builder::new()
        .name("inbox-notifications".into())
        .spawn(move || {
            #[cfg(windows)]
            let winrt_ready = unsafe {
                windows::Win32::System::WinRT::RoInitialize(
                    windows::Win32::System::WinRT::RO_INIT_MULTITHREADED,
                )
            }
            .is_ok();
            #[cfg(windows)]
            let mut retained = std::collections::VecDeque::new();
            let can_notify = || active.load(Ordering::Relaxed) && !quiet.load(Ordering::Relaxed);
            while let Some(id) = events.blocking_recv() {
                if !can_notify() {
                    continue;
                }
                // The conversation may have been read while a toast was queued.
                if !db
                    .lock()
                    .ok()
                    .is_some_and(|db| db.notification_pending(&id).unwrap_or(false))
                {
                    continue;
                }
                let (title, body) = if show_preview.load(Ordering::Relaxed) {
                    db.lock()
                        .ok()
                        .and_then(|db| db.notification_preview(&id).ok())
                        .unwrap_or_else(|| ("Hinbox".into(), "Bạn có tin nhắn mới.".into()))
                } else {
                    (
                        "Hinbox".into(),
                        "Bạn có tin nhắn mới. Bấm để mở hội thoại.".into(),
                    )
                };
                if !can_notify() {
                    continue;
                }
                #[cfg(windows)]
                {
                    // The Tauri plugin deliberately uses PowerShell's AUMID in target/debug.
                    // Use our registered identity in development as well as packaged runs.
                    if !identity_ready || !winrt_ready {
                        failed_worker.fetch_add(1, Ordering::Relaxed);
                        continue;
                    }
                    let handle = app.clone();
                    let toast = tauri_winrt_notification::Toast::new(APP_ID)
                        .duration(tauri_winrt_notification::Duration::Long)
                        .title(&title)
                        .text1(&body)
                        .on_activated(move |_| {
                            open_conversation(&handle, &id);
                            Ok(())
                        });
                    match toast.show() {
                        Ok(()) => {
                            shown_worker.fetch_add(1, Ordering::Relaxed);
                            error_worker.store(0, Ordering::Relaxed);
                            retained.push_back(toast);
                            if retained.len() > 32 {
                                retained.pop_front();
                            }
                        }
                        Err(error) => {
                            failed_worker.fetch_add(1, Ordering::Relaxed);
                            error_worker.store(
                                match error {
                                    tauri_winrt_notification::Error::Os(e) => e.code().0,
                                    _ => -1,
                                },
                                Ordering::Relaxed,
                            );
                        }
                    }
                }
                #[cfg(not(windows))]
                {
                    let _ = app
                        .notification()
                        .builder()
                        .title(title)
                        .body(body)
                        .extra("conversationId", id)
                        .show();
                }
            }
        });
    Notifications {
        enabled,
        do_not_disturb,
        preview,
        path,
        shown,
        failed,
        last_error,
        identity_ready,
    }
}
