use crate::{
    AppState,
    error::{AppError, CoreError},
    mobile_import,
};
use serde::Serialize;
use serde_json::{Value, json};
use std::{
    path::{Path, PathBuf},
    sync::{
        Arc, Mutex,
        atomic::{AtomicBool, Ordering},
    },
    time::Duration,
};

#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct View {
    pub phase: String,
    pub bytes: u64,
    pub preview: Option<Value>,
    pub processed: u64,
    pub error_code: Option<String>,
}
impl Default for View {
    fn default() -> Self {
        Self {
            phase: "idle".into(),
            bytes: 0,
            preview: None,
            processed: 0,
            error_code: None,
        }
    }
}
struct Job {
    view: View,
    run: Option<String>,
    cancel: Arc<AtomicBool>,
}
pub struct MobileSync {
    job: Arc<Mutex<Job>>,
}
impl Default for MobileSync {
    fn default() -> Self {
        Self {
            job: Arc::new(Mutex::new(Job {
                view: View::default(),
                run: None,
                cancel: Arc::new(AtomicBool::new(false)),
            })),
        }
    }
}
fn busy(phase: &str) -> bool {
    [
        "preparing",
        "requesting_phone",
        "authenticating",
        "waiting_phone",
        "downloading",
        "decoding",
        "mapping",
        "importing",
    ]
    .contains(&phase)
}
fn project() -> PathBuf {
    Path::new(env!("CARGO_MANIFEST_DIR")).join("..")
}
pub(crate) fn runs_directory(data_dir: &Path) -> PathBuf {
    if cfg!(debug_assertions) {
        project().join(".g35/runs")
    } else {
        data_dir.join("mobile-sync/runs")
    }
}
fn database_directory(db: &Mutex<crate::database::Database>) -> Result<PathBuf, CoreError> {
    db.lock()
        .map_err(|_| CoreError::Storage)?
        .file_path()?
        .parent()
        .map(Path::to_path_buf)
        .ok_or(CoreError::Storage)
}
fn preview_without_live_lock(
    plan: &mobile_import::Plan,
    db: &Arc<Mutex<crate::database::Database>>,
) -> Result<Value, CoreError> {
    let path = {
        let db = db.lock().map_err(|_| CoreError::Storage)?;
        db.file_path()?
    };
    let connection =
        rusqlite::Connection::open_with_flags(path, rusqlite::OpenFlags::SQLITE_OPEN_READ_ONLY)?;
    connection.busy_timeout(Duration::from_secs(5))?;
    plan.preview_primary(&connection)
}
fn phase(job: &Arc<Mutex<Job>>, value: &str) {
    if let Ok(mut j) = job.lock() {
        j.view.phase = value.into();
    }
}
fn failure(job: &Arc<Mutex<Job>>, error: &CoreError) {
    if let Ok(mut j) = job.lock() {
        j.view.error_code = Some(
            match error {
                CoreError::DiskFull => "disk_full",
                CoreError::Storage => "storage_failed",
                CoreError::Vault => "vault_failed",
                CoreError::Timeout
                    if ["preparing", "requesting_phone"].contains(&j.view.phase.as_str()) =>
                {
                    "sync_prepare_failed"
                }
                CoreError::Timeout => "connector_timeout",
                _ => match j.view.phase.as_str() {
                    "downloading" => "download_failed",
                    "waiting_phone" => "phone_sync_failed",
                    "mapping" => "identity_failed",
                    "decoding" => "history_read_failed",
                    "preparing" | "requesting_phone" => "sync_prepare_failed",
                    _ => "mobile_sync_failed",
                },
            }
            .into(),
        );
    }
}

async fn command(
    program: &Path,
    args: &[String],
    cancel: &AtomicBool,
    root: &Path,
    runtime: &Path,
) -> Result<(), CoreError> {
    let mut cmd = tokio::process::Command::new(program);
    cmd.args(args)
        .current_dir(runtime)
        .env("UNIFIEDINBOX_MOBILE_RUNS", runs_directory(root))
        .env("UNIFIEDINBOX_APP_DATA", root)
        .env("UNIFIEDINBOX_DATABASE", root.join("inbox.sqlite3"))
        .stdout(std::process::Stdio::null())
        .stderr(std::process::Stdio::null())
        .kill_on_drop(true);
    #[cfg(windows)]
    cmd.creation_flags(0x08000000);
    let mut child = cmd.spawn().map_err(|_| CoreError::Connector)?;
    loop {
        tokio::select! {result=child.wait()=>return if result.map_err(|_|CoreError::Connector)?.success(){Ok(())}else{Err(CoreError::Connector)},_=tokio::time::sleep(Duration::from_millis(200))=>{if cancel.load(Ordering::SeqCst){let _=child.kill().await;let _=child.wait().await;return Err(CoreError::Invalid);}}}
    }
}
#[tauri::command]
pub fn get_mobile_sync(version: u8, state: tauri::State<'_, AppState>) -> Result<View, AppError> {
    crate::domain::check_version(version)?;
    let view = state
        .mobile_sync
        .job
        .lock()
        .map_err(|_| CoreError::Storage)?
        .view
        .clone();
    #[cfg(debug_assertions)]
    {
        let _=std::fs::write(project().join(".g2/mobile-sync-runtime.json"),json!({"pid":std::process::id(),"phase":view.phase,"errorCode":view.error_code,"bytes":view.bytes,"processed":view.processed}).to_string());
    }
    Ok(view)
}
#[tauri::command]
pub fn cancel_mobile_sync(version: u8, state: tauri::State<'_, AppState>) -> Result<(), AppError> {
    crate::domain::check_version(version)?;
    state
        .mobile_sync
        .job
        .lock()
        .map_err(|_| CoreError::Storage)?
        .cancel
        .store(true, Ordering::SeqCst);
    Ok(())
}
#[tauri::command]
pub async fn start_mobile_sync(
    version: u8,
    app: tauri::AppHandle,
    state: tauri::State<'_, AppState>,
) -> Result<View, AppError> {
    crate::domain::check_version(version)?;
    let connector_dir = crate::connector_directory(&app)?;
    let runtime = connector_dir
        .parent()
        .ok_or(CoreError::Connector)?
        .to_path_buf();
    let root = database_directory(&state.db)?;
    let python = runtime.join(if cfg!(debug_assertions) {
        ".g35/venv/Scripts/python.exe"
    } else {
        "python/python.exe"
    });
    if !python.is_file() || !runtime.join(".g35/upstream/runtime/index.js").is_file() {
        return Err(AppError {
            code: "mobile_setup_required",
            message: "Không tìm thấy bộ đọc lịch sử tin nhắn Zalo từ điện thoại.",
            retryable: false,
        });
    }
    let run = uuid::Uuid::new_v4().to_string();
    let dir = runs_directory(&root).join(&run);
    let cancel = Arc::new(AtomicBool::new(false));
    {
        let mut j = state
            .mobile_sync
            .job
            .lock()
            .map_err(|_| CoreError::Storage)?;
        if busy(&j.view.phase) {
            return Err(CoreError::Invalid.into());
        }
        j.view = View {
            phase: "preparing".into(),
            ..View::default()
        };
        j.run = Some(run.clone());
        j.cancel = cancel.clone();
    }
    let job = state.mobile_sync.job.clone();
    let live = state.live.clone();
    let db = state.db.clone();
    let vault = state.vault.clone();
    tauri::async_runtime::spawn(async move {
        let result = async {
            std::fs::create_dir_all(&dir)?;
            if live.status(&vault)?.phase != "connected" {
                live.start(
                    &connector_dir.join("zalo/worker.mjs"),
                    db.clone(),
                    vault.clone(),
                )
                .await?;
                let deadline = tokio::time::Instant::now() + Duration::from_secs(60);
                loop {
                    if cancel.load(Ordering::SeqCst) {
                        return Err(CoreError::Invalid);
                    }
                    let status = live.status(&vault)?;
                    if status.phase == "connected" {
                        break;
                    }
                    if ["error", "expired", "declined", "disconnected"]
                        .contains(&status.phase.as_str())
                    {
                        return Err(CoreError::Connector);
                    }
                    if tokio::time::Instant::now() > deadline {
                        return Err(CoreError::Timeout);
                    }
                    tokio::time::sleep(Duration::from_millis(200)).await;
                }
            }
            live.submit(json!({"version":2,"kind":"mobile_sync","run":run}))
                .await?;
            let deadline = tokio::time::Instant::now() + Duration::from_secs(360);
            let prepare_deadline = tokio::time::Instant::now() + Duration::from_secs(60);
            let mut request_confirmed = false;
            loop {
                if cancel.load(Ordering::SeqCst) || tokio::time::Instant::now() > deadline {
                    let _ = live
                        .submit(json!({"version":2,"kind":"cancel_mobile_sync","run":run}))
                        .await;
                    return Err(if cancel.load(Ordering::SeqCst) {
                        CoreError::Invalid
                    } else {
                        CoreError::Timeout
                    });
                }
                if let Ok(bytes) = std::fs::read(dir.join("progress.json")) {
                    if bytes.len() > 4096 {
                        return Err(CoreError::Protocol);
                    }
                    let event: Value =
                        serde_json::from_slice(&bytes).map_err(|_| CoreError::Protocol)?;
                    let phase = event["phase"].as_str().ok_or(CoreError::Protocol)?;
                    if ![
                        "requesting_phone",
                        "waiting_phone",
                        "downloading",
                        "staged",
                        "failed",
                    ]
                    .contains(&phase)
                    {
                        return Err(CoreError::Protocol);
                    }
                    if phase == "failed" {
                        return Err(CoreError::Connector);
                    }
                    request_confirmed = phase != "requesting_phone";
                    {
                        let mut j = job.lock().map_err(|_| CoreError::Storage)?;
                        j.view.phase = if phase == "staged" { "decoding" } else { phase }.into();
                        j.view.bytes = event["bytes"].as_u64().unwrap_or(0);
                    }
                    if phase == "staged" {
                        break;
                    }
                }
                if !request_confirmed && tokio::time::Instant::now() > prepare_deadline {
                    let _ = live
                        .submit(json!({"version":2,"kind":"cancel_mobile_sync","run":run}))
                        .await;
                    return Err(CoreError::Timeout);
                }
                tokio::time::sleep(Duration::from_millis(250)).await;
            }
            command(
                &python,
                &["scripts/g35/mobile_inventory.py".into(), run.clone()],
                &cancel,
                &root,
                &runtime,
            )
            .await?;
            phase(&job, "mapping");
            live.submit(json!({"version":2,"kind":"mobile_identities","run":run}))
                .await?;
            let deadline = tokio::time::Instant::now() + Duration::from_secs(300);
            loop {
                if cancel.load(Ordering::SeqCst) || tokio::time::Instant::now() > deadline {
                    let _ = live
                        .submit(json!({"version":2,"kind":"cancel_mobile_sync","run":run}))
                        .await;
                    return Err(CoreError::Timeout);
                }
                let event: Value = std::fs::read(dir.join("progress.json"))
                    .ok()
                    .filter(|b| b.len() <= 4096)
                    .and_then(|b| serde_json::from_slice(&b).ok())
                    .ok_or(CoreError::Protocol)?;
                if event["phase"] == "mapped" {
                    break;
                }
                if event["phase"] == "failed" {
                    return Err(CoreError::Connector);
                }
                tokio::time::sleep(Duration::from_millis(250)).await;
            }
            command(
                &python,
                &["scripts/g35/app_reference.py".into(), run.clone()],
                &cancel,
                &root,
                &runtime,
            )
            .await?;
            command(
                &python,
                &[
                    "scripts/g35/build_plan.py".into(),
                    run,
                    "--mapped-all".into(),
                ],
                &cancel,
                &root,
                &runtime,
            )
            .await?;
            let job = job.clone();
            let cancel = cancel.clone();
            tauri::async_runtime::spawn_blocking(move || -> Result<(), CoreError> {
                let (plan, hash) = mobile_import::load(&dir.join("import-plan.dpapi"))?;
                {
                    let preview = preview_without_live_lock(&plan, &db)?;
                    let mut j = job.lock().map_err(|_| CoreError::Storage)?;
                    j.view.preview = Some(preview);
                    j.view.phase = "importing".into();
                }
                let path = {
                    let db = db.lock().map_err(|_| CoreError::Storage)?;
                    db.file_path()?
                };
                let mut db = crate::database::Database::open_mobile_import(&path)?;
                let vault_root = vault.lock().map_err(|_| CoreError::Vault)?.directory();
                let mut vault = crate::vault::Vault::new(vault_root)?;
                mobile_import::apply_controlled(&mut db, &mut vault, &plan, &hash, |n| {
                    if let Ok(mut j) = job.lock() {
                        j.view.processed = n as u64;
                    }
                    cancel.load(Ordering::SeqCst)
                })?;
                phase(&job, "complete");
                Ok(())
            })
            .await
            .map_err(|_| CoreError::Storage)??;
            Ok::<(), CoreError>(())
        }
        .await;
        if let Err(error) = &result {
            failure(&job, error);
            phase(
                &job,
                if cancel.load(Ordering::SeqCst) {
                    "cancelled"
                } else {
                    "failed"
                },
            );
        }
    });
    Ok(state
        .mobile_sync
        .job
        .lock()
        .map_err(|_| CoreError::Storage)?
        .view
        .clone())
}

#[tauri::command]
pub async fn resume_mobile_sync(
    version: u8,
    state: tauri::State<'_, AppState>,
) -> Result<View, AppError> {
    crate::domain::check_version(version)?;
    let runs_root = runs_directory(&database_directory(&state.db)?);
    let job = state.mobile_sync.job.clone();
    let db = state.db.clone();
    let cancel = {
        let mut j = job.lock().map_err(|_| CoreError::Storage)?;
        if busy(&j.view.phase) {
            return Err(CoreError::Invalid.into());
        }
        j.cancel = Arc::new(AtomicBool::new(false));
        j.view.phase = "decoding".into();
        j.cancel.clone()
    };
    let worker_job = job.clone();
    let result = tauri::async_runtime::spawn_blocking(move || -> Result<View, CoreError> {
        let mut runs = std::fs::read_dir(runs_root)?
            .filter_map(Result::ok)
            .filter(|e| {
                e.file_type().is_ok_and(|t| t.is_dir())
                    && uuid::Uuid::parse_str(&e.file_name().to_string_lossy()).is_ok()
                    && e.path().join("import-plan.dpapi").is_file()
            })
            .collect::<Vec<_>>();
        runs.sort_by_key(|e| std::cmp::Reverse(e.metadata().and_then(|m| m.modified()).ok()));
        for entry in runs {
            if cancel.load(Ordering::SeqCst) {
                return Err(CoreError::Invalid);
            }
            if let Ok((plan, _)) = mobile_import::load(&entry.path().join("import-plan.dpapi"))
                && let Ok(preview) = preview_without_live_lock(&plan, &db)
            {
                if cancel.load(Ordering::SeqCst) {
                    return Err(CoreError::Invalid);
                }
                let mut j = worker_job.lock().map_err(|_| CoreError::Storage)?;
                j.run = Some(entry.file_name().to_string_lossy().into_owned());
                j.view = View {
                    phase: "preview".into(),
                    preview: Some(preview),
                    bytes: 0,
                    processed: 0,
                    error_code: None,
                };
                return Ok(j.view.clone());
            }
        }
        Err(CoreError::Invalid)
    })
    .await
    .map_err(|_| CoreError::Storage)?;
    if let Err(error) = &result {
        failure(&job, error);
        let cancelled = job.lock().is_ok_and(|j| j.cancel.load(Ordering::SeqCst));
        phase(&job, if cancelled { "cancelled" } else { "failed" });
    }
    result.map_err(Into::into)
}

#[tauri::command]
pub fn apply_mobile_sync(version: u8, state: tauri::State<'_, AppState>) -> Result<(), AppError> {
    crate::domain::check_version(version)?;
    let runs_root = runs_directory(&database_directory(&state.db)?);
    let vault_root = state
        .vault
        .lock()
        .map_err(|_| CoreError::Vault)?
        .directory();
    let (run, cancel) = {
        let mut j = state
            .mobile_sync
            .job
            .lock()
            .map_err(|_| CoreError::Storage)?;
        if !["preview", "cancelled"].contains(&j.view.phase.as_str()) || j.view.preview.is_none() {
            return Err(CoreError::Invalid.into());
        }
        j.cancel = Arc::new(AtomicBool::new(false));
        j.view.phase = "importing".into();
        (j.run.clone().ok_or(CoreError::Invalid)?, j.cancel.clone())
    };
    let job = state.mobile_sync.job.clone();
    let db = state.db.clone();
    tauri::async_runtime::spawn_blocking(move || {
        let result = (|| -> Result<Value, CoreError> {
            let (plan, hash) =
                mobile_import::load(&runs_root.join(run).join("import-plan.dpapi"))?;
            let path = {
                let db = db.lock().map_err(|_| CoreError::Storage)?;
                db.file_path()?
            };
            let mut db = crate::database::Database::open_mobile_import(&path)?;
            let mut vault = crate::vault::Vault::new(vault_root)?;
            plan.preview_primary(&db.connection)?;
            mobile_import::apply_controlled(&mut db, &mut vault, &plan, &hash, |processed| {
                if let Ok(mut j) = job.lock() {
                    j.view.processed = processed as u64;
                }
                cancel.load(Ordering::SeqCst)
            })
        })();
        if let Err(error) = &result {
            failure(&job, error);
        }
        phase(
            &job,
            if cancel.load(Ordering::SeqCst) {
                "cancelled"
            } else if result.is_ok() {
                "complete"
            } else {
                "failed"
            },
        );
    });
    Ok(())
}

#[cfg(test)]
mod request_state_tests {
    use super::*;
    #[test]
    fn request_setup_failures_do_not_claim_that_the_phone_was_not_confirmed() {
        let sync = MobileSync::default();
        for current in ["preparing", "requesting_phone"] {
            phase(&sync.job, current);
            failure(&sync.job, &CoreError::Timeout);
            assert_eq!(
                sync.job.lock().unwrap().view.error_code.as_deref(),
                Some("sync_prepare_failed")
            );
            assert!(busy(current));
        }
        phase(&sync.job, "waiting_phone");
        failure(&sync.job, &CoreError::Timeout);
        assert_eq!(
            sync.job.lock().unwrap().view.error_code.as_deref(),
            Some("connector_timeout")
        );
    }
}
