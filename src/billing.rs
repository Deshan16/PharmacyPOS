use std::{collections::HashMap, str::FromStr};

use rust_decimal::Decimal;
use tauri::State;

use crate::{error::AppErrors, session::{Session, require_login}};
use sqlx::sqlite::SqlitePool;

#[derive(serde::Serialize)]
pub struct Item {
    pub item_id: i64,
    pub item_name: String,
    pub category: String,
    pub image: Option<String>,
    pub variants: Vec<Variant>
}

#[derive(serde::Serialize)]
pub struct Variant {
    pub variant_id: i64,
    pub variant: String,
    pub price: Decimal
}

#[derive(sqlx::FromRow)]
pub struct ItemRow {
    item_id: i64,
    item_name: String,
    category: String,
    image: Option<String>,
    variant_id: i64,
    variant: String,
    price: String
}

#[tauri::command]
pub async fn get_items(db: State<'_, SqlitePool>, session: State<'_, Session>, text: String) -> Result<Vec<Item>, AppErrors> {
    require_login(&session)?;
    let parameter = format!("%{}%", text);
    let rows = sqlx::query_as::<_, ItemRow>("
            SELECT i.item_id, i.item_name, i.category, i.image, v.variant_id, v.variant, v.price
            FROM Item i
            LEFT JOIN Item_Variant v ON (v.item_id = i.item_id)
            WHERE i.item_name LIKE ?
            ORDER BY i.item_id, v.variant_id;
        ")
        .bind(parameter)
        .fetch_all(db.inner())
        .await
        .map_err(|err| AppErrors::FailedToGetDataFromDatabase(err.to_string()))?;
    
    let mut items = Vec::<Item>::new();
    let mut item_indecies = HashMap::<i64, usize>::new();
    
    for row in rows {
        let index = match item_indecies.get(&row.item_id) {
            Some(&index) => index,
            None => {
                let item = Item {
                    item_id: row.item_id,
                    item_name: row.item_name,
                    category: row.category,
                    image: row.image,
                    variants: Vec::new()
                };
                
                let index = items.len();
                items.push(item);
                item_indecies.insert(row.item_id, index);
                index
            },
        };
        
        let dec = Decimal::from_str(&row.price).map_err(|_| AppErrors::FailedToParseToDecimal)?;
        items[index].variants.push(Variant { variant_id: row.variant_id, variant: row.variant, price: dec });
    }
    Ok(items)
}