//! Inventory reorder Tauri commands and data models.
//!
//! Provides endpoints for identifying products whose non-expired stock has
//! fallen to or below their configured reorder thresholds.

use crate::{
    error::AppErrors,
    session::{Session, require_login}
};
use rust_decimal::Decimal;
use sqlx::MySqlPool;
use tauri::State;

/// Represents a product that requires restocking based on its reorder threshold.
///
/// Includes current non-expired stock levels, calculated shortfall quantities,
/// and optional medicine-specific identifiers.
#[derive(sqlx::FromRow, serde::Serialize)]
pub struct ReorderItem {
    /// Unique database identifier for the product.
    pub prod_id: i64,
    /// Category or type classification of the product (e.g., `"Medicine"`).
    pub prod_type: String,
    /// Display or brand name of the product.
    pub name: String,
    /// Minimum stock threshold that triggers a reorder alert.
    /// Serialized as a string to preserve decimal precision in the frontend.
    #[serde(with = "rust_decimal::serde::str")]
    pub reorder_level: Decimal,
    /// Total non-expired stock summed across all active batches.
    /// Serialized as a string to preserve decimal precision in the frontend.
    #[serde(with = "rust_decimal::serde::str")]
    pub stock: Decimal,
    /// Difference between `reorder_level` and current `stock` (`reorder_level - stock`).
    /// Serialized as a string to preserve decimal precision in the frontend.
    #[serde(with = "rust_decimal::serde::str")]
    pub shortfall: Decimal,

    // Medicine-specific attributes
    /// Active pharmaceutical ingredient or generic name, if the product is a medicine.
    pub generic_name: Option<String>,
    /// Manufacturer or pharmaceutical company name, if applicable.
    pub company: Option<String>,
}

/// Generates a filtered list of products at or below their reorder level.
///
/// Calculates total non-expired stock across active batches for each product,
/// filters for items where `stock <= reorder_level`, and matches `text`
/// (`%text%`) against product name, generic name, or company. Results are
/// ordered by largest `shortfall` first, then alphabetically by product name.
///
/// # Arguments
///
/// * `pool` - Shared MySQL connection pool managed by Tauri state.
/// * `session` - Current user session state used to verify authentication.
/// * `text` - Search filter string (pass an empty string `""` to return all reorder items).
///
/// # Errors
///
/// * Returns an authentication error from [`require_login`] if no user is logged in.
/// * Returns [`AppErrors::FailedToGetDataFromDatabase`] if the SQL query fails.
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
