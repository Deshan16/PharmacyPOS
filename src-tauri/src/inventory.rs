//! Inventory management Tauri commands and data models.
//!
//! Provides endpoints for querying products and batches, checking stock and
//! expiration statuses, and performing administrative updates on product
//! thresholds, batch availability, and unit prices.

use chrono::NaiveDate;
use rust_decimal::Decimal;

use crate::{
    error::AppErrors,
    session::{Session, require_admin, require_login}
};
use sqlx::MySqlPool;
use tauri::State;

/// Aggregated inventory and metadata representation of a product.
///
/// Combines general product details with active batch totals (stock levels,
/// valuations, and expiration flags) and optional medicine-specific attributes.
#[derive(sqlx::FromRow, serde::Serialize)]
pub struct ProductRow {
    /// Unique database identifier for the product.
    pub prod_id: i64,
    /// Category or type classification of the product (e.g., `"Medicine"`).
    pub prod_type: String,
    /// Display or brand name of the product.
    pub name: String,
    /// Minimum stock threshold before the product is flagged as low stock.
    /// Serialized as a string to preserve decimal precision in the frontend.
    #[serde(with = "rust_decimal::serde::str")]
    pub reorder_level: Decimal,
    /// Total non-expired stock summed across all active batches.
    /// Serialized as a string to preserve decimal precision in the frontend.
    #[serde(with = "rust_decimal::serde::str")]
    pub stock: Decimal,
    /// Indicates whether at least one active batch has stock and falls within
    /// the product's `expiry_warning_days` window.
    pub in_expiry_period: bool,
    /// Indicates whether current non-expired `stock` is less than or equal to `reorder_level`.
    pub low_stock: bool,
    /// Number of days prior to expiration at which a batch triggers a warning.
    pub expiry_warning_days: i64,
    /// Total inventory valuation calculated from active batch stock and unit bought prices.
    /// Serialized as a string to preserve decimal precision in the frontend.
    #[serde(with = "rust_decimal::serde::str")]
    pub total_value: Decimal,

    // Medicine-specific attributes
    /// Active pharmaceutical ingredient or generic name, if the product is a medicine.
    pub generic_name: Option<String>,
    /// Manufacturer or pharmaceutical company name, if applicable.
    pub company: Option<String>,
    /// Dosage strength (e.g., `"500mg"`), if applicable.
    pub strength: Option<String>,
    /// Dosage form (e.g., `"Tablet"`, `"Syrup"`), if applicable.
    pub form: Option<String>,
}


/// Database representation of an individual product batch.
#[derive(sqlx::FromRow, serde::Serialize)]
pub struct BatchRow {
    /// Unique database identifier for the batch.
    pub batch_id: i64,
    /// Manufacturer or internal lot/batch code.
    pub batch_number: String,
    /// Cost per unit when purchased from the supplier.
    /// Serialized as a string to preserve decimal precision in the frontend.
    #[serde(with = "rust_decimal::serde::str")]
    pub unit_bought_price: Decimal,
    /// Retail selling price per unit.
    /// Serialized as a string to preserve decimal precision in the frontend.
    #[serde(with = "rust_decimal::serde::str")]
    pub unit_sell_price: Decimal,
    /// Calendar date on which the batch expires.
    pub expiry_date: NaiveDate,
    /// Number of days remaining until `expiry_date` (negative if already expired).
    pub remaining: i64,
    /// Available quantity remaining in this batch.
    /// Serialized as a string to preserve decimal precision in the frontend.
    #[serde(with = "rust_decimal::serde::str")]
    pub current_stock: Decimal,
    /// Indicates whether the batch has stock and expires within the product's warning window.
    pub in_expiry_period: bool,
}

/// Payload received from the frontend to update a batch's selling price.
#[derive(serde::Deserialize)]
pub struct UnitPriceChangeData {
    /// Target batch ID to update.
    pub batch_id: i64,
    /// New unit selling price, deserialized from a string to preserve precision.
    #[serde(with = "rust_decimal::serde::str")]
    pub price: Decimal,
}

/// Searches and retrieves all active products matching a query string.
///
/// Matches `text` using a case-insensitive substring search (`%text%`) against
/// the product name, generic name, and manufacturer company. Aggregates stock
/// levels, expiration warnings, and total inventory value across active batches.
///
/// # Arguments
///
/// * `pool` - Shared MySQL connection pool managed by Tauri state.
/// * `session` - Current user session state used to verify authentication.
/// * `text` - Search filter string (pass an empty string `""` to fetch all active products).
///
/// # Errors
///
/// * Returns an authentication error from [`require_login`] if no user is logged in.
/// * Returns [`AppErrors::FailedToGetDataFromDatabase`] if the SQL query fails.
#[tauri::command]
pub async fn inventory_get_product(pool: State<'_, MySqlPool>, session: State<'_, Session>, text: String) -> Result<Vec<ProductRow>, AppErrors> {
    require_login(&session)?;
    let parameter = format!("%{}%", text);
    let rows = sqlx::query_as::<_, ProductRow>("
            SELECT p.prod_id, p.prod_type, p.name, p.reorder_level, p.expiry_warning_days,
                m.company, m.generic_name, m.strength, m.form,
                COALESCE(SUM(CASE WHEN b.expiry_date >= CURDATE() THEN b.current_stock END), 0) AS stock,
                COALESCE(SUM(CASE WHEN b.expiry_date >= CURDATE() THEN b.current_stock END), 0) <= p.reorder_level AS low_stock,
                COALESCE(MAX(b.expiry_date >= CURDATE() AND b.current_stock > 0 AND b.expiry_date <= DATE_ADD(CURDATE(), INTERVAL p.expiry_warning_days DAY)), 0) AS in_expiry_period,
                COALESCE(SUM(b.current_stock * b.unit_bought_price), 0) AS total_value
            FROM Product p
            LEFT JOIN Medicines m ON p.prod_id = m.prod_id
            LEFT JOIN Batches b ON p.prod_id = b.prod_id
            WHERE (p.name LIKE ? OR m.generic_name LIKE ? OR m.company LIKE ?) AND b.is_active = TRUE
            GROUP BY p.prod_id, p.name, p.reorder_level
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

/// Retrieves all active batches associated with a specific product ID.
///
/// Calculates remaining days until expiration and flags batches that fall within
/// the parent product's `expiry_warning_days` threshold.
///
/// # Arguments
///
/// * `pool` - Shared MySQL connection pool managed by Tauri state.
/// * `session` - Current user session state used to verify authentication.
/// * `prod_id` - ID of the product whose batches should be fetched.
///
/// # Errors
///
/// * Returns an authentication error from [`require_login`] if no user is logged in.
/// * Returns [`AppErrors::FailedToGetDataFromDatabase`] if the SQL query fails.
#[tauri::command]
pub async fn inventory_get_batches(pool: State<'_, MySqlPool>, session: State<'_, Session>, prod_id: i64) -> Result<Vec<BatchRow>, AppErrors> {
    require_login(&session)?;
    let rows = sqlx::query_as::<_, BatchRow>("
            SELECT b.batch_id, b.batch_number, b.unit_bought_price, b.unit_sell_price, b.expiry_date, b.current_stock,
                b.expiry_date >= CURDATE() AND b.current_stock > 0 AND b.expiry_date <= DATE_ADD(CURDATE(), INTERVAL p.expiry_warning_days DAY) AS in_expiry_period,
                DATEDIFF(b.expiry_date, CURDATE()) AS remaining
            FROM Batches b
            LEFT JOIN Product p ON b.prod_id = p.prod_id
            WHERE b.prod_id = ? AND b.is_active = TRUE;
        ")
        .bind(prod_id)
        .fetch_all(pool.inner())
        .await
        .map_err(|e| AppErrors::FailedToGetDataFromDatabase(e.to_string()))?;
    Ok(rows)
}

/// Updates the minimum stock reorder level for a product.
///
/// Requires administrator privileges. Executes within a database transaction.
///
/// # Arguments
///
/// * `pool` - Shared MySQL connection pool managed by Tauri state.
/// * `session` - Current user session state used to verify admin privileges.
/// * `prod_id` - ID of the target product.
/// * `value` - New reorder threshold formatted as a decimal string.
///
/// # Errors
///
/// * Returns an authorization error from [`require_admin`] if the user is not an admin.
/// * Returns [`AppErrors::FailedToParseToDecimal`] if `value` cannot be parsed into a [`Decimal`].
/// * Returns [`AppErrors::FailedToUpdateDatabase`] if the transaction fails or no matching product is found.
#[tauri::command]
pub async fn update_reorder_level(pool: State<'_, MySqlPool>, session: State<'_, Session>, prod_id: i64, value: String) -> Result<(), AppErrors> {
    require_admin(&session)?;
    let decimal_value = value.parse::<Decimal>().map_err(|_|AppErrors::FailedToParseToDecimal)?;
    let mut tx = pool.begin().await.map_err(|e| AppErrors::FailedToUpdateDatabase(e.to_string()))?;
    
    let res = sqlx::query("
            UPDATE Product SET reorder_level = ?
            WHERE prod_id = ?
        ")
        .bind(decimal_value)
        .bind(prod_id)
        .execute(&mut *tx)
        .await
        .map_err(|e| AppErrors::FailedToUpdateDatabase(e.to_string()))?;
    
    if res.rows_affected() == 0 {
        return Err(AppErrors::FailedToUpdateDatabase("Zero rows affected".to_string()));
    }
    
    tx.commit().await.map_err(|e| AppErrors::FailedToUpdateDatabase(e.to_string()))?;
    
    Ok(())
}

/// Updates the expiration warning threshold (in days) for a product.
///
/// Requires administrator privileges. Executes within a database transaction.
///
/// # Arguments
///
/// * `pool` - Shared MySQL connection pool managed by Tauri state.
/// /// * session - Current user session state used to verify admin privileges.
/// * prod_id - ID of the target product.
/// * value - Number of days before expiry to begin flagging batches.
///
/// # Errors
///
/// * Returns an authorization error from [require_admin] if the user is not an admin.
/// * Returns [AppErrors::FailedToUpdateDatabase] if the transaction fails or the product does not exist.
#[tauri::command]
pub async fn update_expiry_warning(pool: State<'_, MySqlPool>, session: State<'_, Session>, prod_id: i64, value: i64) -> Result<(), AppErrors> {
    require_admin(&session)?;
    
    let mut tx = pool.begin().await.map_err(|e| AppErrors::FailedToUpdateDatabase(e.to_string()))?;
    
    let res = sqlx::query("
            UPDATE Product SET expiry_warning_days = ?
            WHERE prod_id = ?
        ")
        .bind(value)
        .bind(prod_id)
        .execute(&mut *tx)
        .await
        .map_err(|e| AppErrors::FailedToUpdateDatabase(e.to_string()))?;
    
    if res.rows_affected() == 0 {
        return Err(AppErrors::FailedToUpdateDatabase("Product not found".to_string()));
    }
    
    tx.commit().await.map_err(|e| AppErrors::FailedToUpdateDatabase(e.to_string()))?;
    
    Ok(())
}

/// Soft-deletes a batch by setting its is_active flag to FALSE.
///
/// Requires administrator privileges. Executes within a database transaction.
///
/// # Arguments
///
/// * pool - Shared MySQL connection pool managed by Tauri state.
/// * session - Current user session state used to verify admin privileges.
/// * batch_id - ID of the active batch to disable.
///
/// # Errors
///
/// * Returns an authorization error from [require_admin] if the user is not an admin.
/// * Returns [AppErrors::FailedToUpdateDatabase] if the transaction fails, the batch
#[tauri::command]
pub async fn disable_batch(pool: State<'_, MySqlPool>, session: State<'_, Session>, batch_id: i64) -> Result<(), AppErrors> {
    require_admin(&session)?;
    
    let mut tx = pool.begin().await.map_err(|e| AppErrors::FailedToUpdateDatabase(e.to_string()))?;
    
    let res = sqlx::query("
            UPDATE Batches SET is_active = FALSE
            WHERE batch_id = ? AND is_active = TRUE;
        ")
        .bind(batch_id)
        .execute(&mut *tx)
        .await
        .map_err(|e| AppErrors::FailedToUpdateDatabase(e.to_string()))?;
    
    if res.rows_affected() == 0 {
        return Err(AppErrors::FailedToUpdateDatabase("Batch not found or already disabled".to_string()));
    }
    
    tx.commit().await.map_err(|e| AppErrors::FailedToUpdateDatabase(e.to_string()))?;
    
    Ok(())
}

/// Updates the unit selling price of a specific batch.
///
/// Requires administrator privileges. Executes within a database transaction.
///
/// # Arguments
///
/// * pool - Shared MySQL connection pool managed by Tauri state.
/// * session - Current user session state used to verify admin privileges.
/// * details - Struct containing the target batch_id and new unit price.
///
/// # Errors
///
/// * Returns an authorization error from [require_admin] if the user is not an admin.
/// * Returns [AppErrors::FailedToUpdateDatabase] if the transaction fails or the batch is not found.
#[tauri::command]
pub async fn update_price(pool: State<'_, MySqlPool>, session: State<'_, Session>, details: UnitPriceChangeData) -> Result<(), AppErrors> {
    require_admin(&session)?;
    
    let mut tx = pool.begin().await.map_err(|e| AppErrors::FailedToUpdateDatabase(e.to_string()))?;
    
    let res = sqlx::query("
            UPDATE Batches SET unit_sell_price = ?
            WHERE batch_id = ?;
        ")
        .bind(details.price)
        .bind(details.batch_id)
        .execute(&mut *tx)
        .await
        .map_err(|e| AppErrors::FailedToUpdateDatabase(e.to_string()))?;
    
    if res.rows_affected() == 0 {
        return Err(AppErrors::FailedToUpdateDatabase("Batch not found or already disabled".to_string()));
    }
    
    tx.commit().await.map_err(|e| AppErrors::FailedToUpdateDatabase(e.to_string()))?;
    
    Ok(())
}