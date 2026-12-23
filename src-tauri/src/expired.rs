use crate::{
    error::AppErrors,
    session::{Session, current_user, require_admin, require_login}
};
use chrono::NaiveDate;
use rust_decimal::Decimal;
use sqlx::MySqlPool;
use tauri::State;

#[derive(sqlx::FromRow, serde::Serialize)]
pub struct ExpiredItem {
    pub prod_id: i64,
    pub prod_type: String,
    pub name: String,
    pub batch_id: i64,
    pub batch_number: String,
    pub expiry_date: NaiveDate,
    #[serde(with = "rust_decimal::serde::str")]
    pub current_stock: Decimal, // Explicit serialization to string when send to frontend.
    // Medicine Specific Attributes.
    /// Brand name. (The generic name is the product's own `name`.)
    pub brand_name: Option<String>
}

#[tauri::command]
pub async fn generate_expired_list(pool: State<'_, MySqlPool>, session: State<'_, Session>, text: String) -> Result<Vec<ExpiredItem>, AppErrors> {
    require_login(&session)?;
    let parameter = format!("%{}%", text);
    
    sqlx::query_as::<_, ExpiredItem>("
            SELECT p.prod_id, p.prod_type, p.name, p.reorder_level,
                m.brand_name, m.form, m.strength,
                b.batch_id, b.batch_number, b.expiry_date, b.current_stock
            FROM Product p
            LEFT JOIN Medicines m ON p.prod_id = m.prod_id
            LEFT JOIN Batches b ON p.prod_id = b.prod_id
            WHERE b.expiry_date < CURDATE() AND b.removed_at IS NULL AND (CONCAT_WS(' ', p.name, m.strength) LIKE ? OR CONCAT_WS(' ', m.brand_name, m.strength) LIKE ?)
            ORDER BY p.prod_id;
        ")
        .bind(&parameter)
        .bind(&parameter)
        .fetch_all(pool.inner())
        .await
        .map_err(|e| AppErrors::FailedToGetDataFromDatabase(e.to_string()))
}

/// Removes an expired batch from the expired list once the store has disposed of it or returned
/// it to the supplier. Admin only.
///
/// A batch that was never sold from is deleted from the database. One that has sales is kept,
/// because receipts, sales and profit read its prices through `Order_Details`; it is marked as
/// removed (and switched off) instead, which hides it everywhere. The check and the change happen
/// in one transaction with the batch row locked, so a sale cannot slip in between.
///
/// # Errors
///
/// * Returns an authorization error from [`require_admin`] if the user is not an admin.
/// * Returns [`AppErrors::InvalidInput`] if the batch does not exist, is not expired, or was already removed.
/// * Returns [`AppErrors::FailedToUpdateDatabase`] if a query fails.
#[tauri::command]
pub async fn remove_expired_batch(pool: State<'_, MySqlPool>, session: State<'_, Session>, batch_id: i64) -> Result<(), AppErrors> {
    require_admin(&session)?;
    let user = current_user(&session)?;
    let failed = |e: sqlx::Error| AppErrors::FailedToUpdateDatabase(e.to_string());

    let mut tx = pool.begin().await.map_err(failed)?;

    // (expired, already removed) as 0/1 integers.
    let (expired, removed) = sqlx::query_as::<_, (i64, i64)>("
            SELECT expiry_date < CURDATE(), removed_at IS NOT NULL
            FROM Batches WHERE batch_id = ? FOR UPDATE;
        ")
        .bind(batch_id)
        .fetch_optional(&mut *tx)
        .await
        .map_err(failed)?
        .ok_or_else(|| AppErrors::InvalidInput("That batch no longer exists".to_string()))?;
    if removed != 0 {
        return Err(AppErrors::InvalidInput("That batch has already been removed".to_string()));
    }
    if expired == 0 {
        return Err(AppErrors::InvalidInput("Only expired batches can be removed here".to_string()));
    }

    let sales: i64 = sqlx::query_scalar("SELECT COUNT(*) FROM Order_Details WHERE batch_id = ?;")
        .bind(batch_id)
        .fetch_one(&mut *tx)
        .await
        .map_err(failed)?;

    if sales == 0 {
        sqlx::query("DELETE FROM Batches WHERE batch_id = ?;")
            .bind(batch_id)
            .execute(&mut *tx)
            .await
            .map_err(failed)?;
    } else {
        sqlx::query("UPDATE Batches SET is_active = FALSE, removed_at = NOW(), removed_by = ? WHERE batch_id = ?;")
            .bind(user.user_id)
            .bind(batch_id)
            .execute(&mut *tx)
            .await
            .map_err(failed)?;
    }

    tx.commit().await.map_err(failed)
}
