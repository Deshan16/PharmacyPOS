//! Daily business expenses (stock bought for the shop, bills, repairs). Admin only.
//!
//! An expense is paid in cash or by check. An expense paid by check is a set of checks
//! (`Expense_Checks`): each is *allocated* (an amount and the day it is meant to be written) when
//! the expense is added or on any later day, never adding up to more than the expense, and later marked *issued* when the check is actually written.
//!
//! Every day has a configurable limit on the total value of checks. An allocated check counts on
//! its planned day and a written check on the day it was written. The limit never stops a check
//! from being added or written (a client may write more than it): the checks of a day are taken
//! in the order they were added, and the one that takes the day's total past the limit, and every
//! check after it, is flagged `over_limit` so the screen can show it in red.
//!
//! A cash expense is paid at once, or *later* on an agreed day (`cash_pay_date`). Until it is
//! marked paid (`cash_paid_date`) it is money still owed and does not leave the cash drawer.

use std::collections::{HashMap, HashSet};

use chrono::{Datelike, Duration, Local, NaiveDate, NaiveDateTime};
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
/// Longest credit period accepted, in days (ten years).
const CREDIT_PERIOD_MAX: u32 = 3650;
/// The bill type that needs a company, an invoice number and a credit period. Same text as the form's option.
const CREDIT_BILL: &str = "Credit bill";
/// Most checks one expense can be split into.
const CHECKS_MAX: usize = 50;

// const ALLOCATED: &str = "ALLOCATED";
const ISSUED: &str = "ISSUED";

/// One check of a new expense: how much. It is allocated for today, and the evening reminder
/// (see `reminders.rs`) asks for it to be written until it is.
#[derive(serde::Deserialize)]
pub struct NewCheck {
    #[serde(with = "rust_decimal::serde::str")]
    pub amount: Decimal,
}

/// Payload received from the frontend.
#[derive(serde::Deserialize)]
pub struct NewExpense {
    /// The bill type: what the money was spent on.
    pub name: String,
    #[serde(with = "rust_decimal::serde::str")]
    pub price: Decimal,
    pub note: Option<String>,
    pub payment_method: String,
    /// Who the money was paid to. Optional.
    #[serde(default)]
    pub company: Option<String>,
    /// The supplier's invoice number. Optional.
    #[serde(default)]
    pub invoice_number: Option<String>,
    /// Days the supplier gives us to pay. The due date is today plus this. Optional.
    #[serde(default)]
    pub credit_period_days: Option<u32>,
    /// Checks allocated right away: may be empty or cover only part of `price`. Not allowed for cash.
    #[serde(default)]
    pub checks: Vec<NewCheck>,
    /// Cash to be paid later: the agreed day. `None`: paid now. Not allowed for checks.
    #[serde(default)]
    pub cash_pay_date: Option<NaiveDate>,
}

#[derive(serde::Serialize, sqlx::FromRow)]
pub struct ExpenseCheck {
    pub check_id: i32,
    pub exp_id: i32,
    #[serde(with = "rust_decimal::serde::str")]
    pub amount: Decimal,
    /// The day this check is meant to be written.
    pub planned_date: NaiveDate,
    /// `"ALLOCATED"` (not written yet) or `"ISSUED"` (written).
    pub status: String,
    pub check_number: Option<String>,
    pub issued_date: Option<NaiveDate>,
    pub check_due_date: Option<NaiveDate>,
    /// The day the written check was issued to the company. `None`: not issued yet.
    pub handed_over_date: Option<NaiveDate>,
    /// Takes its day's checks past the daily limit. Worked out when the checks are listed, so it
    /// follows the limit setting and any check that moves to another day.
    #[sqlx(skip)]
    pub over_limit: bool,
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
    /// The day the expense was recorded.
    pub exp_date: NaiveDate,
    pub company: Option<String>,
    pub invoice_number: Option<String>,
    pub credit_period_days: Option<i32>,
    /// `exp_date` plus the credit period. `None` when no credit period was given.
    pub due_date: Option<NaiveDate>,
    /// The agreed day of a cash expense paid later.
    pub cash_pay_date: Option<NaiveDate>,
    /// The day that money was handed over. `None` while still owed.
    pub cash_paid_date: Option<NaiveDate>,
    /// The checks of an expense paid by check (empty for cash). Filled in after the row is read.
    #[sqlx(skip)]
    pub checks: Vec<ExpenseCheck>,
}

/// A written check that has a due date, with the expense it pays. Feeds the "Cheque due" calendar.
#[derive(serde::Serialize, sqlx::FromRow)]
pub struct DueCheck {
    pub check_id: i32,
    pub exp_id: i32,
    #[serde(with = "rust_decimal::serde::str")]
    pub amount: Decimal,
    pub check_number: Option<String>,
    pub issued_date: Option<NaiveDate>,
    pub check_due_date: NaiveDate,
    /// The day the check was issued to the company. `None`: not issued yet.
    pub handed_over_date: Option<NaiveDate>,
    /// The expense's bill type.
    pub name: String,
    pub company: Option<String>,
    pub invoice_number: Option<String>,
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

/// Checks falling due in the month that contains `date` (any day of the month works).
#[tauri::command]
pub async fn list_checks_due(pool: State<'_, MySqlPool>, session: State<'_, Session>, date: NaiveDate) -> Result<Vec<DueCheck>, AppErrors> {
    require_admin(&session)?;
    checks_due_in_month(pool.inner(), date).await
}

/// Expenses from any day whose company or invoice number contains `text`, and/or recorded on `date`.
#[tauri::command]
pub async fn search_expenses(pool: State<'_, MySqlPool>, session: State<'_, Session>, text: String, date: Option<NaiveDate>) -> Result<Vec<ExpenseRow>, AppErrors> {
    require_admin(&session)?;
    find_expenses(pool.inner(), text.trim(), date).await
}

#[tauri::command]
pub async fn delete_expense(pool: State<'_, MySqlPool>, session: State<'_, Session>, exp_id: i32) -> Result<(), AppErrors> {
    require_admin(&session)?;
    remove_expense(pool.inner(), exp_id, Local::now().date_naive()).await
}

/// Marks an allocated check as written: records its number and the day it was written.
#[tauri::command]
pub async fn issue_expense_check(
    pool: State<'_, MySqlPool>,
    session: State<'_, Session>,
    check_id: i32,
    check_number: String,
    issued_date: NaiveDate,
    check_due_date: Option<NaiveDate>,
) -> Result<(), AppErrors> {
    require_admin(&session)?;
    issue_check(pool.inner(), Local::now().date_naive(), check_id, &check_number, issued_date, check_due_date).await
}

/// Marks a written check as issued (handed to the company).
#[tauri::command]
pub async fn hand_over_expense_check(
    pool: State<'_, MySqlPool>,
    session: State<'_, Session>,
    check_id: i32,
    handed_over_date: NaiveDate,
) -> Result<(), AppErrors> {
    require_admin(&session)?;
    hand_over_check(pool.inner(), Local::now().date_naive(), check_id, handed_over_date).await
}

/// Every cash expense still owed, whenever it was recorded, earliest pay day first.
#[tauri::command]
pub async fn list_unpaid_cash(pool: State<'_, MySqlPool>, session: State<'_, Session>) -> Result<Vec<ExpenseRow>, AppErrors> {
    require_admin(&session)?;
    unpaid_cash(pool.inner()).await
}

#[tauri::command]
pub async fn pay_cash_expense(pool: State<'_, MySqlPool>, session: State<'_, Session>, exp_id: i32, paid_date: NaiveDate) -> Result<(), AppErrors> {
    require_admin(&session)?;
    mark_cash_paid(pool.inner(), Local::now().date_naive(), exp_id, paid_date).await
}

#[tauri::command]
pub async fn reschedule_cash_expense(pool: State<'_, MySqlPool>, session: State<'_, Session>, exp_id: i32, pay_date: NaiveDate) -> Result<(), AppErrors> {
    require_admin(&session)?;
    move_cash_pay_date(pool.inner(), Local::now().date_naive(), exp_id, pay_date).await
}

/// Check expenses that still have money without a check, oldest first.
#[tauri::command]
pub async fn list_unallocated_checks(pool: State<'_, MySqlPool>, session: State<'_, Session>) -> Result<Vec<ExpenseRow>, AppErrors> {
    require_admin(&session)?;
    unallocated_expenses(pool.inner()).await
}

#[tauri::command]
pub async fn add_expense_check(pool: State<'_, MySqlPool>, session: State<'_, Session>, exp_id: i32, amount: String) -> Result<(), AppErrors> {
    require_admin(&session)?;
    add_check(pool.inner(), Local::now().date_naive(), exp_id, parse_amount(&amount)?).await
}

#[tauri::command]
pub async fn edit_expense_amount(pool: State<'_, MySqlPool>, session: State<'_, Session>, exp_id: i32, amount: String) -> Result<(), AppErrors> {
    require_admin(&session)?;
    change_amount(pool.inner(), exp_id, parse_amount(&amount)?).await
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
        return Err(AppErrors::InvalidInput("The daily cheque limit must be more than 0".to_string()));
    }
    if limit.normalize().scale() > 2 {
        return Err(AppErrors::InvalidInput("The limit can have at most 2 decimal places".to_string()));
    }
    if limit > Decimal::new(9_999_999_999, 2) {
        return Err(AppErrors::InvalidInput("The daily cheque limit is too large".to_string()));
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
    credit_period_days: Option<u32>,
    /// `today` plus the credit period.
    due_date: Option<NaiveDate>,
}

/// Trims optional text. Blank becomes `None`; too long is an error that names the field.
fn clean_optional(value: &Option<String>, max: usize, label: &str) -> Result<Option<String>, AppErrors> {
    let text = value.as_deref().map(str::trim).filter(|t| !t.is_empty());
    if text.is_some_and(|t| t.chars().count() > max) {
        return Err(AppErrors::InvalidInput(format!("{label} is too long ({max} characters at most)")));
    }
    Ok(text.map(str::to_string))
}

/// An amount must be more than 0, have at most 2 decimal places and fit the DECIMAL(10, 2) column.
fn check_amount(amount: Decimal, label: &str) -> Result<(), AppErrors> {
    let invalid = |msg: String| AppErrors::InvalidInput(msg);
    if amount <= Decimal::ZERO {
        return Err(invalid(format!("{label} must be more than 0")));
    }
    if amount.normalize().scale() > 2 {
        return Err(invalid(format!("{label} can have at most 2 decimal places")));
    }
    if amount > Decimal::new(9_999_999_999, 2) {
        return Err(invalid(format!("{label} is too large")));
    }
    Ok(())
}

fn validate(expense: &NewExpense, today: NaiveDate) -> Result<CleanExpense, AppErrors> {
    let invalid = |msg: &str| AppErrors::InvalidInput(msg.to_string());
    let name = expense.name.trim();
    if name.is_empty() {
        return Err(invalid("Enter the bill type"));
    }
    if name.chars().count() > NAME_MAX {
        return Err(invalid("The bill type is too long (400 characters at most)"));
    }
    check_amount(expense.price, "Amount")?;
    if expense.payment_method != "CASH" && expense.payment_method != "CHECK" {
        return Err(invalid("Select Cash or Cheque as the payment method"));
    }

    let company = clean_optional(&expense.company, COMPANY_MAX, "The company name")?;
    let invoice_number = clean_optional(&expense.invoice_number, INVOICE_MAX, "The invoice number")?;

    if name == CREDIT_BILL {
        if company.is_none() {
            return Err(invalid("Enter the company for a credit bill"));
        }
        if invoice_number.is_none() {
            return Err(invalid("Enter the invoice number for a credit bill"));
        }
        if expense.credit_period_days.is_none() {
            return Err(invalid("Enter the credit period for a credit bill"));
        }
    }

    let due_date = match expense.credit_period_days {
        None => None,
        Some(days) if days > CREDIT_PERIOD_MAX => {
            return Err(AppErrors::InvalidInput(format!("The credit period can be {CREDIT_PERIOD_MAX} days at most")));
        }
        Some(days) => Some(
            today.checked_add_signed(Duration::days(i64::from(days))).ok_or_else(|| invalid("The credit period is too long"))?
        ),
    };

    if expense.payment_method == "CHECK" {
        if expense.checks.len() > CHECKS_MAX {
            return Err(AppErrors::InvalidInput(format!("An expense can be split into {CHECKS_MAX} cheques at most")));
        }
        let mut allocated = Decimal::ZERO;
        for check in &expense.checks {
            check_amount(check.amount, "A cheque amount")?;
            allocated += check.amount;
        }
        if allocated > expense.price {
            return Err(AppErrors::InvalidInput(format!(
                "The cheques add up to more than the amount: Rs. {:.2} allocated, Rs. {:.2} total",
                allocated, expense.price
            )));
        }
    } else if !expense.checks.is_empty() {
        return Err(invalid("Cash expenses cannot have cheques"));
    }

    if let Some(pay_date) = expense.cash_pay_date {
        if expense.payment_method != "CASH" {
            return Err(invalid("Only cash expenses can have a cash pay day"));
        }
        if pay_date < today {
            return Err(invalid("The pay day cannot be a day that has already passed"));
        }
    }

    let note = clean_optional(&expense.note, NOTE_MAX, "The note")?;
    Ok(CleanExpense {
        name: name.to_string(), note, company, invoice_number,
        credit_period_days: expense.credit_period_days, due_date,
    })
}

/// The day a check counts towards the daily limit: the day it was written, or, until then, the
/// day it is meant to be written.
fn counted_day(check: &ExpenseCheck) -> NaiveDate {
    match (check.status.as_str(), check.issued_date) {
        (ISSUED, Some(written)) => written,
        _ => check.planned_date,
    }
}

/// Which checks go over the limit. `rows` are `(check_id, amount, counted day)`. Within a day the
/// checks are taken oldest first (lowest id), so a check that brings the day's total above `limit`
/// is over, and so is every check after it. A check that lands exactly on the limit is not over.
fn over_limit_ids(mut rows: Vec<(i32, Decimal, NaiveDate)>, limit: Decimal) -> HashSet<i32> {
    rows.sort_by_key(|&(id, _, day)| (day, id));
    let mut over = HashSet::new();
    let mut current_day = None;
    let mut total = Decimal::ZERO;
    for (id, amount, day) in rows {
        if current_day != Some(day) {
            current_day = Some(day);
            total = Decimal::ZERO;
        }
        total += amount;
        if total > limit {
            over.insert(id);
        }
    }
    over
}

/// Sets `over_limit` on `checks`. A day's other checks (of any expense) count too, so they are
/// read for every day the given checks fall on.
async fn mark_over_limit(pool: &MySqlPool, checks: &mut [ExpenseCheck]) -> Result<(), AppErrors> {
    let read = |e: sqlx::Error| AppErrors::FailedToGetDataFromDatabase(e.to_string());
    let (Some(first), Some(last)) = (
        checks.iter().map(counted_day).min(),
        checks.iter().map(counted_day).max(),
    ) else {
        return Ok(());
    };

    let limit = sqlx::query_scalar::<_, Decimal>("SELECT setting_value FROM AppSettings WHERE setting_key = 'daily_check_limit';")
        .fetch_one(pool)
        .await
        .map_err(read)?;
    let rows = sqlx::query_as::<_, (i32, Decimal, NaiveDate)>("
            SELECT check_id, amount, d FROM (
                SELECT check_id, amount,
                       CASE WHEN status = 'ISSUED' THEN COALESCE(issued_date, planned_date) ELSE planned_date END AS d
                FROM Expense_Checks
            ) counted
            WHERE d >= ? AND d <= ?;
        ")
        .bind(first)
        .bind(last)
        .fetch_all(pool)
        .await
        .map_err(read)?;

    let over = over_limit_ids(rows, limit);
    for check in checks.iter_mut() {
        check.over_limit = over.contains(&check.check_id);
    }
    Ok(())
}

/// Validates and saves an expense and, for a check expense, its allocated checks.
/// Everything is saved in one transaction. The daily limit does not stop it: see the module docs.
pub async fn insert_expense(pool: &MySqlPool, now: NaiveDateTime, user_id: i64, expense: NewExpense) -> Result<(), AppErrors> {
    let today = now.date();
    let clean = validate(&expense, today)?;
    let mut tx = pool.begin().await.map_err(|e| AppErrors::FailedToGetDataFromDatabase(e.to_string()))?;

    let saved = sqlx::query("
            INSERT INTO Expens (name, price, note, exp_date, exp_time, user_id, payment_method,
                                company, invoice_number, credit_period_days, due_date, cash_pay_date)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?);
        ")
        .bind(clean.name)
        .bind(expense.price)
        .bind(clean.note)
        .bind(today)
        .bind(now.time())
        .bind(user_id)
        .bind(&expense.payment_method)
        .bind(clean.company)
        .bind(clean.invoice_number)
        .bind(clean.credit_period_days)
        .bind(clean.due_date)
        .bind(expense.cash_pay_date)
        .execute(&mut *tx)
        .await
        .map_err(|e| AppErrors::FailedToUpdateDatabase(e.to_string()))?;
    let exp_id = saved.last_insert_id();

    for check in &expense.checks {
        sqlx::query("INSERT INTO Expense_Checks (exp_id, amount, planned_date) VALUES (?, ?, ?);")
            .bind(exp_id)
            .bind(check.amount)
            .bind(today)
            .execute(&mut *tx)
            .await
            .map_err(|e| AppErrors::FailedToUpdateDatabase(e.to_string()))?;
    }

    tx.commit().await.map_err(|e| AppErrors::FailedToUpdateDatabase(e.to_string()))?;
    Ok(())
}

/// Locks an allocated check's row. Errors when it is missing or already written.
async fn lock_allocated_check(conn: &mut sqlx::MySqlConnection, check_id: i32) -> Result<(), AppErrors> {
    let found = sqlx::query_scalar::<_, String>("SELECT status FROM Expense_Checks WHERE check_id = ? FOR UPDATE;")
        .bind(check_id)
        .fetch_optional(&mut *conn)
        .await
        .map_err(|e| AppErrors::FailedToGetDataFromDatabase(e.to_string()))?;
    match found {
        None => Err(AppErrors::InvalidInput("That cheque no longer exists".to_string())),
        Some(status) if status == ISSUED => Err(AppErrors::InvalidInput("That cheque is already marked as written".to_string())),
        Some(_) => Ok(()),
    }
}

/// Marks an allocated check as written. The daily limit does not stop it.
pub async fn issue_check(pool: &MySqlPool, today: NaiveDate, check_id: i32, check_number: &str, issued_date: NaiveDate, check_due_date: Option<NaiveDate>) -> Result<(), AppErrors> {
    let invalid = |msg: &str| AppErrors::InvalidInput(msg.to_string());
    let number = check_number.trim();
    if number.is_empty() {
        return Err(invalid("Enter the cheque number"));
    }
    if number.chars().count() > CHECK_NUMBER_MAX {
        return Err(invalid("The cheque number is too long (30 characters at most)"));
    }
    if issued_date > today {
        return Err(invalid("The day a cheque was written cannot be in the future"));
    }
    if check_due_date.is_some_and(|due| due < issued_date) {
        return Err(invalid("The cheque due date cannot be before the day it was written"));
    }

    let mut tx = pool.begin().await.map_err(|e| AppErrors::FailedToGetDataFromDatabase(e.to_string()))?;
    lock_allocated_check(&mut *tx, check_id).await?;

    sqlx::query("
            UPDATE Expense_Checks
            SET status = 'ISSUED', check_number = ?, issued_date = ?, check_due_date = ?
            WHERE check_id = ?;
        ")
        .bind(number)
        .bind(issued_date)
        .bind(check_due_date)
        .bind(check_id)
        .execute(&mut *tx)
        .await
        .map_err(|e| AppErrors::FailedToUpdateDatabase(e.to_string()))?;

    tx.commit().await.map_err(|e| AppErrors::FailedToUpdateDatabase(e.to_string()))?;
    Ok(())
}

/// Only a written check that has not been issued yet can be issued, on a day from
/// the day it was written up to today.
fn validate_hand_over(
    today: NaiveDate,
    status: &str,
    written_date: Option<NaiveDate>,
    already: Option<NaiveDate>,
    handed_over_date: NaiveDate,
) -> Result<(), AppErrors> {
    let invalid = |msg: &str| AppErrors::InvalidInput(msg.to_string());
    if status != ISSUED {
        return Err(invalid("Mark the cheque as written before issuing it"));
    }
    if already.is_some() {
        return Err(invalid("That cheque is already marked as issued"));
    }
    if handed_over_date > today {
        return Err(invalid("The day a cheque was issued cannot be in the future"));
    }
    if written_date.is_some_and(|written| handed_over_date < written) {
        return Err(invalid("A cheque cannot be issued before the day it was written"));
    }
    Ok(())
}

/// Records the day a written check was issued. The daily limit is not involved.
pub async fn hand_over_check(pool: &MySqlPool, today: NaiveDate, check_id: i32, handed_over_date: NaiveDate) -> Result<(), AppErrors> {
    let mut tx = pool.begin().await.map_err(|e| AppErrors::FailedToGetDataFromDatabase(e.to_string()))?;
    let (status, written_date, already) = sqlx::query_as::<_, (String, Option<NaiveDate>, Option<NaiveDate>)>(
            "SELECT status, issued_date, handed_over_date FROM Expense_Checks WHERE check_id = ? FOR UPDATE;")
        .bind(check_id)
        .fetch_optional(&mut *tx)
        .await
        .map_err(|e| AppErrors::FailedToGetDataFromDatabase(e.to_string()))?
        .ok_or_else(|| AppErrors::InvalidInput("That cheque no longer exists".to_string()))?;
    validate_hand_over(today, &status, written_date, already, handed_over_date)?;

    sqlx::query("UPDATE Expense_Checks SET handed_over_date = ? WHERE check_id = ?;")
        .bind(handed_over_date)
        .bind(check_id)
        .execute(&mut *tx)
        .await
        .map_err(|e| AppErrors::FailedToUpdateDatabase(e.to_string()))?;

    tx.commit().await.map_err(|e| AppErrors::FailedToUpdateDatabase(e.to_string()))
}

/// The columns and joins shared by the day and month lists. A macro (not a `const`) so it can be
/// glued to the rest of each query at compile time: sqlx only accepts SQL that is a string literal.
macro_rules! expense_select {
    () => {
        "
    SELECT e.exp_id, e.name, e.price, e.note, TIME_FORMAT(e.exp_time, '%H:%i') AS exp_time,
           COALESCE(NULLIF(TRIM(u.full_name), ''), u.username) AS added_by,
           e.payment_method, e.exp_date, e.company, e.invoice_number,
           e.credit_period_days, e.due_date, e.cash_pay_date, e.cash_paid_date
    FROM Expens e
    LEFT JOIN Users u ON u.user_id = e.user_id"
    };
}

/// Fills in `checks` for every expense recorded from `start` up to (not including) `end`.
async fn attach_checks(pool: &MySqlPool, expenses: &mut [ExpenseRow], start: NaiveDate, end: NaiveDate) -> Result<(), AppErrors> {
    let mut checks = sqlx::query_as::<_, ExpenseCheck>("
            SELECT c.check_id, c.exp_id, c.amount, c.planned_date, c.status,
                   c.check_number, c.issued_date, c.check_due_date, c.handed_over_date
            FROM Expense_Checks c
            JOIN Expens e ON e.exp_id = c.exp_id
            WHERE e.exp_date >= ? AND e.exp_date < ?
            ORDER BY c.planned_date ASC, c.check_id ASC;
        ")
        .bind(start)
        .bind(end)
        .fetch_all(pool)
        .await
        .map_err(|e| AppErrors::FailedToGetDataFromDatabase(e.to_string()))?;

    mark_over_limit(pool, &mut checks).await?;

    let mut by_expense: HashMap<i32, Vec<ExpenseCheck>> = HashMap::new();
    for check in checks {
        by_expense.entry(check.exp_id).or_default().push(check);
    }
    for expense in expenses.iter_mut() {
        expense.checks = by_expense.remove(&expense.exp_id).unwrap_or_default();
    }
    Ok(())
}

pub async fn expenses_on(pool: &MySqlPool, date: NaiveDate) -> Result<ExpensesDay, AppErrors> {
    let mut expenses = sqlx::query_as::<_, ExpenseRow>(concat!(expense_select!(), " WHERE e.exp_date = ? ORDER BY e.exp_time DESC, e.exp_id DESC;"))
        .bind(date)
        .fetch_all(pool)
        .await
        .map_err(|e| AppErrors::FailedToGetDataFromDatabase(e.to_string()))?;

    let next_day = date.succ_opt().ok_or_else(|| AppErrors::InvalidInput("That day is not valid".to_string()))?;
    attach_checks(pool, &mut expenses, date, next_day).await?;

    let total = expenses.iter().fold(Decimal::ZERO, |sum, e| sum + e.price);
    Ok(ExpensesDay { date: date.to_string(), total, expenses })
}

/// Oldest first: `attach_checks` below takes its date range from the first and last rows.
/// With neither a text nor a date there is nothing to search for, so the list is empty.
pub async fn find_expenses(pool: &MySqlPool, text: &str, date: Option<NaiveDate>) -> Result<Vec<ExpenseRow>, AppErrors> {
    if text.is_empty() && date.is_none() {
        return Ok(Vec::new());
    }
    // LOCATE rather than LIKE, so a typed % or _ is matched as itself.
    let mut expenses = sqlx::query_as::<_, ExpenseRow>(concat!(expense_select!(), "
            WHERE (? = '' OR LOCATE(?, e.company) > 0 OR LOCATE(?, e.invoice_number) > 0)
              AND (? IS NULL OR e.exp_date = ?)
            ORDER BY e.exp_date ASC, e.exp_time ASC, e.exp_id ASC;"))
        .bind(text)
        .bind(text)
        .bind(text)
        .bind(date)
        .bind(date)
        .fetch_all(pool)
        .await
        .map_err(|e| AppErrors::FailedToGetDataFromDatabase(e.to_string()))?;

    if let (Some(first), Some(last)) = (expenses.first().map(|e| e.exp_date), expenses.last().map(|e| e.exp_date)) {
        attach_checks(pool, &mut expenses, first, last + Duration::days(1)).await?;
    }
    Ok(expenses)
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
    let mut expenses = sqlx::query_as::<_, ExpenseRow>(concat!(expense_select!(), " WHERE e.exp_date >= ? AND e.exp_date < ? ORDER BY e.exp_date ASC, e.exp_time ASC, e.exp_id ASC;"))
        .bind(start)
        .bind(next)
        .fetch_all(pool)
        .await
        .map_err(|e| AppErrors::FailedToGetDataFromDatabase(e.to_string()))?;

    attach_checks(pool, &mut expenses, start, next).await?;

    let total = expenses.iter().fold(Decimal::ZERO, |sum, e| sum + e.price);
    Ok(ExpensesMonth { year: start.year(), month: start.month(), total, expenses })
}

/// Written checks whose due date is in the month of `date`, soonest first. A check has no due
/// date until it is written, and the due date is optional, so checks without one are not listed.
pub async fn checks_due_in_month(pool: &MySqlPool, date: NaiveDate) -> Result<Vec<DueCheck>, AppErrors> {
    let (start, next) = month_bounds(date)?;
    sqlx::query_as::<_, DueCheck>("
            SELECT c.check_id, c.exp_id, c.amount, c.check_number, c.issued_date, c.check_due_date,
                   c.handed_over_date, e.name, e.company, e.invoice_number
            FROM Expense_Checks c
            JOIN Expens e ON e.exp_id = c.exp_id
            WHERE c.status = 'ISSUED' AND c.check_due_date >= ? AND c.check_due_date < ?
            ORDER BY c.check_due_date ASC, c.check_id ASC;
        ")
        .bind(start)
        .bind(next)
        .fetch_all(pool)
        .await
        .map_err(|e| AppErrors::FailedToGetDataFromDatabase(e.to_string()))
}

pub async fn unpaid_cash(pool: &MySqlPool) -> Result<Vec<ExpenseRow>, AppErrors> {
    sqlx::query_as::<_, ExpenseRow>(concat!(expense_select!(), "
            WHERE e.payment_method = 'CASH' AND e.cash_pay_date IS NOT NULL AND e.cash_paid_date IS NULL
            ORDER BY e.cash_pay_date ASC, e.exp_id ASC;"))
        .fetch_all(pool)
        .await
        .map_err(|e| AppErrors::FailedToGetDataFromDatabase(e.to_string()))
}

fn not_owed() -> AppErrors {
    AppErrors::InvalidInput("That expense is already paid or no longer exists".to_string())
}

/// Records the day an owed cash expense was paid.
pub async fn mark_cash_paid(pool: &MySqlPool, today: NaiveDate, exp_id: i32, paid_date: NaiveDate) -> Result<(), AppErrors> {
    if paid_date > today {
        return Err(AppErrors::InvalidInput("The day it was paid cannot be in the future".to_string()));
    }
    let res = sqlx::query("
            UPDATE Expens SET cash_paid_date = ?
            WHERE exp_id = ? AND payment_method = 'CASH' AND cash_pay_date IS NOT NULL
                AND cash_paid_date IS NULL AND exp_date <= ?;
        ")
        .bind(paid_date)
        .bind(exp_id)
        .bind(paid_date)
        .execute(pool)
        .await
        .map_err(|e| AppErrors::FailedToUpdateDatabase(e.to_string()))?;
    if res.rows_affected() == 0 {
        return Err(AppErrors::InvalidInput(
            "Could not mark it paid: it is already paid, or that day is before the expense was recorded".to_string(),
        ));
    }
    Ok(())
}

/// Moves the agreed pay day of an owed cash expense.
pub async fn move_cash_pay_date(pool: &MySqlPool, today: NaiveDate, exp_id: i32, pay_date: NaiveDate) -> Result<(), AppErrors> {
    if pay_date < today {
        return Err(AppErrors::InvalidInput("The pay day cannot be a day that has already passed".to_string()));
    }
    let res = sqlx::query("
            UPDATE Expens SET cash_pay_date = ?
            WHERE exp_id = ? AND payment_method = 'CASH' AND cash_pay_date IS NOT NULL AND cash_paid_date IS NULL;
        ")
        .bind(pay_date)
        .bind(exp_id)
        .execute(pool)
        .await
        .map_err(|e| AppErrors::FailedToUpdateDatabase(e.to_string()))?;
    if res.rows_affected() == 0 {
        return Err(not_owed());
    }
    Ok(())
}

fn parse_amount(text: &str) -> Result<Decimal, AppErrors> {
    text.trim().parse().map_err(|_| AppErrors::InvalidInput("Enter a valid amount".to_string()))
}

/// Locks an expense's row and returns its amount, payment method, and how much and how many checks it has.
async fn lock_expense(conn: &mut sqlx::MySqlConnection, exp_id: i32) -> Result<(Decimal, String, Decimal, i64), AppErrors> {
    let read = |e: sqlx::Error| AppErrors::FailedToGetDataFromDatabase(e.to_string());
    let (price, method) = sqlx::query_as::<_, (Decimal, String)>("SELECT price, payment_method FROM Expens WHERE exp_id = ? FOR UPDATE;")
        .bind(exp_id)
        .fetch_optional(&mut *conn)
        .await
        .map_err(read)?
        .ok_or_else(|| AppErrors::InvalidInput("That expense no longer exists".to_string()))?;
    let (allocated, count) = sqlx::query_as::<_, (Decimal, i64)>("SELECT COALESCE(SUM(amount), 0.00), COUNT(*) FROM Expense_Checks WHERE exp_id = ?;")
        .bind(exp_id)
        .fetch_one(&mut *conn)
        .await
        .map_err(read)?;
    Ok((price, method, allocated, count))
}

/// Allocates one more check to a check expense for today, within its remaining amount. The daily limit does not stop it.
pub async fn add_check(pool: &MySqlPool, today: NaiveDate, exp_id: i32, amount: Decimal) -> Result<(), AppErrors> {
    let invalid = |msg: String| AppErrors::InvalidInput(msg);
    check_amount(amount, "A cheque amount")?;

    let mut tx = pool.begin().await.map_err(|e| AppErrors::FailedToGetDataFromDatabase(e.to_string()))?;
    let (price, method, allocated, count) = lock_expense(&mut *tx, exp_id).await?;
    if method != "CHECK" {
        return Err(invalid("Cash expenses cannot have cheques".to_string()));
    }
    if count >= CHECKS_MAX as i64 {
        return Err(invalid(format!("An expense can be split into {CHECKS_MAX} cheques at most")));
    }
    if allocated + amount > price {
        return Err(invalid(format!("Only Rs. {:.2} is left to allocate on this expense", price - allocated)));
    }

    sqlx::query("INSERT INTO Expense_Checks (exp_id, amount, planned_date) VALUES (?, ?, ?);")
        .bind(exp_id)
        .bind(amount)
        .bind(today)
        .execute(&mut *tx)
        .await
        .map_err(|e| AppErrors::FailedToUpdateDatabase(e.to_string()))?;
    tx.commit().await.map_err(|e| AppErrors::FailedToUpdateDatabase(e.to_string()))
}

/// Changes an expense's total. It can never drop below what is already allocated to checks.
pub async fn change_amount(pool: &MySqlPool, exp_id: i32, price: Decimal) -> Result<(), AppErrors> {
    check_amount(price, "Amount")?;
    let mut tx = pool.begin().await.map_err(|e| AppErrors::FailedToGetDataFromDatabase(e.to_string()))?;
    let (_, _, allocated, _) = lock_expense(&mut *tx, exp_id).await?;
    if price < allocated {
        return Err(AppErrors::InvalidInput(format!("Rs. {:.2} is already allocated to cheques; the amount cannot be less", allocated)));
    }
    sqlx::query("UPDATE Expens SET price = ? WHERE exp_id = ?;")
        .bind(price)
        .bind(exp_id)
        .execute(&mut *tx)
        .await
        .map_err(|e| AppErrors::FailedToUpdateDatabase(e.to_string()))?;
    tx.commit().await.map_err(|e| AppErrors::FailedToUpdateDatabase(e.to_string()))
}

pub async fn unallocated_expenses(pool: &MySqlPool) -> Result<Vec<ExpenseRow>, AppErrors> {
    let mut expenses = sqlx::query_as::<_, ExpenseRow>(concat!(expense_select!(), "
            WHERE e.payment_method = 'CHECK'
              AND e.price > (SELECT COALESCE(SUM(c.amount), 0) FROM Expense_Checks c WHERE c.exp_id = e.exp_id)
            ORDER BY e.exp_date ASC, e.exp_id ASC;"))
        .fetch_all(pool)
        .await
        .map_err(|e| AppErrors::FailedToGetDataFromDatabase(e.to_string()))?;

    if let (Some(first), Some(last)) = (expenses.first().map(|e| e.exp_date), expenses.last().map(|e| e.exp_date)) {
        attach_checks(pool, &mut expenses, first, last + Duration::days(1)).await?;
    }
    Ok(expenses)
}

/// Removes one of today's expenses. Its checks go with it (`ON DELETE CASCADE`).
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
    fn today() -> NaiveDate { date(2026, 12, 16) }
    fn money(cents: i64) -> Decimal { Decimal::new(cents, 2) }

    fn cash() -> NewExpense {
        NewExpense {
            name: "Electricity bill".into(), price: money(125_000_00), note: None, payment_method: "CASH".into(),
            company: None, invoice_number: None, credit_period_days: None, checks: vec![],
            cash_pay_date: None,
        }
    }

    fn check_of(cents: i64) -> NewCheck { NewCheck { amount: money(cents) } }

    /// Rs. 125,000 paid as 40,000 + 40,000 + 45,000.
    fn by_check() -> NewExpense {
        NewExpense {
            payment_method: "CHECK".into(), company: Some("Abc Pharma".into()), invoice_number: Some("INV-77".into()),
            checks: vec![
                check_of(40_000_00),
                check_of(40_000_00),
                check_of(45_000_00),
            ],
            ..cash()
        }
    }

    fn message(result: Result<CleanExpense, AppErrors>) -> String {
        match result { Err(AppErrors::InvalidInput(m)) => m, Err(_) => "other error".into(), Ok(_) => "ok".into() }
    }

    #[test]
    fn a_plain_cash_expense_is_fine_and_optional_text_is_cleaned() {
        let clean = validate(&NewExpense { company: Some("   ".into()), invoice_number: Some("  A-1  ".into()), ..cash() }, today()).unwrap();
        assert_eq!(clean.company, None);
        assert_eq!(clean.invoice_number.as_deref(), Some("A-1"));
        assert_eq!(clean.credit_period_days, None);
        assert_eq!(clean.due_date, None);
    }

    #[test]
    fn a_credit_bill_needs_company_invoice_and_credit_period() {
        let credit = || NewExpense {
            name: " Credit bill ".into(), company: Some("Abc Pharma".into()),
            invoice_number: Some("INV-1".into()), credit_period_days: Some(30), ..cash()
        };
        assert!(validate(&credit(), today()).is_ok());
        assert_eq!(message(validate(&NewExpense { company: Some("  ".into()), ..credit() }, today())), "Enter the company for a credit bill");
        assert_eq!(message(validate(&NewExpense { invoice_number: None, ..credit() }, today())), "Enter the invoice number for a credit bill");
        assert_eq!(message(validate(&NewExpense { credit_period_days: None, ..credit() }, today())), "Enter the credit period for a credit bill");
        // Zero days is a number: due the same day.
        assert!(validate(&NewExpense { credit_period_days: Some(0), ..credit() }, today()).is_ok());
    }

    #[test]
    fn other_bill_types_keep_those_fields_optional() {
        for name in ["Cash bill", "Electricity bill"] {
            assert!(validate(&NewExpense { name: name.into(), ..cash() }, today()).is_ok());
        }
    }

    #[test]
    fn the_due_date_is_today_plus_the_credit_period() {
        let clean = validate(&NewExpense { credit_period_days: Some(60), ..cash() }, today()).unwrap();
        assert_eq!(clean.due_date, Some(date(2027, 2, 14)));
        let same_day = validate(&NewExpense { credit_period_days: Some(0), ..cash() }, today()).unwrap();
        assert_eq!(same_day.due_date, Some(today()));
        assert_eq!(message(validate(&NewExpense { credit_period_days: Some(3651), ..cash() }, today())),
                   "The credit period can be 3650 days at most");
    }

    #[test]
    fn a_check_expense_split_into_checks_that_add_up_is_fine() {
        assert!(validate(&by_check(), today()).is_ok());
        // a single check for the whole amount is fine too
        let single = NewExpense { checks: vec![check_of(125_000_00)], ..by_check() };
        assert!(validate(&single, today()).is_ok());
    }

    #[test]
    fn checks_can_cover_part_or_none_of_the_amount_but_never_more() {
        assert!(validate(&NewExpense { checks: vec![], ..by_check() }, today()).is_ok());
        assert!(validate(&NewExpense { checks: vec![check_of(10_000_00)], ..by_check() }, today()).is_ok());
        let over = NewExpense { checks: vec![check_of(125_000_01)], ..by_check() };
        assert!(message(validate(&over, today())).starts_with("The cheques add up to more than the amount"));
    }

    #[test]
    fn each_check_needs_a_positive_amount() {
        let zero = NewExpense { checks: vec![check_of(0), check_of(125_000_00)], ..by_check() };
        assert_eq!(message(validate(&zero, today())), "A cheque amount must be more than 0");
    }

    #[test]
    fn cash_cannot_carry_checks() {
        let cash_with_checks = NewExpense { checks: vec![check_of(125_000_00)], ..cash() };
        assert_eq!(message(validate(&cash_with_checks, today())), "Cash expenses cannot have cheques");
    }

    #[test]
    fn cash_can_be_paid_today_or_later_but_checks_have_no_cash_pay_day() {
        assert!(validate(&NewExpense { cash_pay_date: Some(today()), ..cash() }, today()).is_ok());
        assert!(validate(&NewExpense { cash_pay_date: Some(date(2026, 12, 20)), ..cash() }, today()).is_ok());
        assert_eq!(message(validate(&NewExpense { cash_pay_date: Some(date(2026, 12, 15)), ..cash() }, today())),
                   "The pay day cannot be a day that has already passed");
        assert_eq!(message(validate(&NewExpense { cash_pay_date: Some(today()), ..by_check() }, today())),
                   "Only cash expenses can have a cash pay day");
    }

    #[test]
    fn the_amount_and_name_are_validated() {
        assert_eq!(message(validate(&NewExpense { name: "  ".into(), ..cash() }, today())), "Enter the bill type");
        assert_eq!(message(validate(&NewExpense { price: money(0), ..cash() }, today())), "Amount must be more than 0");
        assert_eq!(message(validate(&NewExpense { price: Decimal::new(1_001, 3), ..cash() }, today())), "Amount can have at most 2 decimal places");
        assert_eq!(message(validate(&NewExpense { payment_method: "CARD".into(), ..cash() }, today())), "Select Cash or Cheque as the payment method");
    }

    #[test]
    fn long_text_is_refused_with_the_field_name() {
        assert_eq!(message(validate(&NewExpense { company: Some("x".repeat(151)), ..cash() }, today())), "The company name is too long (150 characters at most)");
        assert_eq!(message(validate(&NewExpense { invoice_number: Some("x".repeat(51)), ..cash() }, today())), "The invoice number is too long (50 characters at most)");
        assert!(validate(&NewExpense { company: Some("x".repeat(150)), ..cash() }, today()).is_ok());
    }

    #[test]
    fn checks_up_to_the_limit_are_normal_and_the_one_that_crosses_it_and_all_after_are_over() {
        let day = date(2026, 12, 18);
        let rows = vec![
            (1, money(100_000_00), day),
            (2, money(60_000_00), day),    // total 160,000: exactly the limit, still normal
            (3, money(1_00), day),         // 160,000.01: over
            (4, money(5_000_00), day),     // everything after is over
        ];
        let over = over_limit_ids(rows, money(160_000_00));
        assert_eq!(over, HashSet::from([3, 4]));
    }

    #[test]
    fn a_big_check_that_crosses_the_limit_is_over_even_when_it_is_the_first_of_the_day() {
        let day = date(2026, 12, 18);
        assert_eq!(over_limit_ids(vec![(1, money(200_000_00), day)], money(160_000_00)), HashSet::from([1]));
    }

    #[test]
    fn each_day_has_its_own_total_and_checks_are_taken_oldest_first() {
        let (monday, tuesday) = (date(2026, 12, 21), date(2026, 12, 22));
        let rows = vec![
            (9, money(100_000_00), tuesday),
            (5, money(100_000_00), monday),
            (7, money(100_000_00), monday),   // 2nd of Monday, in id order: over
            (8, money(60_000_00), tuesday),   // Tuesday: 100,000 + 60,000: fine
        ];
        assert_eq!(over_limit_ids(rows, money(160_000_00)), HashSet::from([7]));
    }

    #[test]
    fn a_written_check_counts_on_the_day_it_was_written() {
        let check = |status: &str, planned: NaiveDate, written: Option<NaiveDate>| ExpenseCheck {
            check_id: 1, exp_id: 1, amount: money(1_00), planned_date: planned, status: status.into(),
            check_number: None, issued_date: written, check_due_date: None, handed_over_date: None, over_limit: false,
        };
        assert_eq!(counted_day(&check("ALLOCATED", date(2026, 12, 20), None)), date(2026, 12, 20));
        assert_eq!(counted_day(&check(ISSUED, date(2026, 12, 20), Some(date(2026, 12, 18)))), date(2026, 12, 18));
    }

    #[test]
    fn only_a_written_check_can_be_issued_once_on_a_sensible_day() {
        let written = Some(date(2026, 12, 14));
        let run = |status, already, day| validate_hand_over(today(), status, written, already, day);
        assert!(run(ISSUED, None, date(2026, 12, 14)).is_ok());
        assert!(run(ISSUED, None, today()).is_ok());
        assert!(run("ALLOCATED", None, today()).is_err());
        assert!(run(ISSUED, written, today()).is_err());
        assert!(run(ISSUED, None, date(2026, 12, 13)).is_err());
        assert!(run(ISSUED, None, date(2026, 12, 17)).is_err());
    }

    #[test]
    fn month_bounds_handle_year_end_and_leap_year() {
        assert_eq!(month_bounds(date(2026, 12, 14)).unwrap(), (date(2026, 12, 1), date(2027, 1, 1)));
        assert_eq!(month_bounds(date(2028, 2, 29)).unwrap(), (date(2028, 2, 1), date(2028, 3, 1)));
        assert_eq!(month_bounds(date(2026, 1, 31)).unwrap(), (date(2026, 1, 1), date(2026, 2, 1)));
    }
}