//! Daily business expenses (stock bought for the shop, bills, repairs). Admin only.
//!
//! Check expenses count against the configurable daily value limit using the check's issued date.

use chrono::{Datelike, Local, NaiveDate, NaiveDateTime};
use rust_decimal::Decimal;
use sqlx::MySqlPool;
use tauri::State;
use crate::session::{Session, current_user, require_admin};
use crate::error::AppErrors;

const NAME_MAX: usize = 400;
const NOTE_MAX: usize = 2000;
const COMPANY_MAX: usize = 150;
const INVOICE_MAX: usize = 50;
const CHECK_NUMBER_MAX: usize = 30;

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
    /// Who the money was paid to. Optional.
    #[serde(default)]
    pub company: Option<String>,
    /// The supplier's invoice number. Optional.
    #[serde(default)]
    pub invoice_number: Option<String>,
    /// Required when `payment_method` is `"CHECK"`, not allowed for cash.
    #[serde(default)]
    pub check_number: Option<String>,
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
    /// The day the expense was recorded.
    pub exp_date: NaiveDate,
    pub company: Option<String>,
    pub invoice_number: Option<String>,
    pub check_number: Option<String>,
}

#[derive(serde::Serialize)]
pub struct ExpensesDay {
    pub date: String,
    #[serde(with = "rust_decimal::serde::str")]
    pub total: Decimal,
    pub expenses: Vec<ExpenseRow>,
}

/// Every expense recorded in one calendar month, oldest first.
#[derive(serde::Serialize)]
pub struct ExpensesMonth {
    pub year: i32,
    pub month: u32,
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

/// Lists the whole month that contains `date` (any day of the month works).
#[tauri::command]
pub async fn list_expenses_month(pool: State<'_, MySqlPool>, session: State<'_, Session>, date: NaiveDate) -> Result<ExpensesMonth, AppErrors> {
    require_admin(&session)?;
    expenses_in_month(pool.inner(), date).await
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

/// An expense after validation: text trimmed, empty optional text turned into `None`.
struct CleanExpense {
    name: String,
    note: Option<String>,
    company: Option<String>,
    invoice_number: Option<String>,
    check_number: Option<String>,
}

/// Trims optional text. Blank becomes `None`; too long is an error that names the field.
fn clean_optional(value: &Option<String>, max: usize, label: &str) -> Result<Option<String>, AppErrors> {
    let text = value.as_deref().map(str::trim).filter(|t| !t.is_empty());
    if text.is_some_and(|t| t.chars().count() > max) {
        return Err(AppErrors::InvalidInput(format!("{label} is too long ({max} characters at most)")));
    }
    Ok(text.map(str::to_string))
}

fn validate(expense: &NewExpense) -> Result<CleanExpense, AppErrors> {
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

    let company = clean_optional(&expense.company, COMPANY_MAX, "The company name")?;
    let invoice_number = clean_optional(&expense.invoice_number, INVOICE_MAX, "The invoice number")?;
    let check_number = clean_optional(&expense.check_number, CHECK_NUMBER_MAX, "The check number")?;

    if expense.payment_method == "CHECK" {
        if check_number.is_none() {
            return Err(invalid("Enter the check number"));
        }
        let issued = expense.check_issued_date.ok_or_else(|| invalid("Select the check issued date"))?;
        let due = expense.check_due_date.ok_or_else(|| invalid("Select the check due date"))?;
        if due < issued {
            return Err(invalid("Check due date cannot be before the issued date"));
        }
    } else if expense.check_issued_date.is_some() || expense.check_due_date.is_some() || check_number.is_some() {
        return Err(invalid("Cash expenses cannot include check details"));
    }

    let note = clean_optional(&expense.note, NOTE_MAX, "The note")?;
    Ok(CleanExpense { name: name.to_string(), note, company, invoice_number, check_number })
}

/// Validates and saves an expense. Check insertion and limit calculation are serialized by locking the setting row.
pub async fn insert_expense(pool: &MySqlPool, now: NaiveDateTime, user_id: i64, expense: NewExpense) -> Result<(), AppErrors> {
    let clean = validate(&expense)?;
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
            INSERT INTO Expens (name, price, note, exp_date, exp_time, user_id, payment_method,
                                check_issued_date, check_due_date, company, invoice_number, check_number)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?);
        ")
        .bind(clean.name)
        .bind(expense.price)
        .bind(clean.note)
        .bind(now.date())
        .bind(now.time())
        .bind(user_id)
        .bind(&expense.payment_method)
        .bind(expense.check_issued_date)
        .bind(expense.check_due_date)
        .bind(clean.company)
        .bind(clean.invoice_number)
        .bind(clean.check_number)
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
                   e.payment_method, e.check_issued_date, e.check_due_date,
                   e.exp_date, e.company, e.invoice_number, e.check_number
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

/// First day of the month containing `date`, and the first day of the next month.
fn month_bounds(date: NaiveDate) -> Result<(NaiveDate, NaiveDate), AppErrors> {
    let bad = || AppErrors::InvalidInput("That month is not valid".to_string());
    let start = date.with_day(1).ok_or_else(bad)?;
    let next = if date.month() == 12 {
        NaiveDate::from_ymd_opt(date.year() + 1, 1, 1)
    } else {
        NaiveDate::from_ymd_opt(date.year(), date.month() + 1, 1)
    };
    Ok((start, next.ok_or_else(bad)?))
}

/// Every expense of the month containing `date`, oldest first (like a ledger).
pub async fn expenses_in_month(pool: &MySqlPool, date: NaiveDate) -> Result<ExpensesMonth, AppErrors> {
    let (start, next) = month_bounds(date)?;
    let expenses = sqlx::query_as::<_, ExpenseRow>("
            SELECT e.exp_id, e.name, e.price, e.note, TIME_FORMAT(e.exp_time, '%H:%i') AS exp_time,
                   COALESCE(NULLIF(TRIM(u.full_name), ''), u.username) AS added_by,
                   e.payment_method, e.check_issued_date, e.check_due_date,
                   e.exp_date, e.company, e.invoice_number, e.check_number
            FROM Expens e
            LEFT JOIN Users u ON u.user_id = e.user_id
            WHERE e.exp_date >= ? AND e.exp_date < ?
            ORDER BY e.exp_date ASC, e.exp_time ASC, e.exp_id ASC;
        ")
        .bind(start)
        .bind(next)
        .fetch_all(pool)
        .await
        .map_err(|e| AppErrors::FailedToGetDataFromDatabase(e.to_string()))?;

    let total = expenses.iter().fold(Decimal::ZERO, |sum, e| sum + e.price);
    Ok(ExpensesMonth { year: start.year(), month: start.month(), total, expenses })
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



#[cfg(test)]
mod tests {
    use super::*;

    fn date(y: i32, m: u32, d: u32) -> NaiveDate { NaiveDate::from_ymd_opt(y, m, d).unwrap() }

    fn cash() -> NewExpense {
        NewExpense {
            name: "Printer paper".into(), price: Decimal::new(125000, 2), note: None, payment_method: "CASH".into(),
            check_issued_date: None, check_due_date: None, company: None, invoice_number: None, check_number: None,
        }
    }

    fn check() -> NewExpense {
        NewExpense {
            payment_method: "CHECK".into(), check_issued_date: Some(date(2026, 12, 14)), check_due_date: Some(date(2027, 1, 14)),
            check_number: Some("004512".into()), company: Some("Abc Pharma".into()), invoice_number: Some("INV-77".into()), ..cash()
        }
    }

    fn message(result: Result<CleanExpense, AppErrors>) -> String {
        match result { Err(AppErrors::InvalidInput(m)) => m, Err(_) => "other error".into(), Ok(_) => "ok".into() }
    }

    #[test]
    fn a_plain_cash_expense_is_fine_and_optional_text_is_cleaned() {
        let clean = validate(&NewExpense { company: Some("   ".into()), invoice_number: Some("  A-1  ".into()), ..cash() }).unwrap();
        assert_eq!(clean.company, None);
        assert_eq!(clean.invoice_number.as_deref(), Some("A-1"));
        assert_eq!(clean.check_number, None);
    }

    #[test]
    fn a_check_needs_its_number_and_both_dates() {
        let clean = validate(&check()).unwrap();
        assert_eq!(clean.check_number.as_deref(), Some("004512"));
        assert_eq!(message(validate(&NewExpense { check_number: Some("  ".into()), ..check() })), "Enter the check number");
        assert_eq!(message(validate(&NewExpense { check_issued_date: None, ..check() })), "Select the check issued date");
        assert_eq!(message(validate(&NewExpense { check_due_date: None, ..check() })), "Select the check due date");
        assert_eq!(message(validate(&NewExpense { check_due_date: Some(date(2026, 12, 1)), ..check() })),
                   "Check due date cannot be before the issued date");
    }

    #[test]
    fn cash_cannot_carry_check_details() {
        assert_eq!(message(validate(&NewExpense { check_number: Some("1".into()), ..cash() })), "Cash expenses cannot include check details");
        assert_eq!(message(validate(&NewExpense { check_issued_date: Some(date(2026, 12, 14)), ..cash() })), "Cash expenses cannot include check details");
    }

    #[test]
    fn long_text_is_refused_with_the_field_name() {
        assert_eq!(message(validate(&NewExpense { company: Some("x".repeat(151)), ..cash() })), "The company name is too long (150 characters at most)");
        assert_eq!(message(validate(&NewExpense { invoice_number: Some("x".repeat(51)), ..cash() })), "The invoice number is too long (50 characters at most)");
        assert_eq!(message(validate(&NewExpense { check_number: Some("x".repeat(31)), ..check() })), "The check number is too long (30 characters at most)");
        assert!(validate(&NewExpense { company: Some("x".repeat(150)), ..cash() }).is_ok());
    }

    #[test]
    fn month_bounds_handle_year_end_and_leap_year() {
        assert_eq!(month_bounds(date(2026, 12, 14)).unwrap(), (date(2026, 12, 1), date(2027, 1, 1)));
        assert_eq!(month_bounds(date(2028, 2, 29)).unwrap(), (date(2028, 2, 1), date(2028, 3, 1)));
        assert_eq!(month_bounds(date(2026, 1, 31)).unwrap(), (date(2026, 1, 1), date(2026, 2, 1)));
    }
}