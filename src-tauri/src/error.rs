use serde::Serialize;

#[derive(Debug, thiserror::Error)]
pub enum CoreError {
    #[error("storage operation failed")]
    Storage,
    #[error("disk is full")]
    DiskFull,
    #[error("media exceeds the download limit")]
    TooLarge,
    #[error("secret store operation failed")]
    Vault,
    #[error("invalid request")]
    Invalid,
    #[error("connector protocol rejected")]
    Protocol,
    #[error("connector did not respond")]
    Timeout,
    #[error("connector unavailable")]
    Connector,
}
impl From<rusqlite::Error> for CoreError {
    fn from(error: rusqlite::Error) -> Self {
        if matches!(error,rusqlite::Error::SqliteFailure(ref e,_)if e.code==rusqlite::ErrorCode::DiskFull)
        {
            Self::DiskFull
        } else {
            Self::Storage
        }
    }
}
impl From<std::io::Error> for CoreError {
    fn from(error: std::io::Error) -> Self {
        #[cfg(windows)]
        let full = matches!(error.raw_os_error(), Some(112 | 39));
        #[cfg(not(windows))]
        let full = error.raw_os_error() == Some(28);
        if full { Self::DiskFull } else { Self::Storage }
    }
}

#[derive(Serialize)]
pub struct AppError {
    pub code: &'static str,
    pub message: &'static str,
    pub retryable: bool,
}
impl From<rusqlite::Error> for AppError {
    fn from(error: rusqlite::Error) -> Self {
        CoreError::from(error).into()
    }
}
impl From<CoreError> for AppError {
    fn from(error: CoreError) -> Self {
        let (code, message, retryable) = match error {
            CoreError::DiskFull => (
                "disk_full",
                "Ổ đĩa lưu media đã đầy. Giải phóng dung lượng hoặc dọn media trong Tài khoản.",
                false,
            ),
            CoreError::TooLarge => ("too_large", "Tệp vượt giới hạn tải xuống.", false),
            CoreError::Storage => (
                "storage_failed",
                "Không thể truy cập dữ liệu trên máy.",
                false,
            ),
            CoreError::Vault => ("vault_failed", "Không thể bảo vệ hoặc mở kho phiên.", false),
            CoreError::Invalid => ("invalid_request", "Yêu cầu không hợp lệ.", false),
            CoreError::Protocol => (
                "protocol_rejected",
                "Connector trả dữ liệu không đúng hợp đồng.",
                false,
            ),
            CoreError::Timeout => (
                "connector_timeout",
                "Connector không phản hồi đúng hạn.",
                true,
            ),
            CoreError::Connector => ("connector_unavailable", "Connector chưa sẵn sàng.", true),
        };
        Self {
            code,
            message,
            retryable,
        }
    }
}

#[cfg(test)]
mod tests {
    #[test]
    fn sqlite_full_has_a_distinct_public_error() {
        let error = super::AppError::from(rusqlite::Error::SqliteFailure(
            rusqlite::ffi::Error::new(13),
            None,
        ));
        assert_eq!(error.code, "disk_full");
    }
}
