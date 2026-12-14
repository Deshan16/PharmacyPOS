//! Daily business expenses (stock bought for the shop, bills, repairs). Admin only.
//!
//! Check expenses count against the configurable daily value limit using the check's issued date.

use chrono::{Local, NaiveDate, NaiveDateTime};
use rust_decimal::Decimal;
use sqlx::MySqlPool;
use tauri::State;
use crate::session::{Session, current_user, require_admin};
use crate::error::AppErrors;

const NAME_MAX: usize = 400;
const NOTE_MAX: usize = 2000;

/// Payload received from the frontend.
#[derive(serde::Deserialize)]
pub struct NewExpense {
    pub name: String,
    #[serde(with = "rust_decimal::serde::str")]
    pub price: Decimal,
    pub note: Option<String>,
    pub payment_method: String,
    pub check_issued_date: Option<NaiveDate>,
    pub check_due_date: Option<NaiveDate>,
}

#[derive(serde::Serialize, sqlx::FromRow)]
pub struct ExpenseRow {
    pub exp_id: i32,
    pub name: String,
    #[serde(with = "rust_decimal::serde::str")]
    pub price: Decimal,
    pub note: Option<String>,
    pub exp_time: String,
    pub added_by: Option<String>,
    pub payment_method: String,
    pub check_issued_date: Option<NaiveDate>,
    pub check_due_date: Option<NaiveDate>,
}

#[derive(serde::Serialize)]
pub struct ExpensesDay {
    pub date: String,
    #[serde(with = "rust_decimal::serde::str")]
    pub total: Decimal,
    pub expenses: Vec<ExpenseRow>,
}

#[derive(serde::Serialize)]
pub struct ExpenseSettings {
    #[serde(with = "rust_decimal::serde::str")]
    pub daily_check_limit: Decimal,
}

#[tauri::command]
pub async fn add_expense(pool: State<'_, MySqlPool>, session: State<'_, Session>, expense: NewExpense) -> Result<(), AppErrors> {
    require_admin(&session)?;
    let user = current_user(&session)?;
    insert_expense(pool.inner(), Local::now().naive_local(), user.user_id, expense).await
}

#[tauri::command]
pub async fn list_expenses(pool: State<'_, MySqlPool>, session: State<'_, Session>, date: NaiveDate) -> Result<ExpensesDay, AppErrors> {
    require_admin(&session)?;
    expenses_on(pool.inner(), date).await
}

#[tauri::command]
pub async fn delete_expense(pool: State<'_, MySqlPool>, session: State<'_, Session>, exp_id: i32) -> Result<(), AppErrors> {
    require_admin(&session)?;
    remove_expense(pool.inner(), exp_id, Local::now().date_naive()).await
}

#[tauri::command]
pub async fn get_expense_settings(pool: State<'_, MySqlPool>, session: State<'_, Session>) -> Result<ExpenseSettings, AppErrors> {
    require_admin(&session)?;
    let daily_check_limit = sqlx::query_scalar::<_, Decimal>("SELECT setting_value FROM AppSettings WHERE setting_key = 'daily_check_limit';")
        .fetch_one(pool.inner())
        .await
        .map_err(|e| AppErrors::FailedToGetDataFromDatabase(e.to_string()))?;
    Ok(ExpenseSettings { daily_check_limit })
}

#[tauri::command]
pub async fn update_daily_check_limit(pool: State<'_, MySqlPool>, session: State<'_, Session>, limit: Decimal) -> Result<(), AppErrors> {
    require_admin(&session)?;
    if limit <= Decimal::ZERO {
        return Err(AppErrors::InvalidInput("The daily check limit must be more than 0".to_string()));
    }
    if limit.normalize().scale() > 2 {
        return Err(AppErrors::InvalidInput("The limit can have at most 2 decimal places".to_string()));
    }
    if limit > Decimal::new(9_999_999_999, 2) {
        return Err(AppErrors::InvalidInput("The daily check limit is too large".to_string()));
    }

    sqlx::query("UPDATE AppSettings SET setting_value = ? WHERE setting_key = 'daily_check_limit';")
        .bind(limit)
        .execute(pool.inner())
        .await
        .map_err(|e| AppErrors::FailedToUpdateDatabase(e.to_string()))?;
    Ok(())
}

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
    if expense.price > Decimal::new(9_999_999_999, 2) {
        return Err(invalid("Amount is too large"));
    }
    if expense.payment_method != "CASH" && expense.payment_method != "CHECK" {
        return Err(invalid("Select Cash or Check as the payment method"));
    }
    if expense.payment_method == "CHECK" {
        let issued = expense.check_issued_date.ok_or_else(|| invalid("Select the check issued date"))?;
        let due = expense.check_due_date.ok_or_else(|| invalid("Select the check due date"))?;
        if due < issued {
            return Err(invalid("Check due date cannot be before the issued date"));
        }
    } else if expense.check_issued_date.is_some() || expense.check_due_date.is_some() {
        return Err(invalid("Cash expenses cannot include check dates"));
    }

    let note = expense.note.as_deref().map(str::trim).filter(|n| !n.is_empty());
    if note.is_some_and(|n| n.chars().count() > NOTE_MAX) {
        return Err(invalid("The note is too long (2000 characters at most)"));
    }
    Ok((name.to_string(), note.map(str::to_string)))
}

/// Validates and saves an expense. Check insertion and limit calculation are serialized by locking the setting row.
pub async fn insert_expense(pool: &MySqlPool, now: NaiveDateTime, user_id: i64, expense: NewExpense) -> Result<(), AppErrors> {
    let (name, note) = validate(&expense)?;
    let mut tx = pool.begin().await.map_err(|e| AppErrors::FailedToGetDataFromDatabase(e.to_string()))?;

    if expense.payment_method == "CHECK" {
        let issued_date = expense.check_issued_date.expect("validated check issued date");
        let limit = sqlx::query_scalar::<_, Decimal>("SELECT setting_value FROM AppSettings WHERE setting_key = 'daily_check_limit' FOR UPDATE;")
            .fetch_one(&mut *tx)
            .await
            .map_err(|e| AppErrors::FailedToGetDataFromDatabase(e.to_string()))?;
        let already_issued = sqlx::query_scalar::<_, Decimal>("
                SELECT COALESCE(SUM(price), 0.00) FROM Expens
                WHERE payment_method = 'CHECK' AND check_issued_date = ?;
            ")
            .bind(issued_date)
            .fetch_one(&mut *tx)
            .await
            .map_err(|e| AppErrors::FailedToGetDataFromDatabase(e.to_string()))?;
        if already_issued + expense.price > limit {
            return Err(AppErrors::InvalidInput(format!(
                "Daily check limit exceeded. Already issued: Rs. {:.2}; limit: Rs. {:.2}.",
                already_issued, limit
            )));
        }
    }

    sqlx::query("
            INSERT INTO Expens (name, price, note, exp_date, exp_time, user_id, payment_method, check_issued_date, check_due_date)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?);
        ")
        .bind(name)
        .bind(expense.price)
        .bind(note)
        .bind(now.date())
        .bind(now.time())
        .bind(user_id)
        .bind(&expense.payment_method)
        .bind(expense.check_issued_date)
        .bind(expense.check_due_date)
        .execute(&mut *tx)
        .await
        .map_err(|e| AppErrors::FailedToUpdateDatabase(e.to_string()))?;

    tx.commit().await.map_err(|e| AppErrors::FailedToUpdateDatabase(e.to_string()))?;
    Ok(())
}

pub async fn expenses_on(pool: &MySqlPool, date: NaiveDate) -> Result<ExpensesDay, AppErrors> {
    let expenses = sqlx::query_as::<_, ExpenseRow>("
            SELECT e.exp_id, e.name, e.price, e.note, TIME_FORMAT(e.exp_time, '%H:%i') AS exp_time,
                   COALESCE(NULLIF(TRIM(u.full_name), ''), u.username) AS added_by,
                   e.payment_method, e.check_issued_date, e.check_due_date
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