use sqlx::MySqlPool;

use crate::error::AppErrors;

pub async fn deactivate_batches(pool: &MySqlPool) -> Result<u64, AppErrors> {
    let result = sqlx::query("
            UPDATE Batches SET is_active = FALSE
            WHERE is_active = TRUE AND (current_stock <= 0 OR expiry_date < CURDATE())
        ")
        .execute(pool)
        .await
        .map_err(|e| AppErrors::FailedToUpdateDatabase(e.to_string()))?;
    Ok(result.rows_affected())
}
