//! Daily business expenses (stock bought for the shop, bills, repairs). Admin only.
//!
//! Every expense belongs to the day it was recorded and remembers which user recorded it
//! (`Expens.user_id`, added by migration 0009).

use chrono::{Local, NaiveDate, NaiveDateTime};
use rust_decimal::Decimal;
use sqlx::MySqlPool;
use tauri::State;
use crate::session::{Session, current_user, require_admin};
use crate::error::AppErrors;


const NAME_MAX: usize = 400;       // expens.name is VARCHAR(400)
const NOTE_MAX: usize = 2000;      // expens.note is TEXT: a sensible limit for a note

/// Payload received from the frontend.
#[derive(serde::Deserialize)]
pub struct NewExpense {
    pub name: String,
    #[serde(with = "rust_decimal::serde::str")]
    pub price: Decimal,
    pub note: Option<String>,
}

#[derive(serde::Serialize, sqlx::FromRow)]
pub struct ExpenseRow {
    pub exp_id: i32,
    pub name: String,
    #[serde(with = "rust_decimal::serde::str")]
    pub price: Decimal,
    pub note: Option<String>,
    /// "14:05"
    pub exp_time: String,
    /// Full name (or username) of the user who recorded it. `None` for expenses saved before
    /// the app started remembering this.
    pub added_by: Option<String>,
}

#[derive(serde::Serialize)]
pub struct ExpensesDay {
    /// "YYYY-MM-DD"
    pub date: String,
    #[serde(with = "rust_decimal::serde::str")]
    pub total: Decimal,
    /// Newest first.
    pub expenses: Vec<ExpenseRow>,
}

/// Records an expense for today. Admin only.
///
/// Expects `invoke("add_expense", { expense: { name, price, note } })`.
#[tauri::command]
pub async fn add_expense(pool: State<'_, MySqlPool>, session: State<'_, Session>, expense: NewExpense) -> Result<(), AppErrors> {
    require_admin(&session)?;
    let user = current_user(&session)?;
    insert_expense(pool.inner(), Local::now().naive_local(), user.user_id, expense).await
}

/// The expenses of one day (`date` is "YYYY-MM-DD"). Admin only.
#[tauri::command]
pub async fn list_expenses(pool: State<'_, MySqlPool>, session: State<'_, Session>, date: NaiveDate) -> Result<ExpensesDay, AppErrors> {
    require_admin(&session)?;
    expenses_on(pool.inner(), date).await
}

/// Removes an expense recorded today (a mistake). Admin only.
#[tauri::command]
pub async fn delete_expense(pool: State<'_, MySqlPool>, session: State<'_, Session>, exp_id: i32) -> Result<(), AppErrors> {
    require_admin(&session)?;
    remove_expense(pool.inner(), exp_id, Local::now().date_naive()).await
}

/// Checks what the admin typed. Returns the trimmed name and the note (`None` when it is empty).
///
/// # Errors
///
/// Returns [`AppErrors::InvalidInput`] with a message that is safe to show.
fn validate(expense: &NewExpense) -> Result<(String, Option<String>), AppErrors> {
    let invalid = |msg: &str| AppErrors::InvalidInput(msg.to_string());
    
    let name = expense.name.trim();
    if name.is_empty() {
        return Err(invalid("Enter what the money was spent on"));
    }
    if name.chars().count() > NAME_MAX {
        return Err(invalid("The name is too long (400 characters at most)"));
    }
    
    if expense.price <= Decimal::ZERO {
        return Err(invalid("Amount must be more than 0"));
    }
    if expense.price.normalize().scale() > 2 {
        return Err(invalid("Amount can have at most 2 decimal places"));
    }
    if expense.price > Decimal::new(9_999_999_999, 2) {            // expens.price is DECIMAL(10, 2)
        return Err(invalid("Amount is too large"));
    }
    
    let note = expense.note.as_deref().map(str::trim).filter(|n| !n.is_empty());
    if note.is_some_and(|n| n.chars().count() > NOTE_MAX) {
        return Err(invalid("The note is too long (2000 characters at most)"));
    }
    Ok((name.to_string(), note.map(str::to_string)))
}

/// Validates the expense and saves it under the date and time of `now`, recorded by `user_id`.
pub async fn insert_expense(pool: &MySqlPool, now: NaiveDateTime, user_id: i64, expense: NewExpense) -> Result<(), AppErrors> {
    let (name, note) = validate(&expense)?;
    
    sqlx::query("
            INSERT INTO Expens (name, price, note, exp_date, exp_time, user_id)
            VALUES (?, ?, ?, ?, ?, ?);
        ")
        .bind(name)
        .bind(expense.price)
        .bind(note)
        .bind(now.date())
        .bind(now.time())
        .bind(user_id)
        .execute(pool)
        .await
        .map_err(|e| AppErrors::FailedToUpdateDatabase(e.to_string()))?;
    Ok(())
}

/// Every expense of one day, newest first, with the day's total.
pub async fn expenses_on(pool: &MySqlPool, date: NaiveDate) -> Result<ExpensesDay, AppErrors> {
    let expenses = sqlx::query_as::<_, ExpenseRow>("
            SELECT e.exp_id, e.name, e.price, e.note, TIME_FORMAT(e.exp_time, '%H:%i') AS exp_time,
                   COALESCE(NULLIF(TRIM(u.full_name), ''), u.username) AS added_by
            FROM Expens e
            LEFT JOIN Users u ON u.user_id = e.user_id
            WHERE e.exp_date = ?
            ORDER BY e.exp_time DESC, e.exp_id DESC;
        ")
        .bind(date)
        .fetch_all(pool)
        .await
        .map_err(|e| AppErrors::FailedToGetDataFromDatabase(e.to_string()))?;
    
    let total = expenses.iter().fold(Decimal::ZERO, |sum, e| sum + e.price);
    Ok(ExpensesDay { date: date.to_string(), total, expenses })
}

/// Removes an expense, but only one recorded `today`: older days stay as they were.
pub async fn remove_expense(pool: &MySqlPool, exp_id: i32, today: NaiveDate) -> Result<(), AppErrors> {
    let res = sqlx::query("DELETE FROM Expens WHERE exp_id = ? AND exp_date = ?;")
        .bind(exp_id)
        .bind(today)
        .execute(pool)
        .await
        .map_err(|e| AppErrors::FailedToUpdateDatabase(e.to_string()))?;
    
    if res.rows_affected() == 0 {
        return Err(AppErrors::InvalidInput("Only today's expenses can be removed".to_string()));
    }
    Ok(())
}