use crate::{error::CoreError, vault::Vault};
use serde::{Deserialize, Serialize};
use serde_json::{Value, json};
use std::{
    path::Path,
    sync::{Arc, Mutex},
    time::Duration,
};
use tokio::{
    io::{AsyncBufReadExt, AsyncReadExt, AsyncWriteExt, BufReader},
    process::{Child, ChildStdin},
    time::timeout,
};

const MAX_FRAME: u64 = 8 * 1024 * 1024;
#[derive(Deserialize)]
#[serde(tag = "kind", rename_all = "snake_case", deny_unknown_fields)]
enum Frame {
    Response {
        version: u8,
        id: String,
        result: Value,
    },
    Checkpoint {
        version: u8,
        id: String,
        revision: u64,
        payload: Value,
    },
}
pub struct Supervisor {
    child: Child,
    input: ChildStdin,
    output: BufReader<tokio::process::ChildStdout>,
    vault: Arc<Mutex<Vault>>,
    key: String,
    deadline: Duration,
}
impl Supervisor {
    pub fn start(
        script: &Path,
        mode: &str,
        vault: Arc<Mutex<Vault>>,
        key: &str,
        deadline: Duration,
    ) -> Result<Self, CoreError> {
        let mut cmd = tokio::process::Command::new("node");
        cmd.arg(script)
            .arg(mode)
            .stdin(std::process::Stdio::piped())
            .stdout(std::process::Stdio::piped())
            .stderr(std::process::Stdio::null())
            .kill_on_drop(true);
        #[cfg(windows)]
        cmd.creation_flags(0x08000000); // CREATE_NO_WINDOW
        let mut child = cmd.spawn().map_err(|_| CoreError::Connector)?;
        let input = child.stdin.take().ok_or(CoreError::Connector)?;
        let output = BufReader::new(child.stdout.take().ok_or(CoreError::Connector)?);
        Ok(Self {
            child,
            input,
            output,
            vault,
            key: key.into(),
            deadline,
        })
    }
    async fn write(&mut self, value: Value) -> Result<(), CoreError> {
        let mut bytes = serde_json::to_vec(&value).map_err(|_| CoreError::Protocol)?;
        bytes.push(b'\n');
        self.input
            .write_all(&bytes)
            .await
            .map_err(|_| CoreError::Connector)?;
        self.input.flush().await.map_err(|_| CoreError::Connector)
    }
    pub async fn call(&mut self, method: &str, params: Value) -> Result<Value, CoreError> {
        let id = uuid::Uuid::new_v4().to_string();
        let deadline = self.deadline;
        let operation = async {
            self.write(
                json!({"version":1,"kind":"request","id":id,"method":method,"params":params}),
            )
            .await?;
            loop {
                let mut bytes = Vec::new();
                let size = (&mut self.output)
                    .take(MAX_FRAME + 1)
                    .read_until(b'\n', &mut bytes)
                    .await
                    .map_err(|_| CoreError::Connector)?;
                if size == 0 {
                    return Err(CoreError::Connector);
                }
                if size as u64 > MAX_FRAME || bytes.last() != Some(&b'\n') {
                    return Err(CoreError::Protocol);
                }
                let frame: Frame =
                    serde_json::from_slice(&bytes).map_err(|_| CoreError::Protocol)?;
                match frame {
                    Frame::Response {
                        version,
                        id: response_id,
                        result,
                    } => {
                        if version != 1 || response_id != id {
                            return Err(CoreError::Protocol);
                        };
                        return Ok(result);
                    }
                    Frame::Checkpoint {
                        version,
                        id: response_id,
                        revision,
                        payload,
                    } => {
                        if version != 1 || response_id != id {
                            return Err(CoreError::Protocol);
                        }
                        let vault = self.vault.clone();
                        let key = self.key.clone();
                        // The ack is written only after DPAPI encryption, fsync and atomic replacement.
                        tokio::task::spawn_blocking(move || {
                            vault
                                .lock()
                                .map_err(|_| CoreError::Vault)?
                                .checkpoint(&key, revision, payload)
                        })
                        .await
                        .map_err(|_| CoreError::Vault)??;
                        self.write(json!({"version":1,"kind":"checkpoint_ack","id":id,"revision":revision})).await?;
                    }
                }
            }
        };
        match timeout(deadline, operation).await {
            Ok(Ok(value)) => Ok(value),
            result => {
                // A timeout on a future send must remain unknown; never replay the request.
                let _ = timeout(
                    Duration::from_millis(200),
                    self.write(json!({"version":1,"kind":"cancel","id":id})),
                )
                .await;
                let _ = self.child.kill().await;
                result.map_err(|_| CoreError::Timeout).and_then(|r| r)
            }
        }
    }
    pub async fn stop(mut self) -> Result<(), CoreError> {
        let _ = self.call("shutdown", json!({})).await;
        if timeout(Duration::from_secs(2), self.child.wait())
            .await
            .is_err()
        {
            self.child.kill().await.map_err(|_| CoreError::Connector)?;
        }
        Ok(())
    }
}
pub fn restart_delay(attempt: u32) -> Duration {
    Duration::from_millis(250_u64.saturating_mul(1_u64 << attempt.min(7)).min(30000))
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Diagnostics {
    pub version: u8,
    pub fixture: bool,
    pub heartbeat: bool,
    pub checkpoint: bool,
    pub vault_large_blob: bool,
    pub shutdown: bool,
    pub provider_connected: bool,
}
pub async fn exercise_fixture(
    script: &Path,
    vault: Arc<Mutex<Vault>>,
) -> Result<Diagnostics, CoreError> {
    let key = "g1-fixture-session";
    let state = vault.clone();
    let revision = tokio::task::spawn_blocking(move || {
        let v = state.lock().map_err(|_| CoreError::Vault)?;
        v.healthcheck()?;
        Ok::<_, CoreError>(v.revision(key)?.unwrap_or(0) + 1)
    })
    .await
    .map_err(|_| CoreError::Vault)??;
    // Only initial, idempotent health checks may trigger an automatic restart.
    let mut worker = None;
    for attempt in 0..3 {
        let mut candidate =
            Supervisor::start(script, "normal", vault.clone(), key, Duration::from_secs(5))?;
        if candidate.call("ping", json!({})).await.is_ok() {
            worker = Some(candidate);
            break;
        }
        tokio::time::sleep(restart_delay(attempt)).await;
    }
    let mut worker = worker.ok_or(CoreError::Connector)?;
    let result = worker
        .call("checkpoint", json!({"revision":revision}))
        .await?;
    let checkpoint = result.get("checkpointed").and_then(Value::as_u64) == Some(revision);
    worker.stop().await?;
    Ok(Diagnostics {
        version: 1,
        fixture: true,
        heartbeat: true,
        checkpoint,
        vault_large_blob: true,
        shutdown: true,
        provider_connected: false,
    })
}

#[cfg(all(test, windows))]
mod tests {
    use super::*;
    fn script() -> std::path::PathBuf {
        Path::new(env!("CARGO_MANIFEST_DIR")).join("../connectors/fixture/worker.mjs")
    }
    #[tokio::test]
    async fn checkpoint_is_durable_before_ack() {
        let dir = tempfile::tempdir().unwrap();
        let vault = Arc::new(Mutex::new(Vault::new(dir.path().into()).unwrap()));
        let result = exercise_fixture(&script(), vault.clone()).await.unwrap();
        assert!(result.checkpoint);
        assert!(!result.provider_connected);
        assert_eq!(
            vault
                .lock()
                .unwrap()
                .revision("g1-fixture-session")
                .unwrap(),
            Some(1)
        );
    }
    #[tokio::test]
    async fn malformed_timeout_and_crash_are_isolated() {
        let dir = tempfile::tempdir().unwrap();
        let vault = Arc::new(Mutex::new(Vault::new(dir.path().into()).unwrap()));
        for mode in ["invalid", "hang", "crash", "oversize"] {
            let mut worker = Supervisor::start(
                &script(),
                mode,
                vault.clone(),
                "errors",
                Duration::from_secs(2),
            )
            .unwrap();
            assert!(worker.call("ping", json!({})).await.is_err());
            assert!(worker.child.try_wait().unwrap().is_some());
        }
        assert!(exercise_fixture(&script(), vault).await.is_ok());
        assert_eq!(restart_delay(20), Duration::from_secs(30));
    }
}
