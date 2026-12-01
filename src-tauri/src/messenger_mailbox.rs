use std::{process::Stdio, time::Duration};

use rusqlite::{OptionalExtension, params};
use serde::{Deserialize, Serialize};
use tauri::Manager;
use tokio::io::{AsyncReadExt, AsyncWriteExt};

use crate::{
    AppState, check_version,
    error::{AppError, CoreError},
};

#[derive(Deserialize, Serialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
struct MailboxThread {
    id: String,
    #[serde(default, skip_serializing)]
    source_id: String,
    #[serde(default, skip_serializing)]
    kind: String,
    #[serde(skip_deserializing)]
    conversation_id: Option<String>,
    name: String,
    preview: String,
    updated_at: i64,
    encrypted: bool,
    messages: Vec<MailboxMessage>,
}

#[derive(Deserialize, Serialize)]
#[serde(deny_unknown_fields)]
struct MailboxMessage {
    text: String,
    time: i64,
}

#[derive(Deserialize, Serialize)]
#[serde(deny_unknown_fields)]
pub(crate) struct MailboxSnapshot {
    threads: Vec<MailboxThread>,
    complete: bool,
}

fn credentials(
    state: &AppState,
    fields: Option<serde_json::Value>,
    include_history: bool,
) -> Result<zeroize::Zeroizing<Vec<u8>>, CoreError> {
    let (_, session) = state
        .vault
        .lock()
        .map_err(|_| CoreError::Vault)?
        .restore("messenger-primary")?
        .ok_or(CoreError::Connector)?;
    let mut payload = fields.unwrap_or_else(|| serde_json::json!({}));
    payload["cookies"] = session["cookies"].clone();
    if include_history && let Some(history) = session.get("historyDevice") {
        payload["historyDevice"] = history.clone();
    }
    let mut input =
        zeroize::Zeroizing::new(serde_json::to_vec(&payload).map_err(|_| CoreError::Protocol)?);
    input.push(b'\n');
    Ok(input)
}

#[derive(Deserialize, Serialize)]
#[serde(rename_all = "snake_case")]
pub(crate) enum MessengerFolder {
    Pending,
    Spam,
    Archived,
}

pub(crate) async fn run_messenger_reader(
    app: &tauri::AppHandle,
    state: &AppState,
    command_arg: &str,
    fields: Option<serde_json::Value>,
) -> Result<(String, Vec<u8>), CoreError> {
    let _run = state
        .messenger_mailbox
        .try_lock()
        .map_err(|_| CoreError::Connector)?;
    let long_request = command_arg == "--g47-mailbox-history";
    let input = credentials(state, fields, command_arg == "--g49-read-theme")?;
    let mut command = tokio::process::Command::new(
        if cfg!(debug_assertions) {
            std::path::Path::new(env!("CARGO_MANIFEST_DIR")).join("../connectors")
        } else {
            app.path()
                .resource_dir()
                .map_err(|_| CoreError::Connector)?
                .join("_up_/connectors")
        }
        .join("messenger-probe/bin/messenger-g2.exe"),
    );
    #[cfg(windows)]
    command.creation_flags(0x08000000);
    let mut child = command
        .arg(command_arg)
        .kill_on_drop(true)
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .stderr(Stdio::null())
        .spawn()
        .map_err(|_| CoreError::Connector)?;
    let mut stdin = child.stdin.take().ok_or(CoreError::Connector)?;
    let stdout = child.stdout.take().ok_or(CoreError::Connector)?;
    const LIMIT: u64 = 8 * 1024 * 1024;
    let output = tokio::time::timeout(
        Duration::from_secs(if long_request { 85 } else { 70 }),
        async {
            stdin
                .write_all(&input)
                .await
                .map_err(|_| CoreError::Connector)?;
            drop(stdin);
            let mut output = Vec::new();
            stdout
                .take(LIMIT + 1)
                .read_to_end(&mut output)
                .await
                .map_err(|_| CoreError::Connector)?;
            if output.len() as u64 > LIMIT {
                return Err(CoreError::Protocol);
            }
            if !child
                .wait()
                .await
                .map_err(|_| CoreError::Connector)?
                .success()
            {
                return Err(CoreError::Connector);
            }
            Ok(output)
        },
    )
    .await
    .map_err(|_| CoreError::Connector)??;
    let owner = |value: &[u8]| {
        serde_json::from_slice::<serde_json::Value>(value)
            .ok()
            .and_then(|data| data["cookies"]["c_user"].as_str().map(str::to_owned))
    };
    let account = owner(&input).ok_or(CoreError::Connector)?;
    if owner(&credentials(state, None, false)?).as_deref() != Some(account.as_str()) {
        return Err(CoreError::Connector);
    }
    Ok((account, output))
}

#[tauri::command]
pub(crate) async fn read_messenger_mailbox(
    version: u8,
    folder: MessengerFolder,
    app: tauri::AppHandle,
    state: tauri::State<'_, AppState>,
) -> Result<MailboxSnapshot, AppError> {
    check_version(version)?;
    let command_arg = match folder {
        MessengerFolder::Pending => "--g47-read-pending",
        MessengerFolder::Spam => "--g47-read-spam",
        MessengerFolder::Archived => "--g47-read-archived",
    };
    let (account, output) = run_messenger_reader(&app, &state, command_arg, None).await?;
    let mut mailbox: MailboxSnapshot =
        serde_json::from_slice(&output).map_err(|_| CoreError::Connector)?;
    let db = state.db.lock().map_err(|_| CoreError::Storage)?;
    let mut matched = db
        .connection
        .prepare_cached(
            "SELECT c.id FROM accounts a JOIN conversations c ON c.account_id=a.id
         WHERE a.platform='messenger' AND a.source_id=?1 AND a.fixture=0
           AND c.source_id=?2 AND c.kind=?3 AND c.fixture=0
           AND EXISTS (SELECT 1 FROM messages m WHERE m.conversation_id=c.id AND m.fixture=0)",
        )
        .map_err(CoreError::from)?;
    for thread in &mut mailbox.threads {
        if !thread.source_id.is_empty() {
            thread.conversation_id = matched
                .query_row(params![account, thread.source_id, thread.kind], |row| {
                    row.get(0)
                })
                .optional()
                .map_err(CoreError::from)?;
        }
    }
    Ok(mailbox)
}

#[derive(Deserialize, Serialize)]
#[serde(deny_unknown_fields)]
struct MailboxHistoryCursor {
    id: String,
    time: i64,
}

#[derive(Deserialize, Serialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
struct MailboxHistoryMessage {
    id: String,
    text: String,
    time: i64,
    recalled: bool,
    has_media: bool,
}

#[derive(Deserialize, Serialize)]
#[serde(deny_unknown_fields)]
pub(crate) struct MailboxHistoryPage {
    messages: Vec<MailboxHistoryMessage>,
    next: Option<MailboxHistoryCursor>,
    complete: bool,
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
pub(crate) struct MailboxHistoryRequest {
    folder: MessengerFolder,
    thread: String,
    before: Option<MailboxHistoryCursor>,
}

#[tauri::command]
pub(crate) async fn read_messenger_mailbox_history(
    version: u8,
    request: MailboxHistoryRequest,
    app: tauri::AppHandle,
    state: tauri::State<'_, AppState>,
) -> Result<MailboxHistoryPage, AppError> {
    check_version(version)?;
    if !request
        .thread
        .parse::<i64>()
        .is_ok_and(|key| key > 0 && key.to_string() == request.thread)
        || request
            .before
            .as_ref()
            .is_some_and(|cursor| cursor.time <= 0 || cursor.id.is_empty() || cursor.id.len() > 512)
    {
        return Err(CoreError::Invalid.into());
    }
    let (_, output) = run_messenger_reader(
        &app, &state, "--g47-mailbox-history",
        Some(serde_json::json!({"folder":request.folder,"thread":request.thread,"before":request.before})),
    ).await?;
    serde_json::from_slice(&output).map_err(|_| CoreError::Connector.into())
}
