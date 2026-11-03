use crate::{
    database::{Database, LiveMessage},
    error::CoreError,
    vault::Vault,
};
use serde::{Deserialize, Serialize};
use serde_json::{Value, json};
use std::{
    path::Path,
    sync::{Arc, Mutex},
    time::Duration,
};
use tokio::{
    io::{AsyncBufReadExt, AsyncReadExt, AsyncWriteExt, BufReader},
    process::{ChildStdin, ChildStdout},
    sync::oneshot,
    time::timeout,
};
const KEY: &str = "zalo-primary";
const MAX_FRAME: u64 = 8 * 1024 * 1024;
#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ConnectionView {
    pub version: u8,
    pub platform: &'static str,
    pub phase: String,
    pub qr: Option<String>,
    pub display_name: Option<String>,
    pub received: usize,
    pub has_session: bool,
    pub error_code: Option<&'static str>,
    pub history_state: String,
}
impl Default for ConnectionView {
    fn default() -> Self {
        Self {
            version: 2,
            platform: "zalo",
            phase: "idle".into(),
            qr: None,
            display_name: None,
            received: 0,
            has_session: false,
            error_code: None,
            history_state: "idle".into(),
        }
    }
}
struct Handle {
    stop: oneshot::Sender<()>,
    task: tokio::task::JoinHandle<()>,
}
pub struct LiveManager {
    view: Arc<Mutex<ConnectionView>>,
    control: tokio::sync::Mutex<Option<Handle>>,
}
impl Default for LiveManager {
    fn default() -> Self {
        Self {
            view: Arc::new(Mutex::new(ConnectionView::default())),
            control: tokio::sync::Mutex::new(None),
        }
    }
}
impl LiveManager {
    pub fn status(&self, vault: &Arc<Mutex<Vault>>) -> Result<ConnectionView, CoreError> {
        let saved = vault
            .lock()
            .map_err(|_| CoreError::Vault)?
            .revision(KEY)?
            .is_some();
        let mut state = self.view.lock().map_err(|_| CoreError::Storage)?;
        state.has_session = saved;
        Ok(state.clone())
    }
    pub async fn start(
        &self,
        path: &Path,
        db: Arc<Mutex<Database>>,
        vault: Arc<Mutex<Vault>>,
    ) -> Result<ConnectionView, CoreError> {
        let mut control = self.control.lock().await;
        if control
            .as_ref()
            .is_some_and(|handle| !handle.task.is_finished())
        {
            return Err(CoreError::Invalid);
        }
        if let Some(old) = control.take() {
            let _ = old.task.await;
        }
        let saved = { vault.lock().map_err(|_| CoreError::Vault)?.restore(KEY)? };
        let (revision, session) = saved.unwrap_or((0, Value::Null));
        let mut cmd = tokio::process::Command::new("node");
        cmd.arg(path)
            .stdin(std::process::Stdio::piped())
            .stdout(std::process::Stdio::piped())
            .stderr(std::process::Stdio::null())
            .kill_on_drop(true);
        #[cfg(windows)]
        cmd.creation_flags(0x08000000);
        let mut child = cmd.spawn().map_err(|_| CoreError::Connector)?;
        let mut input = child.stdin.take().ok_or(CoreError::Connector)?;
        let output = child.stdout.take().ok_or(CoreError::Connector)?;
        if write(
            &mut input,
            json!({"version":2,"kind":"start","revision":revision,"session":session}),
        )
        .await
        .is_err()
        {
            let _ = child.kill().await;
            return Err(CoreError::Connector);
        }
        {
            let mut state = self.view.lock().map_err(|_| CoreError::Storage)?;
            *state = ConnectionView {
                phase: "connecting".into(),
                has_session: revision > 0,
                ..Default::default()
            };
        }
        let state = self.view.clone();
        let (stop, mut rx) = oneshot::channel();
        let task = tokio::spawn(async move {
            let mut reader = BufReader::new(output);
            let mut account = None;
            let outcome:Result<(),CoreError>=async{
    loop{
     tokio::select!{
      _=&mut rx=>{let _=write(&mut input,json!({"version":2,"kind":"stop"})).await;return Ok(());}
      next=timeout(Duration::from_secs(45),read(&mut reader))=>{
       let frame=next.map_err(|_|CoreError::Timeout)??;
       apply_frame(frame,&mut input,&db,&vault,&state,&mut account).await?;
      }
     }
    }
   }.await;
            let _ = child.kill().await;
            let _ = child.wait().await;
            if let Ok(mut view) = state.lock() {
                view.qr = None;
                if outcome.is_err() {
                    if !["expired", "declined", "disconnected"].contains(&view.phase.as_str()) {
                        view.phase = "error".into();
                    }
                    view.error_code = Some("connector_failed");
                } else {
                    view.phase = "disconnected".into();
                }
            }
        });
        *control = Some(Handle { stop, task });
        self.view
            .lock()
            .map_err(|_| CoreError::Storage)
            .map(|v| v.clone())
    }
    pub async fn stop(
        &self,
        forget: bool,
        vault: &Arc<Mutex<Vault>>,
    ) -> Result<ConnectionView, CoreError> {
        let mut control = self.control.lock().await;
        if let Some(mut handle) = control.take() {
            let _ = handle.stop.send(());
            if timeout(Duration::from_secs(7), &mut handle.task)
                .await
                .is_err()
            {
                handle.task.abort();
                let _ = handle.task.await;
            }
        }
        if forget {
            vault.lock().map_err(|_| CoreError::Vault)?.forget(KEY)?;
        }
        let saved = vault
            .lock()
            .map_err(|_| CoreError::Vault)?
            .revision(KEY)?
            .is_some();
        let mut view = self.view.lock().map_err(|_| CoreError::Storage)?;
        view.phase = "disconnected".into();
        view.qr = None;
        view.error_code = None;
        view.has_session = saved;
        if forget {
            view.display_name = None;
        }
        Ok(view.clone())
    }
}
#[derive(Deserialize)]
#[serde(tag = "kind", rename_all = "snake_case", deny_unknown_fields)]
enum Frame {
    Heartbeat {
        version: u8,
    },
    Status {
        version: u8,
        phase: String,
        #[serde(rename = "code")]
        _code: Option<String>,
    },
    Qr {
        version: u8,
        image: String,
    },
    Checkpoint {
        version: u8,
        id: String,
        revision: u64,
        payload: Value,
    },
    Account {
        version: u8,
        id: String,
        #[serde(rename = "sourceId")]
        source_id: String,
        #[serde(rename = "displayName")]
        display_name: String,
    },
    Messages {
        version: u8,
        id: String,
        messages: Vec<LiveMessage>,
    },
}
impl Frame {
    fn version(&self) -> u8 {
        match self {
            Self::Heartbeat { version }
            | Self::Status { version, .. }
            | Self::Qr { version, .. }
            | Self::Checkpoint { version, .. }
            | Self::Account { version, .. }
            | Self::Messages { version, .. } => *version,
        }
    }
}
async fn write(input: &mut ChildStdin, value: Value) -> Result<(), CoreError> {
    let mut bytes =
        zeroize::Zeroizing::new(serde_json::to_vec(&value).map_err(|_| CoreError::Protocol)?);
    bytes.push(b'\n');
    timeout(Duration::from_secs(5), input.write_all(&bytes))
        .await
        .map_err(|_| CoreError::Timeout)?
        .map_err(|_| CoreError::Connector)?;
    Ok(())
}
async fn read(reader: &mut BufReader<ChildStdout>) -> Result<Frame, CoreError> {
    let mut bytes = zeroize::Zeroizing::new(Vec::new());
    let size = reader
        .take(MAX_FRAME + 1)
        .read_until(b'\n', &mut bytes)
        .await
        .map_err(|_| CoreError::Connector)?;
    if size == 0 || size as u64 > MAX_FRAME || bytes.last() != Some(&b'\n') {
        return Err(CoreError::Protocol);
    }
    let frame: Frame = serde_json::from_slice(&bytes).map_err(|_| CoreError::Protocol)?;
    if frame.version() != 2 {
        return Err(CoreError::Protocol);
    }
    Ok(frame)
}
async fn apply_frame(
    frame: Frame,
    input: &mut ChildStdin,
    db: &Arc<Mutex<Database>>,
    vault: &Arc<Mutex<Vault>>,
    state: &Arc<Mutex<ConnectionView>>,
    account: &mut Option<String>,
) -> Result<(), CoreError> {
    match &frame {
        Frame::Checkpoint { id, .. } | Frame::Account { id, .. } | Frame::Messages { id, .. }
            if uuid::Uuid::parse_str(id).is_err() =>
        {
            return Err(CoreError::Protocol);
        }
        _ => {}
    }
    let ack = match frame {
        Frame::Heartbeat { .. } => None,
        Frame::Status { phase, _code, .. } => {
            if ![
                "connecting",
                "connected",
                "scanned",
                "expired",
                "declined",
                "disconnected",
                "error",
            ]
            .contains(&phase.as_str())
                || phase == "connected" && account.is_none()
            {
                return Err(CoreError::Protocol);
            }
            let mut view = state.lock().map_err(|_| CoreError::Storage)?;
            view.qr = None;
            if let Some(code) = _code
                && let Some(history) = code.strip_prefix("history_")
                && ["waiting", "loading", "ready", "partial"].contains(&history)
            {
                view.history_state = history.into();
            }
            view.error_code = if ["error", "disconnected"].contains(&phase.as_str()) {
                Some("connector_failed")
            } else {
                None
            };
            view.phase = phase;
            None
        }
        Frame::Qr { image, .. } => {
            if account.is_some()
                || image.len() > 1_000_000
                || !image.starts_with("iVBORw0KGgo")
                || !image
                    .chars()
                    .all(|c| c.is_ascii_alphanumeric() || c == '+' || c == '/' || c == '=')
            {
                return Err(CoreError::Protocol);
            }
            let mut view = state.lock().map_err(|_| CoreError::Storage)?;
            view.phase = "qr".into();
            view.qr = Some(format!("data:image/png;base64,{image}"));
            None
        }
        Frame::Checkpoint {
            id,
            revision,
            payload,
            ..
        } => {
            vault
                .lock()
                .map_err(|_| CoreError::Vault)?
                .checkpoint(KEY, revision, payload)?;
            let mut view = state.lock().map_err(|_| CoreError::Storage)?;
            view.qr = None;
            view.has_session = true;
            Some(id)
        }
        Frame::Account {
            id,
            source_id,
            display_name,
            ..
        } => {
            if vault
                .lock()
                .map_err(|_| CoreError::Vault)?
                .revision(KEY)?
                .is_none()
            {
                return Err(CoreError::Protocol);
            }
            *account = Some(
                db.lock()
                    .map_err(|_| CoreError::Storage)?
                    .live_account(&source_id, &display_name)?,
            );
            state.lock().map_err(|_| CoreError::Storage)?.display_name = Some(display_name);
            Some(id)
        }
        Frame::Messages { id, messages, .. } => {
            let account = account.as_deref().ok_or(CoreError::Protocol)?;
            let added = db
                .lock()
                .map_err(|_| CoreError::Storage)?
                .ingest_live(account, &id, &messages)?;
            state.lock().map_err(|_| CoreError::Storage)?.received += added;
            Some(id)
        }
    };
    if let Some(id) = ack {
        if uuid::Uuid::parse_str(&id).is_err() {
            return Err(CoreError::Protocol);
        }
        write(input, json!({"version":2,"kind":"ack","id":id})).await?;
    }
    Ok(())
}
#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn public_state_has_no_checkpoint_material() {
        let value = serde_json::to_value(ConnectionView::default()).unwrap();
        assert_eq!(value["version"], 2);
        assert!(value.get("payload").is_none());
        assert!(value.get("session").is_none());
        assert!(value.get("cookies").is_none());
        assert!(value["qr"].is_null());
    }
    #[test]
    fn strict_frames_reject_credentials_in_status() {
        assert!(
            serde_json::from_value::<Frame>(
                json!({"version":2,"kind":"status","phase":"connected","cookies":{}})
            )
            .is_err()
        );
        assert!(serde_json::from_value::<Frame>(json!({"version":2,"kind":"messages","id":"x","messages":[{"threadId":"1","sourceId":"1","kind":"user","title":"x","body":"x","contentType":"text","sourceTime":1,"selfSent":false,"historical":false,"cookie":"private"}]})).is_err());
    }
}
#[cfg(all(test, windows))]
mod actor_tests {
    use super::*;
    async fn connected(manager: &LiveManager, vault: &Arc<Mutex<Vault>>) {
        timeout(Duration::from_secs(8), async {
            loop {
                if manager.status(vault).unwrap().phase == "connected" {
                    break;
                }
                tokio::time::sleep(Duration::from_millis(30)).await;
            }
        })
        .await
        .unwrap();
    }
    #[tokio::test]
    async fn private_stream_commit_ack_resume_and_stop() {
        let temp = tempfile::tempdir().unwrap();
        let db = Arc::new(Mutex::new(
            Database::open(&temp.path().join("db.sqlite3")).unwrap(),
        ));
        let vault = Arc::new(Mutex::new(
            Vault::new(temp.path().join("sessions")).unwrap(),
        ));
        let manager = LiveManager::default();
        let script = Path::new(env!("CARGO_MANIFEST_DIR")).join("../tests/g2/fixture-worker.mjs");
        manager
            .start(&script, db.clone(), vault.clone())
            .await
            .unwrap();
        connected(&manager, &vault).await;
        assert_eq!(vault.lock().unwrap().revision(KEY).unwrap(), Some(1));
        assert_eq!(manager.status(&vault).unwrap().received, 2);
        let public = serde_json::to_string(&manager.status(&vault).unwrap()).unwrap();
        assert!(!public.contains("OFFLINE_ONLY"));
        assert!(!public.contains("payload"));
        manager.stop(false, &vault).await.unwrap();
        assert_eq!(manager.status(&vault).unwrap().phase, "disconnected");
        manager
            .start(&script, db.clone(), vault.clone())
            .await
            .unwrap();
        connected(&manager, &vault).await;
        assert_eq!(vault.lock().unwrap().revision(KEY).unwrap(), Some(2));
        assert_eq!(manager.status(&vault).unwrap().received, 0);
        let snapshot = db.lock().unwrap().snapshot().unwrap();
        assert_eq!(snapshot.conversations.len(), 1);
        let cid = &snapshot.conversations[0].id;
        assert_eq!(db.lock().unwrap().messages(cid).unwrap().len(), 2);
        manager.stop(true, &vault).await.unwrap();
        assert_eq!(vault.lock().unwrap().revision(KEY).unwrap(), None);
        assert_eq!(db.lock().unwrap().messages(cid).unwrap().len(), 2);
    }
}
