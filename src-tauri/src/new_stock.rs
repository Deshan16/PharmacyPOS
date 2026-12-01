use crate::{
    error::AppErrors,
    session::{Session, require_admin}
};
use chrono::NaiveDate;
use rust_decimal::Decimal;
use sqlx::MySqlPool;
use tauri::State;

#[derive(sqlx::FromRow, serde::Serialize)]
pub struct StockProductSearch {
    pub prod_id: i64,
    pub prod_type: String,
    pub name: String,
    pub generic_name: Option<String>,
    pub company: Option<String>,
    pub strength: Option<String>,
    pub form: Option<String>
}

#[derive(serde::Deserialize)]
pub struct BatchDetails {
    pub prod_id: i64,
    pub batch_number: String,
    #[serde(with = "rust_decimal::serde::str")]
    pub quantity: Decimal,
    #[serde(with = "rust_decimal::serde::str")]
    pub unit_bought_price: Decimal,
    #[serde(with = "rust_decimal::serde::str")]
    pub unit_sell_price: Decimal,
    pub expiry_date: NaiveDate
}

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
