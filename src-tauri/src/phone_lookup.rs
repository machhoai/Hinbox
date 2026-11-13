use crate::{
    AppState,
    contacts::OpenContact,
    database::Database,
    domain::{Platform, check_version},
    error::{AppError, CoreError},
};
use serde::{Deserialize, Serialize};
use std::time::{Duration, Instant};

pub(crate) struct PhoneLookupGrant {
    id: String,
    pub(crate) account: String,
    pub(crate) source: String,
    name: String,
    expires: Instant,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct PhoneLookupView {
    #[serde(flatten)]
    result: PhoneLookupResult,
    lookup_id: Option<String>,
}

fn active_zalo(db: &Database, account: &str) -> Result<(), CoreError> {
    if !matches!(db.directory_account(account)?, (Platform::Zalo, true)) {
        return Err(CoreError::Invalid);
    }
    Ok(())
}

#[derive(Deserialize, Serialize)]
#[serde(tag = "status", rename_all = "snake_case", deny_unknown_fields)]
pub enum PhoneLookupResult {
    #[serde(rename_all = "camelCase")]
    Found {
        source_id: String,
        name: String,
        avatar_available: bool,
    },
    Unavailable,
    Offline,
    SessionExpired,
    RateLimited,
    Timeout,
    Busy,
}

impl PhoneLookupResult {
    pub(crate) fn validate(&self) -> Result<(), CoreError> {
        if let Self::Found {
            source_id, name, ..
        } = self
            && (source_id.is_empty()
                || source_id.len() > 32
                || !source_id.bytes().all(|b| b.is_ascii_digit())
                || source_id.bytes().all(|b| b == b'0')
                || name.len() > 1024
                || name.chars().any(char::is_control))
        {
            return Err(CoreError::Protocol);
        }
        Ok(())
    }
}

fn normalize_phone(input: &str) -> Option<String> {
    if input.len() > 64 {
        return None;
    }
    let compact: String = input
        .chars()
        .filter(|c| !matches!(c, ' ' | '-' | '.'))
        .collect();
    let digits = compact
        .strip_prefix("+84")
        .or_else(|| compact.strip_prefix("84"))
        .or_else(|| compact.strip_prefix('0'))?;
    let bytes = digits.as_bytes();
    if bytes.len() != 9
        || !matches!(bytes[0], b'3' | b'5' | b'7' | b'8' | b'9')
        || !bytes.iter().all(u8::is_ascii_digit)
    {
        return None;
    }
    Some(format!("84{digits}"))
}

#[tauri::command]
pub async fn lookup_zalo_phone(
    version: u8,
    account_id: String,
    phone: String,
    state: tauri::State<'_, AppState>,
) -> Result<PhoneLookupView, AppError> {
    check_version(version)?;
    let phone = normalize_phone(&phone).ok_or(AppError {
        code: "invalid_phone",
        message: "Nhập số di động Việt Nam hợp lệ.",
        retryable: false,
    })?;
    {
        let db = state.db.lock().map_err(|_| CoreError::Storage)?;
        active_zalo(&db, &account_id)?;
    }
    let result = state.live.lookup_phone(account_id.clone(), phone).await;
    let lookup_id = if let PhoneLookupResult::Found {
        source_id, name, ..
    } = &result
    {
        let id = uuid::Uuid::new_v4().to_string();
        *state.phone_lookup.lock().map_err(|_| CoreError::Storage)? = Some(PhoneLookupGrant {
            id: id.clone(),
            account: account_id,
            source: source_id.clone(),
            name: name.clone(),
            expires: Instant::now() + Duration::from_secs(300),
        });
        Some(id)
    } else {
        None
    };
    Ok(PhoneLookupView { result, lookup_id })
}

pub(crate) fn with_lookup<T>(
    state: &AppState,
    lookup_id: &str,
    action: impl FnOnce(&mut Database, &PhoneLookupGrant) -> Result<T, CoreError>,
) -> Result<T, AppError> {
    let grant = state.phone_lookup.lock().map_err(|_| CoreError::Storage)?;
    let grant = grant
        .as_ref()
        .filter(|grant| grant.id == lookup_id && Instant::now() < grant.expires)
        .ok_or(AppError {
            code: "lookup_expired",
            message: "Kết quả đã hết hạn. Hãy tra cứu lại.",
            retryable: false,
        })?;
    let mut db = state.db.lock().map_err(|_| CoreError::Storage)?;
    active_zalo(&db, &grant.account)?;
    Ok(action(&mut db, grant)?)
}

#[tauri::command]
pub fn open_zalo_phone_chat(
    version: u8,
    lookup_id: String,
    state: tauri::State<'_, AppState>,
) -> Result<OpenContact, AppError> {
    check_version(version)?;
    with_lookup(&state, &lookup_id, |db, grant| {
        db.open_peer(
            &grant.account,
            grant.source.clone(),
            grant.name.clone(),
            String::new(),
        )
    })
}

#[tauri::command]
pub fn get_zalo_phone_avatar(
    version: u8,
    lookup_id: String,
    refresh: bool,
    state: tauri::State<'_, AppState>,
) -> Result<crate::avatars::AvatarView, AppError> {
    check_version(version)?;
    with_lookup(&state, &lookup_id, |db, grant| {
        db.avatar_identity(&grant.account, &grant.source, "user", refresh)
    })
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn vietnamese_mobile_formats_share_one_canonical_value() {
        for input in ["0912345678", "84912345678", "+84 912-345.678"] {
            assert_eq!(normalize_phone(input).as_deref(), Some("84912345678"));
        }
        for input in [
            "091234567",
            "+840912345678",
            "0241234567",
            "0912345678x",
            "090１２３４５６７",
        ] {
            assert!(normalize_phone(input).is_none());
        }
    }
}
