use sqlx::{PgPool, postgres::PgPoolOptions};

// ==========================================
// PostgreSQL接続プール作成
// ==========================================

pub async fn create_pool() -> Result<PgPool, Box<dyn std::error::Error>> {
    // 環境変数から接続URLを取得
    let database_url = std::env::var("DATABASE_URL")?;

    // 接続プール作成
    let pool = PgPoolOptions::new()
        .max_connections(5)
        .connect(&database_url)
        .await?;

    // 接続確認
    let result = sqlx::query_scalar::<_, i32>("SELECT 1")
        .fetch_one(&pool)
        .await?;

    if result != 1 {
        return Err("PostgreSQL connection test failed".into());
    }

    println!("PostgreSQL connection successful!");

    Ok(pool)
}
