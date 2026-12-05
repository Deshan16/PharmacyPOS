//! Stock intake Tauri commands and data models.
//!
//! Provides administrative endpoints for searching existing products during
//! stock entry and recording new incoming product batches.


use crate::{
    error::AppErrors,
    session::{Session, require_admin}
};
use chrono::NaiveDate;
use rust_decimal::Decimal;
use sqlx::MySqlPool;
use tauri::State;

/// Product summary returned when searching for items to restock.
///
/// Includes core product identifiers alongside optional medicine-specific metadata.
#[derive(sqlx::FromRow, serde::Serialize)]
pub struct StockProductSearch {
    /// Unique database identifier for the product.
    pub prod_id: i64,
    /// Category or type classification of the product (e.g., `"Medicine"`).
    pub prod_type: String,
    /// Display or brand name of the product.
    pub name: String,
    /// Active pharmaceutical ingredient or generic name, if the product is a medicine.
    pub generic_name: Option<String>,
    /// Manufacturer or pharmaceutical company name, if applicable.
    pub company: Option<String>,
    /// Dosage strength (e.g., `"500mg"`), if applicable.
    pub strength: Option<String>,
    /// Dosage form (e.g., `"Tablet"`, `"Syrup"`), if applicable.
    pub form: Option<String>,
}

/// Payload received from the frontend when registering a new incoming batch of stock.
#[derive(serde::Deserialize)]
pub struct BatchDetails {
    /// Target product ID to associate the new batch with.
    pub prod_id: i64,
    /// Manufacturer or internal lot/batch code.
    pub batch_number: String,
    /// Initial stock quantity received in this batch.
    /// Deserialized from a string to preserve decimal precision.
    #[serde(with = "rust_decimal::serde::str")]
    pub quantity: Decimal,
    /// Cost per unit paid to the supplier.
    /// Deserialized from a string to preserve decimal precision.
    #[serde(with = "rust_decimal::serde::str")]
    pub unit_bought_price: Decimal,
    /// Retail selling price per unit.
    /// Deserialized from a string to preserve decimal precision.
    #[serde(with = "rust_decimal::serde::str")]
    pub unit_sell_price: Decimal,
    /// Calendar date on which the batch expires.
    pub expiry_date: NaiveDate,
}

/// Searches products by name, generic name, or manufacturer for stock intake.
///
/// Performs a substring match (`%text%`) across product and medicine metadata.
/// Requires administrator privileges.
///
/// # Arguments
///
/// * `pool` - Shared MySQL connection pool managed by Tauri state.
/// * `session` - Current user session state used to verify admin privileges.
/// * `text` - Search query string used to filter matching products.
///
/// # Errors
///
/// * Returns an authorization error from [`require_admin`] if the user is not an admin.
/// * Returns [`AppErrors::FailedToGetDataFromDatabase`] if the SQL query fails.
#[tauri::command]
pub async fn get_product_id_for_stock(pool: State<'_, MySqlPool>, session: State<'_, Session>, text: String) -> Result<Vec<StockProductSearch>, AppErrors> {
    require_admin(&session)?;
    let parameter = format!("%{}%", text);
    let ids = sqlx::query_as::<_, StockProductSearch>("
            SELECT P.prod_id, P.prod_type, P.name, M.generic_name, M.company, M.form, M.strength
            FROM Product P LEFT JOIN Medicines M ON M.prod_id = P.prod_id
            WHERE P.name LIKE ? OR M.generic_name LIKE ? OR M.company LIKE ?;
        ")
        .bind(&parameter)
        .bind(&parameter)
        .bind(&parameter)
        .fetch_all(pool.inner())
        .await
        .map_err(|e| AppErrors::FailedToGetDataFromDatabase(e.to_string()))?;
    
    Ok(ids)
}

/// Inserts a new active stock batch into the database for an existing product.
///
/// Requires administrator privileges. Executes within a database transaction.
///
/// # Arguments
///
/// * `pool` - Shared MySQL connection pool managed by Tauri state.
/// * `session` - Current user session state used to verify admin privileges.
/// * `batch` - [`BatchDetails`] payload containing pricing, quantity, and expiration details.
///
/// # Errors
///
/// * Returns an authorization error from [`require_admin`] if the user is not an admin.
/// * Returns [`AppErrors::FailedToUpdateDatabase`] if the transaction fails or the insert query errors.
#[tauri::command]
pub async fn add_new_stock(pool: State<'_, MySqlPool>, session: State<'_, Session>, batch: BatchDetails) -> Result<(), AppErrors> {
    require_admin(&session)?;
    let mut tx = pool.begin().await.map_err(|e| AppErrors::FailedToUpdateDatabase(e.to_string()))?;
    
    let _ = sqlx::query("
            INSERT INTO Batches (prod_id, batch_number, unit_bought_price, unit_sell_price, expiry_date, current_stock, is_active)
            VALUES (?, ?, ?, ?, ?, ?, ?)
        ")
        .bind(batch.prod_id)
        .bind(batch.batch_number)
        .bind(batch.unit_bought_price)
        .bind(batch.unit_sell_price)
        .bind(batch.expiry_date)
        .bind(batch.quantity)
        .bind(true)
        .execute(&mut *tx)
        .await
        .map_err(|e| AppErrors::FailedToUpdateDatabase(e.to_string()))?;
    
    tx.commit().await.map_err(|e| AppErrors::FailedToUpdateDatabase(e.to_string()))?;
    
    Ok(())
}
