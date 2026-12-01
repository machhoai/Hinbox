use rusqlite::{OptionalExtension, params};
use serde::{Deserialize, Serialize};

use crate::{
    AppState, check_version,
    error::{AppError, CoreError},
    messenger_mailbox::run_messenger_reader,
};

#[derive(Deserialize, Serialize)]
#[serde(deny_unknown_fields)]
struct Variant {
    colors: Vec<String>,
    image: Option<String>,
    #[serde(rename = "bubbleColors")]
    bubble_colors: Option<Vec<String>>,
    accent: Option<String>,
    #[serde(rename = "textColors")]
    text_colors: Option<TextColors>,
    surfaces: Option<Surfaces>,
    #[serde(rename = "icon", default, skip_serializing)]
    _catalog_icon: Option<String>,
}

#[derive(Deserialize, Serialize)]
#[serde(deny_unknown_fields)]
struct Surfaces {
    incoming: Vec<String>,
    composer: Option<String>,
    input: Option<String>,
}

#[derive(Deserialize, Serialize)]
#[serde(deny_unknown_fields)]
struct TextColors {
    outgoing: Option<String>,
    incoming: Option<String>,
}

#[derive(Deserialize, Serialize)]
#[serde(deny_unknown_fields)]
pub(crate) struct ConversationTheme {
    light: Option<Variant>,
    dark: Option<Variant>,
    #[serde(default, rename = "themeId", alias = "theme_id")]
    theme_id: String,
    #[serde(rename = "quickEmoji")]
    quick_emoji: Option<String>,
    #[serde(rename = "quickImage")]
    quick_image: Option<String>,
    #[serde(default, skip_serializing)]
    unchanged: bool,
}

impl ConversationTheme {
    fn has_palette(&self) -> bool {
        [self.light.as_ref(), self.dark.as_ref()]
            .into_iter()
            .flatten()
            .all(|variant| {
                variant.bubble_colors.is_some()
                    && variant.text_colors.is_some()
                    && variant.surfaces.is_some()
            })
    }
}

#[tauri::command]
pub(crate) fn messenger_theme_generation(
    version: u8,
    conversation_id: String,
    state: tauri::State<'_, AppState>,
) -> Result<(i64, bool), AppError> {
    check_version(version)?;
    let db = state.db.lock().map_err(|_| CoreError::Storage)?;
    Ok(db.connection.query_row(
        "SELECT generation, generation!=resolved_generation FROM messenger_themes WHERE conversation_id=?1",
        [conversation_id],
        |row| Ok((row.get(0)?, row.get(1)?)),
    ).optional()?.unwrap_or((1, true)))
}

#[tauri::command]
pub(crate) async fn read_messenger_theme(
    version: u8,
    conversation_id: String,
    cached_only: bool,
    app: tauri::AppHandle,
    state: tauri::State<'_, AppState>,
) -> Result<Option<ConversationTheme>, AppError> {
    check_version(version)?;
    let (owner, thread, cached) = {
        let db = state.db.lock().map_err(|_| CoreError::Storage)?;
        let (owner, thread): (String, String) = db.connection.query_row(
            "SELECT a.source_id,c.source_id FROM conversations c
             JOIN accounts a ON a.id=c.account_id
             JOIN session_references s ON s.account_id=a.id
             WHERE c.id=?1 AND c.fixture=0 AND a.platform='messenger' AND s.vault_key='messenger-primary'",
            [&conversation_id], |row| Ok((row.get(0)?,row.get(1)?))
        )?;
        if !cached_only {
            db.connection.execute(
                "INSERT OR IGNORE INTO messenger_themes(conversation_id,value,checked_at) VALUES(?1,'',0)",
                [&conversation_id],
            )?;
        }
        let cached: Option<(String, i64, bool)> = db.connection.query_row(
            "SELECT value, generation, generation=resolved_generation FROM messenger_themes WHERE conversation_id=?1",
            [&conversation_id], |row| Ok((row.get(0)?,row.get(1)?,row.get(2)?))
        ).optional()?;
        (owner, thread, cached)
    };
    let stale: Option<ConversationTheme> = cached
        .as_ref()
        .and_then(|(value, _, _)| serde_json::from_str(value).ok());
    if cached_only
        || (cached.as_ref().is_some_and(|(_, _, fresh)| *fresh) && stale.is_some())
        || state.messenger.status(&state.vault)?.phase != "connected"
    {
        return Ok(stale);
    }
    let generation = cached.as_ref().map_or(1, |(_, generation, _)| *generation);
    let known_theme_id = stale
        .as_ref()
        .filter(|theme| theme.has_palette())
        .filter(|theme| theme.theme_id == "0" || theme.quick_emoji.is_some())
        .map(|theme| theme.theme_id.as_str())
        .unwrap_or("");
    let Ok((observed_owner, bytes)) = run_messenger_reader(
        &app,
        &state,
        "--g49-read-theme",
        Some(serde_json::json!({"thread": thread, "knownThemeId": known_theme_id})),
    )
    .await
    else {
        return Ok(stale);
    };
    if observed_owner != owner {
        return Ok(None);
    }
    let Ok(mut theme) = serde_json::from_slice::<ConversationTheme>(&bytes) else {
        return Ok(stale);
    };
    if theme.unchanged {
        if theme.theme_id != known_theme_id || known_theme_id.is_empty() {
            return Ok(stale);
        }
        let Some(mut cached_theme) = stale else {
            return Ok(None);
        };
        if theme.quick_emoji.is_none()
            || (theme.quick_emoji == cached_theme.quick_emoji
                && theme.quick_image == cached_theme.quick_image)
        {
            state
                .db
                .lock()
                .map_err(|_| CoreError::Storage)?
                .connection
                .execute(
                    "UPDATE messenger_themes SET resolved_generation=?2
                     WHERE conversation_id=?1 AND generation=?2",
                    params![conversation_id, generation],
                )?;
            return Ok(Some(cached_theme));
        }
        cached_theme.quick_emoji = theme.quick_emoji;
        cached_theme.quick_image = theme.quick_image;
        theme = cached_theme;
        return store_theme(&state, &conversation_id, generation, theme, None);
    }
    if !theme.has_palette() {
        return Ok(stale);
    }
    store_theme(&state, &conversation_id, generation, theme, stale)
}

fn store_theme(
    state: &AppState,
    conversation_id: &str,
    generation: i64,
    theme: ConversationTheme,
    stale: Option<ConversationTheme>,
) -> Result<Option<ConversationTheme>, AppError> {
    let encoded = serde_json::to_string(&theme).map_err(|_| CoreError::Protocol)?;
    let db = state.db.lock().map_err(|_| CoreError::Storage)?;
    if db.connection.execute(
        "UPDATE messenger_themes SET value=?2,checked_at=unixepoch(),resolved_generation=?3
         WHERE conversation_id=?1 AND generation=?3",
        params![conversation_id, encoded, generation],
    )? == 0
    {
        return Ok(stale);
    }
    db.connection.execute(
            "DELETE FROM messenger_themes WHERE conversation_id IN (
                SELECT conversation_id FROM messenger_themes ORDER BY checked_at DESC, conversation_id LIMIT -1 OFFSET 32
            )", [],
    )?;
    Ok(Some(theme))
}

#[cfg(test)]
mod tests {
    use super::ConversationTheme;

    #[test]
    fn reads_connector_theme_updates_and_preserves_existing_cache() {
        let changed: ConversationTheme = serde_json::from_str(
            r##"{"themeId":"42","light":{"colors":["#112233ff"],"bubbleColors":[],"textColors":{"outgoing":"#FFFFFFFF"},"surfaces":{"incoming":[],"composer":"#112233FF"}},"dark":null}"##,
        )
        .unwrap();
        assert_eq!(changed.theme_id, "42");
        assert!(changed.has_palette());
        let variant = changed.light.unwrap();
        assert_eq!(variant.colors, ["#112233ff"]);
        assert_eq!(
            variant.text_colors.unwrap().outgoing.as_deref(),
            Some("#FFFFFFFF")
        );

        let unchanged: ConversationTheme =
            serde_json::from_str(r#"{"themeId":"42","light":null,"dark":null,"unchanged":true}"#)
                .unwrap();
        assert_eq!(unchanged.theme_id, "42");
        assert!(unchanged.unchanged);

        let reset: ConversationTheme =
            serde_json::from_str(r#"{"themeId":"0","light":null,"dark":null}"#).unwrap();
        assert_eq!(reset.theme_id, "0");
        assert!(reset.light.is_none() && reset.dark.is_none());

        let cached: ConversationTheme =
            serde_json::from_str(r#"{"theme_id":"42","light":null,"dark":null}"#).unwrap();
        assert_eq!(cached.theme_id, "42");
    }
}
