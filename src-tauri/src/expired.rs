use crate::{
    error::AppErrors,
    session::{Session, require_login}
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
    pub generic_name: Option<String>,
    pub company: Option<String>
}

#[tauri::command]
pub async fn generate_expired_list(pool: State<'_, MySqlPool>, session: State<'_, Session>, text: String) -> Result<Vec<ExpiredItem>, AppErrors> {
    require_login(&session)?;
    let parameter = format!("%{}%", text);
    let rows = sqlx::query_as::<_, ExpiredItem>("
            SELECT p.prod_id, p.prod_type, p.name, p.reorder_level,
                m.company, m.generic_name, m.form, m.strength,
                b.batch_id, b.batch_number, b.expiry_date, b.current_stock
            FROM Product p
            LEFT JOIN Medicines m ON p.prod_id = m.prod_id
            LEFT JOIN Batches b ON p.prod_id = b.prod_id
            WHERE b.expiry_date < CURDATE() AND (p.name LIKE ? OR m.generic_name LIKE ? OR m.company LIKE ?)
            ORDER BY p.prod_id;
        ")
        .bind(&parameter)
        .bind(&parameter)
        .bind(&parameter)
        .fetch_all(pool.inner())
        .await
        .map_err(|e| AppErrors::FailedToGetDataFromDatabase(e.to_string()))?;
    Ok(rows)
}
