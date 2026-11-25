use crate::{
    error::AppErrors,
    session::{Session, require_admin}
};
use chrono::NaiveDate;
use rust_decimal::Decimal;
use sqlx::MySqlPool;
use tauri::State;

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
