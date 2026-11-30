use chrono::NaiveDate;
use rust_decimal::Decimal;

use crate::{
    error::AppErrors,
    session::{Session, require_admin, require_login}
};
use sqlx::MySqlPool;
use tauri::State;

#[derive(sqlx::FromRow, serde::Serialize)]
pub struct ProductRow {
    pub prod_id: i64,
    pub prod_type: String,
    pub name: String,
    #[serde(with = "rust_decimal::serde::str")]
    pub reorder_level: Decimal, // Explicit serialization to string when send to frontend.
    #[serde(with = "rust_decimal::serde::str")]
    pub stock: Decimal, // sum total of all the stock of batches.
    pub in_expiry_period: bool, // if one of the batch is in the expiration period, this is true.
    pub low_stock: bool,
    pub expiry_warning_days: i64,
    #[serde(with = "rust_decimal::serde::str")]
    pub total_value: Decimal,
    // Medicine Specific Attributes.
    pub generic_name: Option<String>,
    pub company: Option<String>,
    pub strength: Option<String>,
    pub form: Option<String>
}

/// Type definition of how Batch data of a product coming from the database.
#[derive(sqlx::FromRow, serde::Serialize)]
pub struct BatchRow {
    pub batch_id: i64,
    pub batch_number: String,
    #[serde(with = "rust_decimal::serde::str")]
    pub unit_bought_price: Decimal, // Explicit serialization to string when send to frontend.
    #[serde(with = "rust_decimal::serde::str")]
    pub unit_sell_price: Decimal, // Explicit serialization to string when send to frontend.
    pub expiry_date: NaiveDate,
    pub remaining: i64,
    #[serde(with = "rust_decimal::serde::str")]
    pub current_stock: Decimal, // Explicit serialization to string when send to frontend.
    pub in_expiry_period: bool // if the batch is in expiration period, this is true.
}

#[derive(serde::Deserialize)]
pub struct UnitPriceChangeData {
    pub batch_id: i64,
    #[serde(with = "rust_decimal::serde::str")]
    pub price: Decimal
}

/// get all the products from the database.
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

/// get all the batches of a product by searching for product id.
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