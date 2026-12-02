use crate::error::CoreError;
use serde::{Deserialize, Serialize};

#[derive(Clone, Debug, Deserialize, Serialize)]
#[serde(deny_unknown_fields)]
pub struct ZaloStyle {
    pub start: usize,
    pub len: usize,
    pub st: String,
}

pub(crate) fn valid(body: &str, styles: &[ZaloStyle]) -> bool {
    if styles.is_empty() {
        return true;
    }
    let units: Vec<_> = body.encode_utf16().collect();
    styles.len() <= 2048
        && styles.iter().all(|row| {
            let Some(end) = row.start.checked_add(row.len) else {
                return false;
            };
            row.len > 0
                && end <= units.len()
                && [row.start, end].into_iter().all(|offset| {
                    !units
                        .get(offset)
                        .is_some_and(|u| (0xDC00..=0xDFFF).contains(u))
                })
                && matches!(
                    row.st.as_str(),
                    "b" | "i"
                        | "u"
                        | "s"
                        | "f_13"
                        | "f_18"
                        | "f_20"
                        | "c_db342e"
                        | "c_f27806"
                        | "c_f7b503"
                        | "c_15a85f"
                        | "lst_1"
                        | "lst_2"
                        | "ind_10"
                        | "ind_20"
                        | "ind_30"
                        | "ind_40"
                        | "ind_50"
                )
        })
}

pub(crate) fn storage(body: &str, styles: &[ZaloStyle]) -> Result<Option<String>, CoreError> {
    if !valid(body, styles) {
        return Err(CoreError::Invalid);
    }
    if styles.is_empty() {
        return Ok(None);
    }
    serde_json::to_string(styles)
        .map(Some)
        .map_err(|_| CoreError::Invalid)
}

pub(crate) fn decode(body: &str, data: &str) -> Option<Vec<ZaloStyle>> {
    serde_json::from_str::<Vec<ZaloStyle>>(data)
        .ok()
        .filter(|styles| valid(body, styles))
}
