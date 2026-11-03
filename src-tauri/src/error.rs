use serde::Serialize;

#[derive(Debug, thiserror::Error)]
pub enum CoreError {
    #[error("storage operation failed")]
    Storage,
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
    fn from(_: rusqlite::Error) -> Self {
        Self::Storage
    }
}
impl From<std::io::Error> for CoreError {
    fn from(_: std::io::Error) -> Self {
        Self::Storage
    }
}

#[derive(Serialize)]
pub struct AppError {
    pub code: &'static str,
    pub message: &'static str,
    pub retryable: bool,
}
impl From<CoreError> for AppError {
    fn from(error: CoreError) -> Self {
        let (code, message, retryable) = match error {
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
