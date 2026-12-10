use axum::{Json, http::StatusCode};

use serde::Serialize;

// ==========================================
// エラーレスポンス
// ==========================================

#[derive(Serialize)]
pub struct ErrorResponse {
    pub error: String,
}

// ==========================================
// APIエラー型
// ==========================================

pub type ApiError = (StatusCode, Json<ErrorResponse>);

// ==========================================
// エラー生成
// ==========================================

pub fn api_error(status: StatusCode, message: &str) -> ApiError {
    (
        status,
        Json(ErrorResponse {
            error: message.to_string(),
        }),
    )
}
