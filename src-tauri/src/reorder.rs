use crate::{
    error::AppErrors,
    session::{Session, require_login}
};
use rust_decimal::Decimal;
use sqlx::MySqlPool;
use tauri::State;

#[derive(sqlx::FromRow, serde::Serialize)]
pub struct ReorderItem {
    pub prod_id: i64,
    pub prod_type: String,
    pub name: String,
    #[serde(with = "rust_decimal::serde::str")]
    pub reorder_level: Decimal, // Explicit serialization to string when send to frontend.
    #[serde(with = "rust_decimal::serde::str")]
    pub stock: Decimal, // sum total of all the stock of batches.
    #[serde(with = "rust_decimal::serde::str")]
    pub shortfall: Decimal,
    // Medicine Specific Attributes.
    pub generic_name: Option<String>,
    pub company: Option<String>
}

#[tauri::command]
pub async fn generate_reorder_list(pool: State<'_, MySqlPool>, session: State<'_, Session>, text: String) -> Result<Vec<ReorderItem>, AppErrors> {
    require_login(&session)?;
    let parameter = format!("%{}%", text);
    let rows = sqlx::query_as::<_, ReorderItem>("
            SELECT p.prod_id, p.prod_type, p.name, p.reorder_level,
                m.company, m.generic_name,
                COALESCE(SUM(CASE WHEN b.expiry_date >= CURDATE() THEN b.current_stock END), 0) AS stock,
                p.reorder_level - COALESCE(SUM(CASE WHEN b.expiry_date >= CURDATE() THEN b.current_stock END), 0) AS shortfall
            FROM Product p
            LEFT JOIN Medicines m ON p.prod_id = m.prod_id
            LEFT JOIN Batches b ON p.prod_id = b.prod_id AND b.is_active = TRUE
            GROUP BY p.prod_id, p.name, p.reorder_level
            HAVING stock <= p.reorder_level AND (p.name LIKE ? OR m.generic_name LIKE ? OR m.company LIKE ?)
            ORDER BY shortfall DESC, p.name;
        ")
        .bind(&parameter)
        .bind(&parameter)
        .bind(&parameter)
        .fetch_all(pool.inner())
        .await
        .map_err(|e| AppErrors::FailedToGetDataFromDatabase(e.to_string()))?;
    Ok(rows)
}
