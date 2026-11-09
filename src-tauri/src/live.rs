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
    pub decrypted: usize,
    pub failures: usize,
    pub encrypted_events: usize,
    pub version: u8,
    pub platform: &'static str,
    pub phase: String,
    pub qr: Option<String>,
    pub display_name: Option<String>,
    pub received: usize,
    pub has_session: bool,
    pub error_code: Option<&'static str>,
    pub history_state: String,
    pub history_restore_state: String,
    #[serde(skip)]
    pub history_background: bool,
}
impl Default for ConnectionView {
    fn default() -> Self {
        Self {
            decrypted: 0,
            failures: 0,
            encrypted_events: 0,
            version: 2,
            platform: "zalo",
            phase: "idle".into(),
            qr: None,
            display_name: None,
            received: 0,
            has_session: false,
            error_code: None,
            history_state: "idle".into(),
            history_restore_state: "idle".into(),
            history_background: false,
        }
    }
}
struct Handle {
    commands: tokio::sync::mpsc::Sender<Value>,
    stop: oneshot::Sender<()>,
    task: tokio::task::JoinHandle<()>,
}
#[derive(Clone)]
pub struct LiveManager {
    key: &'static str,
    platform: &'static str,
    view: Arc<Mutex<ConnectionView>>,
    control: Arc<tokio::sync::Mutex<Option<Handle>>>,
    desired: Arc<std::sync::atomic::AtomicBool>,
    recovery_hold: Arc<std::sync::atomic::AtomicBool>,
}
impl Default for LiveManager {
    fn default() -> Self {
        Self::new("zalo")
    }
}
impl LiveManager {
    pub fn hold_recovery(&self, hold: bool) {
        self.recovery_hold
            .store(hold, std::sync::atomic::Ordering::SeqCst);
    }
    pub async fn submit(&self, value: Value) -> Result<(), CoreError> {
        let control = self.control.lock().await;
        let handle = control
            .as_ref()
            .filter(|h| !h.task.is_finished())
            .ok_or(CoreError::Connector)?;
        handle
            .commands
            .try_send(value)
            .map_err(|_| CoreError::Connector)
    }
    pub fn new(platform: &'static str) -> Self {
        let key = if platform == "messenger" {
            "messenger-primary"
        } else {
            KEY
        };
        Self {
            key,
            platform,
            view: Arc::new(Mutex::new(ConnectionView::default())),
            control: Arc::new(tokio::sync::Mutex::new(None)),
            desired: Arc::new(std::sync::atomic::AtomicBool::new(false)),
            recovery_hold: Arc::new(std::sync::atomic::AtomicBool::new(false)),
        }
    }
}
impl LiveManager {
    pub fn status(&self, vault: &Arc<Mutex<Vault>>) -> Result<ConnectionView, CoreError> {
        let revision = vault
            .lock()
            .map_err(|_| CoreError::Vault)?
            .revision(self.key);
        let unreadable = matches!(revision, Err(CoreError::Vault));
        let saved = match revision {
            Ok(revision) => revision.is_some(),
            Err(CoreError::Vault) => false,
            Err(error) => return Err(error),
        };
        let mut state = self.view.lock().map_err(|_| CoreError::Storage)?;
        if unreadable {
            state.phase = "auth_required".into();
        }
        state.has_session = saved;
        state.platform = self.platform;
        Ok(state.clone())
    }
    pub async fn start(
        &self,
        path: &Path,
        db: Arc<Mutex<Database>>,
        vault: Arc<Mutex<Vault>>,
    ) -> Result<ConnectionView, CoreError> {
        self.start_inner(path, db, vault, false).await
    }
    async fn start_inner(
        &self,
        path: &Path,
        db: Arc<Mutex<Database>>,
        vault: Arc<Mutex<Vault>>,
        automatic: bool,
    ) -> Result<ConnectionView, CoreError> {
        let mut control = self.control.lock().await;
        if automatic && !self.desired.load(std::sync::atomic::Ordering::SeqCst) {
            return Err(CoreError::Invalid);
        }
        if !automatic {
            self.desired
                .store(true, std::sync::atomic::Ordering::SeqCst);
        }
        if control
            .as_ref()
            .is_some_and(|handle| !handle.task.is_finished())
        {
            return Err(CoreError::Invalid);
        }
        if let Some(old) = control.take() {
            let _ = old.task.await;
        }
        let saved = {
            let vault = vault.lock().map_err(|_| CoreError::Vault)?;
            match vault.restore(self.key) {
                Ok(saved) => saved,
                Err(CoreError::Vault) if !automatic => {
                    vault.forget(self.key)?;
                    None
                }
                Err(error) => return Err(error),
            }
        };
        if automatic && saved.is_none() {
            let mut view = self.view.lock().map_err(|_| CoreError::Storage)?;
            view.phase = "auth_required".into();
            view.has_session = false;
            return Ok(view.clone());
        }
        let (revision, session) = saved.unwrap_or((0, Value::Null));
        let mut cmd = tokio::process::Command::new("node");
        cmd.arg(path)
            .current_dir(
                path.parent()
                    .and_then(Path::parent)
                    .and_then(Path::parent)
                    .ok_or(CoreError::Connector)?,
            )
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
                platform: self.platform,
                has_session: revision > 0,
                ..Default::default()
            };
        }
        let state = self.view.clone();
        let key = self.key;
        let (stop, mut rx) = oneshot::channel();
        let (commands, mut command_rx) = tokio::sync::mpsc::channel::<Value>(8);
        let task = tokio::spawn(async move {
            let (frames_tx, mut frames_rx) = tokio::sync::mpsc::channel(8);
            let reader_task = tokio::spawn(async move {
                let mut reader = BufReader::new(output);
                loop {
                    let next = timeout(Duration::from_secs(45), read(&mut reader))
                        .await
                        .map_err(|_| CoreError::Timeout)
                        .and_then(|frame| frame);
                    let failed = next.is_err();
                    if frames_tx.send(next).await.is_err() || failed {
                        break;
                    }
                }
            });
            let mut account = None;
            let mut tick = tokio::time::interval(Duration::from_millis(500));
            let mut inflight: Option<(String, tokio::time::Instant, bool)> = None;
            let outcome:Result<(),CoreError>=async{
    loop{
     tokio::select!{
      Some(command)=command_rx.recv()=>{if matches!(command.get("kind").and_then(|v|v.as_str()),Some("history"|"restore_history"|"sync_history")){state.lock().map_err(|_|CoreError::Storage)?.history_state="loading".into();}write(&mut input,command).await?;}
      _=tick.tick()=>{
       if let Some(account_id)=account.as_deref() {
        if let Some((id,started,g3))=&inflight {
         let pending=if *g3 {db.lock().map_err(|_|CoreError::Storage)?.operation_pending(id)?}else{db.lock().map_err(|_|CoreError::Storage)?.outbox_pending(id)?};
         if !pending { inflight=None; }
         else if started.elapsed()>Duration::from_secs(if *g3 {150}else{40}) {
          if *g3 {db.lock().map_err(|_|CoreError::Storage)?.settle_operation(account_id,id,"unknown",None,Some("interrupted"))?;}else{db.lock().map_err(|_|CoreError::Storage)?.settle_text(account_id,id,"unknown",None)?;}
          // Stop this worker: a timed-out mutation may still be running.
          return Err(CoreError::Timeout);
         }
        }
        let ready={let view=state.lock().map_err(|_|CoreError::Storage)?;view.phase=="connected" && (view.history_state!="loading" || view.history_background)};
        if state.lock().map_err(|_|CoreError::Storage)?.phase=="connected" {
            let avatar=db.lock().map_err(|_|CoreError::Storage)?.claim_avatar(account_id)?;
            if let Some(command)=avatar {write(&mut input,command).await?;}
            if key=="zalo-primary" {
                let contacts=db.lock().map_err(|_|CoreError::Storage)?.claim_contacts(account_id)?;
                if let Some(command)=contacts {write(&mut input,command).await?;}
            }
            let requests=db.lock().map_err(|_|CoreError::Storage)?.claim_friend_requests(account_id)?;
            if let Some(command)=requests {write(&mut input,command).await?;}
        }
        if inflight.is_none() && ready {
         let item=db.lock().map_err(|_|CoreError::Storage)?.claim_text(account_id)?;
         if let Some(item)=item {
          inflight=Some((item.id.clone(),tokio::time::Instant::now(),false));
          write(&mut input,json!({"version":2,"kind":"send_text","id":item.id,"threadId":item.thread,"threadKind":item.kind,"body":item.body})).await?;
         } else {
          let command=db.lock().map_err(|_|CoreError::Storage)?.claim_operation(account_id,&*vault.lock().map_err(|_|CoreError::Vault)?)?;
          if let Some(command)=command {
            let id=command["id"].as_str().ok_or(CoreError::Protocol)?.to_string();
            inflight=Some((id,tokio::time::Instant::now(),true));write(&mut input,command).await?;
          }
         }
        }
       }
      }
      _=&mut rx=>{let _=write(&mut input,json!({"version":2,"kind":"stop"})).await;return Ok(());}
      next=frames_rx.recv()=>{
       let frame=next.ok_or(CoreError::Connector)??;
       #[cfg(debug_assertions)]
       let frame_kind=match &frame {Frame::RichMessages{..}=>"rich_messages",Frame::Patches{..}=>"patches",Frame::G3Result{..}=>"g3_result",_=>"base"};
       let applied=apply_frame(frame,&mut input,&db,&vault,&state,&mut account,key).await;
       #[cfg(debug_assertions)]
       if let Err(ref error)=applied {
         let path=std::path::Path::new(env!("CARGO_MANIFEST_DIR")).join("../.g2/apply-frame-rejected.json");
         let _=std::fs::write(path,serde_json::json!({"connector":key,"frame":frame_kind,"category":format!("{error:?}")}).to_string());
       }
       applied?;
      }
     }
    }
   }.await;
            reader_task.abort();
            #[cfg(debug_assertions)]
            if let Err(ref error) = outcome {
                let path = std::path::Path::new(env!("CARGO_MANIFEST_DIR"))
                    .join(format!("../.g2/{key}-actor-error.json"));
                let _ = std::fs::write(
                    path,
                    serde_json::json!({"category":format!("{error:?}")}).to_string(),
                );
            }
            let _ = reader_task.await;
            let _ = child.kill().await;
            let _ = child.wait().await;
            if let Some(account) = account.as_deref()
                && let Ok(db) = db.lock()
            {
                let _ = db.interrupt_sends(account);
                let _ = db.interrupt_operations(account);
                let _ = db.interrupt_contacts(account);
                let _ = db.interrupt_friend_requests(account);
            }
            if let Ok(mut view) = state.lock() {
                view.qr = None;
                if outcome.is_err() {
                    if !["auth_required", "expired", "declined", "disconnected"]
                        .contains(&view.phase.as_str())
                    {
                        view.phase = "error".into();
                    }
                    if view.phase != "auth_required" && view.error_code.is_none() {
                        view.error_code = Some("connector_failed");
                    }
                } else {
                    view.phase = "disconnected".into();
                }
            }
        });
        *control = Some(Handle {
            stop,
            task,
            commands,
        });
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
        self.hold_recovery(false);
        self.desired
            .store(false, std::sync::atomic::Ordering::SeqCst);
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
            vault
                .lock()
                .map_err(|_| CoreError::Vault)?
                .forget(self.key)?;
        }
        let saved = vault
            .lock()
            .map_err(|_| CoreError::Vault)?
            .revision(self.key)?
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
pub fn supervise(
    manager: LiveManager,
    path: std::path::PathBuf,
    db: Arc<Mutex<Database>>,
    vault: Arc<Mutex<Vault>>,
) {
    tauri::async_runtime::spawn(async move {
        // Restore saved accounts once per app launch. A deliberate disconnect stays
        // disconnected until the user connects again (or relaunches the app).
        if manager.status(&vault).is_ok_and(|view| view.has_session) {
            manager
                .desired
                .store(true, std::sync::atomic::Ordering::SeqCst);
        } else if let Ok(mut view) = manager.view.lock() {
            view.phase = "auth_required".into();
        }
        let mut stalled = None;
        let mut next = None;
        let mut attempts = 0u32;
        loop {
            tokio::time::sleep(Duration::from_secs(1)).await;
            if !manager.desired.load(std::sync::atomic::Ordering::SeqCst) {
                stalled = None;
                next = None;
                attempts = 0;
                continue;
            }
            if manager
                .recovery_hold
                .load(std::sync::atomic::Ordering::SeqCst)
            {
                stalled = None;
                next = None;
                continue;
            }
            let Ok(view) = manager.status(&vault) else {
                continue;
            };
            if !view.has_session {
                continue;
            }
            if view.phase == "connected" {
                stalled = None;
                next = None;
                attempts = 0;
                continue;
            }
            if view.phase == "connecting" {
                if !view.has_session {
                    continue;
                }
                let since = stalled.get_or_insert_with(tokio::time::Instant::now);
                if since.elapsed() < Duration::from_secs(75) {
                    continue;
                }
            } else if !["error", "disconnected", "idle"].contains(&view.phase.as_str()) {
                continue;
            }
            let when = next.get_or_insert_with(|| {
                tokio::time::Instant::now() + Duration::from_secs(2u64.pow(attempts.min(6)))
            });
            if tokio::time::Instant::now() < *when {
                continue;
            }
            {
                let mut control = manager.control.lock().await;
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
            }
            if manager.desired.load(std::sync::atomic::Ordering::SeqCst) {
                let _ = manager
                    .start_inner(&path, db.clone(), vault.clone(), true)
                    .await;
            }
            attempts = attempts.saturating_add(1);
            next = None;
            stalled = None;
        }
    });
}
#[derive(Deserialize)]
#[serde(tag = "kind", rename_all = "snake_case", deny_unknown_fields)]
enum Frame {
    FriendRequestsResult {
        version: u8,
        id: String,
        #[serde(rename = "requestId")]
        request_id: String,
        direction: crate::friend_requests::RequestDirection,
        requests: Option<Vec<crate::friend_requests::RequestProfile>>,
    },
    ContactsPage {
        version: u8,
        id: String,
        #[serde(rename = "requestId")]
        request_id: String,
        page: u32,
        contacts: Vec<crate::contacts::FriendProfile>,
        done: bool,
        #[serde(rename = "errorCode")]
        error_code: Option<String>,
    },
    AvatarResult {
        version: u8,
        id: String,
        #[serde(rename = "requestId")]
        request_id: String,
        data: Option<String>,
        #[serde(default)]
        clear: bool,
        #[serde(rename = "errorCode")]
        error_code: Option<String>,
    },
    AvatarChanged {
        version: u8,
        identities: Vec<crate::avatars::Identity>,
    },
    Receipts {
        version: u8,
        id: String,
        receipts: Vec<crate::activity::ReceiptUpdate>,
    },
    RichMessages {
        version: u8,
        id: String,
        messages: Vec<crate::rich::RichMessage>,
    },
    Patches {
        version: u8,
        id: String,
        patches: Vec<crate::rich::Patch>,
    },
    G3Result {
        version: u8,
        id: String,
        #[serde(rename = "operationId")]
        operation_id: String,
        state: String,
        #[serde(rename = "providerId")]
        provider_id: Option<String>,
        #[serde(rename = "errorCode")]
        error_code: Option<String>,
    },
    Metrics {
        version: u8,
        decrypted: usize,
        failures: usize,
        events: usize,
    },
    Conversations {
        version: u8,
        id: String,
        conversations: Vec<crate::database::LiveConversation>,
    },
    SendResult {
        version: u8,
        id: String,
        state: String,
        #[serde(rename = "providerId")]
        provider_id: Option<String>,
    },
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
            Self::ContactsPage { version, .. }
            | Self::FriendRequestsResult { version, .. }
            | Self::AvatarResult { version, .. }
            | Self::AvatarChanged { version, .. }
            | Self::Receipts { version, .. }
            | Self::RichMessages { version, .. }
            | Self::Patches { version, .. }
            | Self::G3Result { version, .. }
            | Self::Heartbeat { version }
            | Self::Metrics { version, .. }
            | Self::Conversations { version, .. }
            | Self::SendResult { version, .. }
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
    let frame: Frame = serde_json::from_slice(&bytes).map_err(|error| {
        #[cfg(debug_assertions)]
        {
            fn shape(value:&serde_json::Value)->serde_json::Value {
                use serde_json::{Value,json};
                match value {Value::Object(map)=>Value::Object(map.iter().map(|(k,v)|(k.clone(),shape(v))).collect()),Value::Array(a)=>json!({"arrayLength":a.len(),"first":a.first().map(shape)}),Value::String(s)=>json!({"stringBytes":s.len()}),Value::Null=>Value::Null,Value::Bool(_)=>json!("boolean"),Value::Number(_)=>json!("number")}
            }
            if let Ok(value)=serde_json::from_slice::<serde_json::Value>(&bytes){
                let report=serde_json::json!({"line":error.line(),"column":error.column(),"class":format!("{:?}",error.classify()),"shape":shape(&value)});
                let path=std::path::Path::new(env!("CARGO_MANIFEST_DIR")).join("../.g2/protocol-rejected-shape.json");
                let _=std::fs::write(path,report.to_string());
            }
        }
        CoreError::Protocol
    })?;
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
    key: &str,
) -> Result<(), CoreError> {
    match &frame {
        Frame::ContactsPage { id, .. }
        | Frame::FriendRequestsResult { id, .. }
        | Frame::Receipts { id, .. }
        | Frame::RichMessages { id, .. }
        | Frame::Patches { id, .. }
        | Frame::G3Result { id, .. }
        | Frame::Checkpoint { id, .. }
        | Frame::Account { id, .. }
        | Frame::Messages { id, .. }
        | Frame::Conversations { id, .. }
            if uuid::Uuid::parse_str(id).is_err() =>
        {
            return Err(CoreError::Protocol);
        }
        _ => {}
    }
    let ack = match frame {
        Frame::FriendRequestsResult {
            id,
            request_id,
            direction,
            requests,
            ..
        } => {
            if !["zalo-primary", "messenger-primary"].contains(&key) {
                return Err(CoreError::Protocol);
            }
            db.lock()
                .map_err(|_| CoreError::Storage)?
                .ingest_friend_requests(
                    account.as_deref().ok_or(CoreError::Protocol)?,
                    &request_id,
                    direction,
                    requests.as_deref(),
                )?;
            Some(id)
        }
        Frame::ContactsPage {
            id,
            request_id,
            page,
            contacts,
            done,
            error_code,
            ..
        } => {
            if key != "zalo-primary" {
                return Err(CoreError::Protocol);
            }
            db.lock().map_err(|_| CoreError::Storage)?.ingest_contacts(
                account.as_deref().ok_or(CoreError::Protocol)?,
                &request_id,
                page,
                &contacts,
                done,
                error_code.as_deref(),
            )?;
            Some(id)
        }
        Frame::AvatarResult {
            id,
            request_id,
            data,
            clear,
            error_code,
            ..
        } => {
            if uuid::Uuid::parse_str(&id).is_err() || uuid::Uuid::parse_str(&request_id).is_err() {
                return Err(CoreError::Protocol);
            }
            let account = account.as_deref().ok_or(CoreError::Protocol)?;
            let mut db = db.lock().map_err(|_| CoreError::Storage)?;
            if clear && data.is_none() {
                db.clear_avatar(account, &id, &request_id)?;
            }
            db.finish_avatar_result(
                account,
                &id,
                &request_id,
                data.as_deref(),
                error_code.as_deref(),
            )?;
            None
        }
        Frame::AvatarChanged { identities, .. } => {
            db.lock()
                .map_err(|_| CoreError::Storage)?
                .invalidate_avatars(account.as_deref().ok_or(CoreError::Protocol)?, &identities)?;
            None
        }
        Frame::Receipts { id, receipts, .. } => {
            db.lock()
                .map_err(|_| CoreError::Storage)?
                .ingest_receipts(account.as_deref().ok_or(CoreError::Protocol)?, &receipts)?;
            Some(id)
        }
        Frame::RichMessages { id, messages, .. } => {
            #[cfg(debug_assertions)]
            let diagnostic = |stage: &str| {
                let rows:Vec<_>=messages.iter().map(|r|json!({"threadBytes":r.message.thread_id.len(),"sourceBytes":r.message.source_id.len(),"titleBytes":r.message.title.len(),"senderBytes":r.message.sender_name.len(),"bodyBytes":r.message.body.len(),"type":r.message.content_type,"timestampValid":r.message.source_time>0 && r.message.source_time<=9_007_199_254_740_991,"contextBytes":r.context.to_string().len(),"replyBytes":r.reply_source.as_ref().map(|s|s.len()),"attachments":r.attachments.iter().map(|a|json!({"kind":a.kind,"keyBytes":a.source_key.len(),"nameBytes":a.name.len(),"mimeBytes":a.mime.as_ref().map(|m|m.len()),"negativeSize":a.size.is_some_and(|s|s<0),"descriptorBytes":a.descriptor.to_string().len()})).collect::<Vec<_>>()})).collect();
                let _ = std::fs::write(
                    std::path::Path::new(env!("CARGO_MANIFEST_DIR"))
                        .join("../.g2/history-frame-rejected.json"),
                    json!({"stage":stage,"rows":rows}).to_string(),
                );
            };
            #[cfg(debug_assertions)]
            if crate::rich::RichMessage::validate_batch(&messages).is_err() {
                diagnostic("rich_validation");
            }
            crate::rich::RichMessage::validate_batch(&messages)?;
            let account = account.as_deref().ok_or(CoreError::Protocol)?;
            let bases = messages
                .iter()
                .map(|m| m.message.clone())
                .collect::<Vec<_>>();
            let mut db = db.lock().map_err(|_| CoreError::Storage)?;
            let added = db.ingest_live(account, &id, &bases).inspect_err(|_| {
                #[cfg(debug_assertions)]
                diagnostic("base");
            })?;
            db.ingest_rich_metadata(
                account,
                &messages,
                &mut *vault.lock().map_err(|_| CoreError::Vault)?,
            )
            .inspect_err(|_| {
                #[cfg(debug_assertions)]
                diagnostic("metadata");
            })?;
            state.lock().map_err(|_| CoreError::Storage)?.received += added;
            Some(id)
        }
        Frame::Patches { id, patches, .. } => {
            db.lock()
                .map_err(|_| CoreError::Storage)?
                .ingest_patches(account.as_deref().ok_or(CoreError::Protocol)?, &patches)?;
            Some(id)
        }
        Frame::G3Result {
            id,
            operation_id,
            state: result,
            provider_id,
            error_code,
            ..
        } => {
            let account = account.as_deref().ok_or(CoreError::Protocol)?;
            let path = if result == "accepted" {
                db.lock()
                    .map_err(|_| CoreError::Storage)?
                    .download_image_path(account, &operation_id)?
            } else {
                None
            };
            let mut result = result;
            let mut error_code = error_code;
            if let Some(path) = path {
                let converted =
                    tokio::task::spawn_blocking(move || crate::image_decode::normalize_file(&path))
                        .await;
                if !matches!(converted, Ok(Ok(()))) {
                    result = "failed".into();
                    error_code = Some(
                        if matches!(converted, Ok(Err(CoreError::DiskFull))) {
                            "disk_full"
                        } else {
                            "invalid_media"
                        }
                        .into(),
                    );
                }
            }
            db.lock()
                .map_err(|_| CoreError::Storage)?
                .settle_operation(
                    account,
                    &operation_id,
                    &result,
                    provider_id.as_deref(),
                    error_code.as_deref(),
                )?;
            Some(id)
        }
        Frame::Metrics {
            decrypted,
            failures,
            events,
            ..
        } => {
            let mut view = state.lock().map_err(|_| CoreError::Storage)?;
            view.decrypted = decrypted;
            view.failures = failures;
            view.encrypted_events = events;
            None
        }
        Frame::Conversations {
            id, conversations, ..
        } => {
            db.lock()
                .map_err(|_| CoreError::Storage)?
                .ingest_conversations(
                    account.as_deref().ok_or(CoreError::Protocol)?,
                    &conversations,
                )?;
            Some(id)
        }
        Frame::SendResult {
            id,
            state: result,
            provider_id,
            ..
        } => {
            if uuid::Uuid::parse_str(&id).is_err() {
                return Err(CoreError::Protocol);
            }
            db.lock().map_err(|_| CoreError::Storage)?.settle_text(
                account.as_deref().ok_or(CoreError::Protocol)?,
                &id,
                &result,
                provider_id.as_deref(),
            )?;
            None
        }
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
                "auth_required",
            ]
            .contains(&phase.as_str())
                || phase == "connected" && account.is_none()
            {
                return Err(CoreError::Protocol);
            }
            // A rejected session must not be retried on every restart. Remove only
            // credentials; the account, messages and pending sends stay in the DB.
            if phase == "auth_required" {
                vault.lock().map_err(|_| CoreError::Vault)?.forget(key)?;
            }
            let mut view = state.lock().map_err(|_| CoreError::Storage)?;
            view.qr = None;
            if let Some(restore) = _code
                .as_deref()
                .and_then(|code| code.strip_prefix("history_restore_"))
                && ["loading", "ready", "failed", "unconfirmed"].contains(&restore)
            {
                view.history_restore_state = restore.into();
            }
            if _code.as_deref() == Some("history_background_loading") {
                view.history_state = "loading".into();
                view.history_background = true;
            }
            if let Some(code) = &_code
                && let Some(history) = code.strip_prefix("history_")
                && ["waiting", "loading", "ready", "partial", "empty"].contains(&history)
            {
                view.history_state = history.into();
                view.history_background = false;
            }
            view.error_code = if ["error", "disconnected"].contains(&phase.as_str()) {
                Some(if _code.as_deref() == Some("browser_unavailable") {
                    "browser_unavailable"
                } else {
                    "connector_failed"
                })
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
                .checkpoint(key, revision, payload)?;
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
                .revision(key)?
                .is_none()
            {
                return Err(CoreError::Protocol);
            }
            *account = Some(
                db.lock()
                    .map_err(|_| CoreError::Storage)?
                    .provider_account(
                        state.lock().map_err(|_| CoreError::Storage)?.platform,
                        &source_id,
                        &display_name,
                    )?,
            );
            db.lock()
                .map_err(|_| CoreError::Storage)?
                .notification_session(
                    account.as_deref().ok_or(CoreError::Protocol)?,
                    std::time::SystemTime::now()
                        .duration_since(std::time::UNIX_EPOCH)
                        .map_err(|_| CoreError::Storage)?
                        .as_millis() as i64,
                );
            state.lock().map_err(|_| CoreError::Storage)?.display_name = Some(display_name);
            if key == "zalo-primary" {
                db.lock()
                    .map_err(|_| CoreError::Storage)?
                    .queue_contact_sync(account.as_deref().ok_or(CoreError::Protocol)?, false)?;
            }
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
    #[tokio::test]
    async fn startup_restores_both_accounts_but_respects_manual_disconnect() {
        let temp = tempfile::tempdir().unwrap();
        let db = Arc::new(Mutex::new(
            Database::open(&temp.path().join("db.sqlite3")).unwrap(),
        ));
        let vault = Arc::new(Mutex::new(
            Vault::new(temp.path().join("sessions")).unwrap(),
        ));
        let script = Path::new(env!("CARGO_MANIFEST_DIR")).join("../tests/g2/fixture-worker.mjs");
        let managers = [LiveManager::new("messenger"), LiveManager::new("zalo")];
        for manager in &managers {
            vault
                .lock()
                .unwrap()
                .checkpoint(manager.key, 1, json!({"fixture":true}))
                .unwrap();
            supervise(manager.clone(), script.clone(), db.clone(), vault.clone());
        }
        for manager in &managers {
            connected(manager, &vault).await;
        }
        // Simulate an unexpected worker exit without the manual-stop flag.
        let handle = managers[0].control.lock().await.take().unwrap();
        let _ = handle.stop.send(());
        handle.task.await.unwrap();
        assert!(
            managers[0]
                .desired
                .load(std::sync::atomic::Ordering::SeqCst)
        );
        connected(&managers[0], &vault).await;
        assert_eq!(managers[1].status(&vault).unwrap().phase, "connected");
        for manager in &managers {
            manager.stop(false, &vault).await.unwrap();
        }
        tokio::time::sleep(Duration::from_secs(3)).await;
        for manager in &managers {
            assert_eq!(manager.status(&vault).unwrap().phase, "disconnected");
            assert!(manager.status(&vault).unwrap().has_session);
        }
    }

    #[tokio::test]
    async fn startup_without_session_requests_login_and_rejected_session_is_not_retried() {
        let temp = tempfile::tempdir().unwrap();
        let db = Arc::new(Mutex::new(
            Database::open(&temp.path().join("db.sqlite3")).unwrap(),
        ));
        let vault = Arc::new(Mutex::new(
            Vault::new(temp.path().join("sessions")).unwrap(),
        ));
        let script =
            Path::new(env!("CARGO_MANIFEST_DIR")).join("../tests/g2/rejected-session-worker.mjs");
        let fresh = LiveManager::new("zalo");
        supervise(fresh.clone(), script.clone(), db.clone(), vault.clone());
        tokio::time::sleep(Duration::from_millis(100)).await;
        assert_eq!(fresh.status(&vault).unwrap().phase, "auth_required");
        assert!(!fresh.desired.load(std::sync::atomic::Ordering::SeqCst));
        let rejected = LiveManager::new("messenger");
        vault
            .lock()
            .unwrap()
            .checkpoint(rejected.key, 1, json!({"fixture":true}))
            .unwrap();
        supervise(rejected.clone(), script, db, vault.clone());
        timeout(Duration::from_secs(8), async {
            loop {
                if rejected.status(&vault).unwrap().phase == "auth_required" {
                    break;
                }
                tokio::time::sleep(Duration::from_millis(30)).await;
            }
        })
        .await
        .unwrap();
        tokio::time::sleep(Duration::from_secs(3)).await;
        assert_eq!(rejected.status(&vault).unwrap().phase, "auth_required");
        assert!(!rejected.status(&vault).unwrap().has_session);
        rejected.stop(false, &vault).await.unwrap();
    }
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
        let send_id = db
            .lock()
            .unwrap()
            .queue_text(
                crate::domain::DraftInput {
                    version: 1,
                    conversation_id: cid.clone(),
                    body: "Offline outbox test".into(),
                },
                &uuid::Uuid::new_v4().to_string(),
            )
            .unwrap();
        timeout(Duration::from_secs(5), async {
            loop {
                if db
                    .lock()
                    .unwrap()
                    .outbox(cid)
                    .unwrap()
                    .iter()
                    .any(|item| item.id == send_id && item.state == "accepted")
                {
                    break;
                }
                tokio::time::sleep(Duration::from_millis(30)).await;
            }
        })
        .await
        .unwrap();
        manager.stop(true, &vault).await.unwrap();
        assert_eq!(vault.lock().unwrap().revision(KEY).unwrap(), None);
        assert_eq!(db.lock().unwrap().messages(cid).unwrap().len(), 2);
    }
}

#[cfg(all(test, windows))]
mod dual_provider_tests {
    use super::*;
    async fn wait_phase(manager: &LiveManager, vault: &Arc<Mutex<Vault>>, phase: &str) {
        timeout(Duration::from_secs(8), async {
            loop {
                if manager.status(vault).unwrap().phase == phase {
                    break;
                }
                tokio::time::sleep(Duration::from_millis(20)).await;
            }
        })
        .await
        .unwrap();
    }
    #[tokio::test]
    async fn both_providers_resume_deduplicate_and_do_not_retry_interrupted_mutations() {
        let temp = tempfile::tempdir().unwrap();
        let db = Arc::new(Mutex::new(
            Database::open(&temp.path().join("dual.db")).unwrap(),
        ));
        let vault = Arc::new(Mutex::new(
            Vault::new(temp.path().join("sessions")).unwrap(),
        ));
        let script = Path::new(env!("CARGO_MANIFEST_DIR")).join("../tests/g2/fixture-worker.mjs");
        let managers = [LiveManager::new("messenger"), LiveManager::new("zalo")];
        for manager in &managers {
            manager
                .start(&script, db.clone(), vault.clone())
                .await
                .unwrap();
            wait_phase(manager, &vault, "connected").await;
        }
        let snapshot = db.lock().unwrap().snapshot().unwrap();
        assert_eq!(snapshot.conversations.len(), 2);
        let messenger = snapshot
            .conversations
            .iter()
            .find(|c| matches!(c.platform, crate::domain::Platform::Messenger))
            .unwrap();
        let zalo = snapshot
            .conversations
            .iter()
            .find(|c| matches!(c.platform, crate::domain::Platform::Zalo))
            .unwrap();
        assert_ne!(messenger.id, zalo.id);
        db.lock()
            .unwrap()
            .save_draft(crate::domain::DraftInput {
                version: 1,
                conversation_id: zalo.id.clone(),
                body: "Draft survives worker restart".into(),
            })
            .unwrap();
        let send = db
            .lock()
            .unwrap()
            .queue_text(
                crate::domain::DraftInput {
                    version: 1,
                    conversation_id: messenger.id.clone(),
                    body: "Synthetic disconnect during dispatch".into(),
                },
                &uuid::Uuid::new_v4().to_string(),
            )
            .unwrap();
        wait_phase(&managers[0], &vault, "error").await;
        assert!(
            db.lock()
                .unwrap()
                .outbox(&messenger.id)
                .unwrap()
                .iter()
                .any(|r| r.id == send && r.state == "unknown")
        );
        assert_eq!(managers[1].status(&vault).unwrap().phase, "connected");
        for manager in &managers {
            manager.stop(false, &vault).await.unwrap();
            manager
                .start(&script, db.clone(), vault.clone())
                .await
                .unwrap();
            wait_phase(manager, &vault, "connected").await;
            assert_eq!(manager.status(&vault).unwrap().received, 0);
        }
        for c in [&messenger, &zalo] {
            assert_eq!(db.lock().unwrap().messages(&c.id).unwrap().len(), 2);
            assert_eq!(c.unread, 1);
        }
        assert_eq!(
            db.lock().unwrap().draft(&zalo.id).unwrap(),
            "Draft survives worker restart"
        );
        assert!(db.lock().unwrap().outbox(&zalo.id).unwrap().is_empty());
        assert!(
            db.lock()
                .unwrap()
                .outbox(&messenger.id)
                .unwrap()
                .iter()
                .any(|r| r.id == send && r.state == "unknown")
        );
        for manager in &managers {
            manager.stop(true, &vault).await.unwrap();
        }
    }
}
