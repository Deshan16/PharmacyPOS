//! Sales analytics and reporting data models and aggregation helpers.
//!
//! Computes period-based sales summaries (daily, weekly, monthly, and yearly),
//! payment method breakdowns, time-series chart buckets, and top-selling products.

use crate::session::{Session, require_admin};
use tauri::State;

use std::collections::HashMap;

use chrono::{Datelike, Days, Months, NaiveDate};
use rust_decimal::Decimal;
use sqlx::MySqlPool;

use crate::error::AppErrors;

/// Status of an order that was cancelled. Its goods and money are left out of every report.
const CANCELLED: &str = "cancelled";

/// Single time-series data point used for rendering sales charts on the frontend.
#[derive(serde::Serialize)]
pub struct SalesBucket {
    /// Short axis label (e.g., `"9"`, `"Mon"`, `"16"`).
    pub label: String,
    /// Descriptive label displayed in hover tooltips (e.g., `"09:00"`, `"Mon, 16 Nov 2026"`).
    pub full_label: String,
    /// Net sales revenue recorded within this time bucket.
    /// Serialized as a string to preserve decimal precision in the frontend.
    #[serde(with = "rust_decimal::serde::str")]
    pub total: Decimal,
}


/// Aggregated sales performance for an individual product within a reporting period.
#[derive(serde::Serialize, sqlx::FromRow)]
pub struct TopProduct {
    /// Formatted product display name (combining product name, strength, and dosage form).
    pub product: String,
    /// Total units sold across completed orders in the period.
    /// Serialized as a string to preserve decimal precision in the frontend.
    #[serde(with = "rust_decimal::serde::str")]
    pub quantity: Decimal,
    /// Gross revenue generated (`quantity * price at the time of sale`) prior to order-level discounts.
    /// Serialized as a string to preserve decimal precision in the frontend.
    #[serde(with = "rust_decimal::serde::str")]
    pub revenue: Decimal,
}


/// Comprehensive sales report payload returned to the frontend for a given date range.
#[derive(serde::Serialize)]
pub struct SalesSummary {
    /// Inclusive start date of the reporting period formatted as `"YYYY-MM-DD"`.
    pub range_start: String,
    /// Inclusive end date of the reporting period formatted as `"YYYY-MM-DD"`.
    pub range_end: String,
    /// Total number of completed orders in the period.
    pub order_count: i64,
    /// Net revenue collected after subtracting discounts (`total_amount - discount`).
    /// Serialized as a string to preserve decimal precision in the frontend.
    #[serde(with = "rust_decimal::serde::str")]
    pub total_sales: Decimal,
    /// Total quantity of individual items sold across all completed orders.
    /// Serialized as a string to preserve decimal precision in the frontend.
    #[serde(with = "rust_decimal::serde::str")]
    pub items_sold: Decimal,
    /// Mean net revenue per order, rounded to 2 decimal places (`0` if `order_count` is `0`).
    /// Serialized as a string to preserve decimal precision in the frontend.
    #[serde(with = "rust_decimal::serde::str")]
    pub average_order: Decimal,
    /// Sum of all discounts applied across completed orders.
    /// Serialized as a string to preserve decimal precision in the frontend.
    #[serde(with = "rust_decimal::serde::str")]
    pub discount_total: Decimal,
    /// Net sales revenue collected via cash payments.
    /// Serialized as a string to preserve decimal precision in the frontend.
    #[serde(with = "rust_decimal::serde::str")]
    pub cash_total: Decimal,
    /// Net sales revenue collected via card payments.
    /// Serialized as a string to preserve decimal precision in the frontend.
    #[serde(with = "rust_decimal::serde::str")]
    pub card_total: Decimal,
     /// Net sales revenue collected via QR payments.
    #[serde(with = "rust_decimal::serde::str")]
    pub qr_total: Decimal,
    /// Net sales revenue collected via online payments.
    #[serde(with = "rust_decimal::serde::str")]
    pub online_total: Decimal,
    /// Cash paid out for expenses in the period. Checks and cash still owed are not included.
    #[serde(with = "rust_decimal::serde::str")]
    pub expenses_total: Decimal,
    /// Cash left in the drawer: `cash_total - expenses_total` (can be negative).
    #[serde(with = "rust_decimal::serde::str")]
    pub cash_in_hand: Decimal,
    /// Chronological breakdown of net sales across the period (empty buckets have total `0`).
    pub buckets: Vec<SalesBucket>,
    /// Up to 10 highest-selling products ordered by quantity sold, then by revenue.
    pub top_products: Vec<TopProduct>,
}


/// Internal projection for aggregate order totals queried from the `Orders` table.
#[derive(sqlx::FromRow)]
struct Totals {
    /// Number of orders that received money in the period.
    order_count: i64,
    /// Sum of net sales after discounts.
    total_sales: Decimal,
    /// Net revenue from cash transactions.
    cash_total: Decimal,
    /// Net revenue from card transactions.
    card_total: Decimal,
    /// Net revenue from QR transactions.
    qr_total: Decimal,
    /// Net revenue from online transactions.
    online_total: Decimal,
}

/// Converts a [`sqlx::Error`] into [`AppErrors::FailedToGetDataFromDatabase`].
fn db_err(e: sqlx::Error) -> AppErrors {
    AppErrors::FailedToGetDataFromDatabase(e.to_string())
}

/// Calculates half-open date bounds `[start, end)` for a given reporting period.
///
/// `date` may be any calendar day falling within the target period. Weekly bounds
/// align to Monday as the first day of the week.
///
/// # Arguments
///
/// * `range` - Period identifier (`"daily"`, `"weekly"`, `"monthly"`, or `"yearly"`).
/// * `date` - Anchor date used to determine the enclosing period.
///
/// # Errors
///
/// * Returns [`AppErrors::FailedToGetDataFromDatabase`] if `range` is unrecognized
///   or date arithmetic overflows.
fn bounds(range: &str, date: NaiveDate) -> Result<(NaiveDate, NaiveDate), AppErrors> {
    let bad = || AppErrors::FailedToGetDataFromDatabase(format!("Unknown sales range: {range}"));
    match range {
        "daily" => Ok((date, date + Days::new(1))),
        "weekly" => {
            let start = date - Days::new(date.weekday().num_days_from_monday() as u64); // weeks start on Monday
            Ok((start, start + Days::new(7)))
        }
        "monthly" => {
            let start = date.with_day(1).ok_or_else(bad)?;
            let end = start.checked_add_months(Months::new(1)).ok_or_else(bad)?;
            Ok((start, end))
        }
        "yearly" => {
            let start = NaiveDate::from_ymd_opt(date.year(), 1, 1).ok_or_else(bad)?;
            let end = NaiveDate::from_ymd_opt(date.year() + 1, 1, 1).ok_or_else(bad)?;
            Ok((start, end))
        }
        _ => Err(bad())
    }
}

/// Fetches and aggregates a complete [`SalesSummary`] for the requested period.
///
/// Queries completed orders within `[start, end)`, calculates payment splits and
/// item counts, builds time-series buckets (`hourly`, `daily`, or `monthly`), and
/// retrieves the top 10 selling products.
///
/// # Arguments
///
/// * `pool` - Shared MySQL connection pool.
/// * `range` - Reporting period (`"daily"`, `"weekly"`, `"monthly"`, or `"yearly"`).
/// * `date` - Anchor date identifying which day, week, month, or year to summarize.
///
/// # Errors
///
/// * Returns [`AppErrors::FailedToGetDataFromDatabase`] if `range` is invalid or any SQL query fails.
pub async fn fetch_summary(pool: &MySqlPool, range: &str, date: NaiveDate) -> Result<SalesSummary, AppErrors> {
    let (start, end) = bounds(range, date)?;
    
    // Money counts on the day it moved (Order_Money: payments are positive, refunds negative), so an
    // order paid in parts adds to each day its parts came and a refund lowers the day it was given.
    // Cancelled orders are left out.
    let totals = sqlx::query_as::<_, Totals>("
            SELECT COUNT(DISTINCT CASE WHEN p.amount > 0 AND o.order_status <> 'refunded' THEN p.order_id END) AS order_count,
                COALESCE(SUM(p.amount), 0) AS total_sales,
                COALESCE(SUM(CASE WHEN p.payment_method = 'cash' THEN p.amount END), 0) AS cash_total,
                COALESCE(SUM(CASE WHEN p.payment_method = 'card' THEN p.amount END), 0) AS card_total,
                COALESCE(SUM(CASE WHEN p.payment_method = 'qr' THEN p.amount END), 0) AS qr_total,
                COALESCE(SUM(CASE WHEN p.payment_method = 'online' THEN p.amount END), 0) AS online_total
            FROM Order_Money p
            JOIN Orders o ON o.order_id = p.order_id
            WHERE p.paid_date >= ? AND p.paid_date < ? AND o.order_status <> ?;
        ")
        .bind(start)
        .bind(end)
        .bind(CANCELLED)
        .fetch_one(pool)
        .await
        .map_err(db_err)?;
    
    // A discount is given when the order is made, so it counts on the order date.
    // NULL discounts (orders saved before the discount feature) count as 0.
    let discount_total = sqlx::query_scalar::<_, Decimal>("
            SELECT COALESCE(SUM(COALESCE(discount, 0)), 0)
            FROM Orders
            WHERE order_date >= ? AND order_date < ? AND order_status <> ? AND order_status <> 'refunded';
        ")
        .bind(start)
        .bind(end)
        .bind(CANCELLED)
        .fetch_one(pool)
        .await
        .map_err(db_err)?;
    
    let items_sold = sqlx::query_scalar::<_, Decimal>("
            SELECT COALESCE(SUM(od.bought_quantity), 0)
            FROM Order_Details od
            JOIN Orders o ON o.order_id = od.order_id
            WHERE o.order_date >= ? AND o.order_date < ? AND o.order_status <> ? AND o.order_status <> 'refunded';
        ")
        .bind(start)
        .bind(end)
        .bind(CANCELLED)
        .fetch_one(pool)
        .await
        .map_err(db_err)?;
    
    let expenses_total = sqlx::query_scalar::<_, Decimal>("
            SELECT COALESCE(SUM(price), 0)
            FROM Expens
            WHERE payment_method = 'CASH'
              AND ((cash_pay_date IS NULL AND exp_date >= ? AND exp_date < ?)
                OR (cash_paid_date >= ? AND cash_paid_date < ?));
        ")
        .bind(start)
        .bind(end)
        .bind(start)
        .bind(end)
        .fetch_one(pool)
        .await
        .map_err(db_err)?;
    
    let buckets = match range {
        "daily" => hourly_buckets(pool, start, end).await?,
        "yearly" => monthly_buckets(pool, start, end).await?,
        _ => daily_buckets(pool, start, end, range == "weekly").await?,
    };
    
    // revenue = quantity x the price the line was SOLD at (Order_Details.unit_sell_price),
    // before any order discount. Later price changes on the batch do not alter old sales.
    let top_products = sqlx::query_as::<_, TopProduct>("
            SELECT CONCAT_WS(' ', p.name, m.strength, m.form) AS product,
                SUM(od.bought_quantity) AS quantity,
                SUM(od.bought_quantity * od.unit_sell_price) AS revenue
            FROM Order_Details od
            JOIN Orders o ON o.order_id = od.order_id
            JOIN Batches b ON b.batch_id = od.batch_id
            JOIN Product p ON p.prod_id = b.prod_id
            LEFT JOIN Medicines m ON m.prod_id = p.prod_id
            WHERE o.order_date >= ? AND o.order_date < ? AND o.order_status <> ? AND o.order_status <> 'refunded'
            GROUP BY p.prod_id, p.name, m.strength, m.form
            ORDER BY quantity DESC, revenue DESC
            LIMIT 10;
        ")
        .bind(start)
        .bind(end)
        .bind(CANCELLED)
        .fetch_all(pool)
        .await
        .map_err(db_err)?;
    
    let average_order = if totals.order_count == 0 { Decimal::ZERO } else { (totals.total_sales / Decimal::from(totals.order_count)).round_dp(2) };
    
    Ok(SalesSummary {
        range_start: start.to_string(),
        range_end: (end - Days::new(1)).to_string(),
        order_count: totals.order_count,
        total_sales: totals.total_sales,
        items_sold,
        average_order,
        discount_total,
        cash_total: totals.cash_total,
        card_total: totals.card_total,
        qr_total: totals.qr_total,
        online_total: totals.online_total,
        expenses_total,
        cash_in_hand: totals.cash_total - expenses_total,
        buckets,
        top_products
    })
}

/// Aggregates net sales into 24 hourly buckets (`0..24`) for a single day.
///
/// Hours with no completed orders default to [`Decimal::ZERO`].
async fn hourly_buckets(pool: &MySqlPool, start: NaiveDate, end: NaiveDate) -> Result<Vec<SalesBucket>, AppErrors> {
    let rows = sqlx::query_as::<_, (i64, Decimal)>("
            SELECT CAST(HOUR(p.paid_time) AS SIGNED) AS bucket, SUM(p.amount) AS total
            FROM Order_Money p
            JOIN Orders o ON o.order_id = p.order_id
            WHERE p.paid_date >= ? AND p.paid_date < ? AND o.order_status <> ?
            GROUP BY bucket;
        ")
        .bind(start)
        .bind(end)
        .bind(CANCELLED)
        .fetch_all(pool)
        .await
        .map_err(db_err)?;
    
    let by_hour: HashMap<i64, Decimal> = rows.into_iter().collect();
    Ok((0..24)
        .map(|hour| SalesBucket {
            label: hour.to_string(),
            full_label: format!("{hour:02}:00"),
            total: by_hour.get(&hour).copied().unwrap_or(Decimal::ZERO)
        })
        .collect())
}

/// Aggregates net sales into one bucket per calendar day within `[start, end)`.
///
/// Uses weekday abbreviations (e.g., `"Mon"`) for `label` when `weekly` is `true`,
/// and day-of-month numbers (e.g., `"16"`) otherwise. Days without sales default to `0`.
async fn daily_buckets(pool: &MySqlPool, start: NaiveDate, end: NaiveDate, weekly: bool) -> Result<Vec<SalesBucket>, AppErrors> {
    let rows = sqlx::query_as::<_, (NaiveDate, Decimal)>("
            SELECT p.paid_date, SUM(p.amount) AS total
            FROM Order_Money p
            JOIN Orders o ON o.order_id = p.order_id
            WHERE p.paid_date >= ? AND p.paid_date < ? AND o.order_status <> ?
            GROUP BY p.paid_date;
        ")
        .bind(start)
        .bind(end)
        .bind(CANCELLED)
        .fetch_all(pool)
        .await
        .map_err(db_err)?;
    
    let by_day: HashMap<NaiveDate, Decimal> = rows.into_iter().collect();
    let mut buckets = Vec::new();
    let mut day = start;
    while day < end {
        buckets.push(SalesBucket {
            label: if weekly { day.format("%a").to_string() } else { day.day().to_string() },
            full_label: day.format("%a, %d %b %Y").to_string(),
            total: by_day.get(&day).copied().unwrap_or(Decimal::ZERO)
        });
        day = day + Days::new(1);
    }
    Ok(buckets)
}

/// Tauri command wrapper to retrieve a sales summary report for a given period.
///
/// Requires administrator privileges before delegating to [`fetch_summary`].
///
/// # Arguments
///
/// * `pool` - Shared MySQL connection pool managed by Tauri state.
/// * `session` - Current user session state used to verify admin privileges.
/// * `range` - Reporting period (`"daily"`, `"weekly"`, `"monthly"`, or `"yearly"`).
/// * `date` - Anchor date identifying the target period.
///
/// # Errors
///
/// * Returns an authorization error from [`require_admin`] if the user is not an admin.
/// * Returns [`AppErrors::FailedToGetDataFromDatabase`] if `range` is invalid or any database query fails.

#[tauri::command]
pub async fn get_sales_summary(pool: State<'_, MySqlPool>, session: State<'_, Session>, range: String, date: NaiveDate) -> Result<SalesSummary, AppErrors> {
    require_admin(&session)?;
    fetch_summary(pool.inner(), &range, date).await
}

/// Full English month names indexed `0..12` (January to December) for yearly bucket labels.
const MONTH_NAMES: [&str; 12] = ["January", "February", "March", "April", "May", "June",
    "July", "August", "September", "October", "November", "December"];

/// Aggregates net sales into 12 monthly buckets (`1..=12`) for a calendar year.
///
/// Uses 3-letter month abbreviations (e.g., `"Jan"`) for `label` and full month-year
/// strings (e.g., `"January 2026"`) for `full_label`. Months with no completed orders
/// default to [`Decimal::ZERO`].
async fn monthly_buckets(pool: &MySqlPool, start: NaiveDate, end: NaiveDate) -> Result<Vec<SalesBucket>, AppErrors> {
    let rows = sqlx::query_as::<_, (i64, Decimal)>("
            SELECT CAST(MONTH(p.paid_date) AS SIGNED) AS bucket, SUM(p.amount) AS total
            FROM Order_Money p
            JOIN Orders o ON o.order_id = p.order_id
            WHERE p.paid_date >= ? AND p.paid_date < ? AND o.order_status <> ?
            GROUP BY bucket;
        ")
        .bind(start).bind(end).bind(CANCELLED)
        .fetch_all(pool).await.map_err(db_err)?;
    
    let by_month: HashMap<i64, Decimal> = rows.into_iter().collect();
    Ok((1..=12).map(|month| {
        let name = MONTH_NAMES[(month - 1) as usize];
        SalesBucket {
            label: name[..3].to_string(),                        // "Jan"
            full_label: format!("{} {}", name, start.year()),    // "January 2026"
            total: by_month.get(&month).copied().unwrap_or(Decimal::ZERO),
        }
    }).collect())
}

// ============================================================================
// Profit view
// ============================================================================

/// One bar of the net profit chart (a day, or a month for the yearly range).
#[derive(serde::Serialize)]
pub struct ProfitBucket {
    /// Short axis label (e.g., `"Mon"`, `"16"`, `"Jan"`).
    pub label: String,
    /// Tooltip label (e.g., `"Mon, 16 Nov 2026"`, `"January 2026"`).
    pub full_label: String,
    /// Net sales (cash + card + QR + online) in this bucket.
    #[serde(with = "rust_decimal::serde::str")]
    pub sales: Decimal,
    /// Expenses paid in cash in this bucket.
    #[serde(with = "rust_decimal::serde::str")]
    pub cash_expenses: Decimal,
    /// Written checks whose due date falls in this bucket.
    #[serde(with = "rust_decimal::serde::str")]
    pub cheques_due: Decimal,
    /// `sales - cash_expenses - cheques_due`. Negative when the bucket made a loss.
    #[serde(with = "rust_decimal::serde::str")]
    pub net_profit: Decimal,
}

/// Profit report for one period.
///
/// Net profit = total sales (cash + card + QR + online) - expenses paid in cash - checks falling due,
/// all counted on the same day.
#[derive(serde::Serialize)]
pub struct ProfitSummary {
    /// Inclusive start of the reporting period, `"YYYY-MM-DD"`.
    pub range_start: String,
    /// Inclusive end of the reporting period, `"YYYY-MM-DD"`.
    pub range_end: String,
    #[serde(with = "rust_decimal::serde::str")]
    pub total_sales: Decimal,
    #[serde(with = "rust_decimal::serde::str")]
    pub cash_expenses: Decimal,
    #[serde(with = "rust_decimal::serde::str")]
    pub cheques_due: Decimal,
    #[serde(with = "rust_decimal::serde::str")]
    pub net_profit: Decimal,
    /// Chart bars: one per day (one per month for `"yearly"`). For `"daily"` there is a single
    /// bucket, and the page draws the day as a breakdown from the totals above instead.
    pub buckets: Vec<ProfitBucket>,
}

/// Sums `(date, amount)` rows into a per-day map.
fn day_map(rows: Vec<(NaiveDate, Decimal)>) -> HashMap<NaiveDate, Decimal> {
    let mut map = HashMap::new();
    for (day, amount) in rows {
        *map.entry(day).or_insert(Decimal::ZERO) += amount;
    }
    map
}

/// Builds the profit report for the period containing `date`.
pub async fn fetch_profit(pool: &MySqlPool, range: &str, date: NaiveDate) -> Result<ProfitSummary, AppErrors> {
    let (start, end) = bounds(range, date)?;
    
    // all money received, whatever the payment method (cash + card + QR + online)
    let sales = day_map(sqlx::query_as::<_, (NaiveDate, Decimal)>("
            SELECT p.paid_date, SUM(p.amount)
            FROM Order_Money p
            JOIN Orders o ON o.order_id = p.order_id
            WHERE p.paid_date >= ? AND p.paid_date < ? AND o.order_status <> ?
            GROUP BY p.paid_date;
        ")
        .bind(start).bind(end).bind(CANCELLED)
        .fetch_all(pool).await.map_err(db_err)?);
    
    // cash expenses count on the day the cash left the drawer: the day they were recorded,
    // or, for cash paid later, the day it was actually paid. Still-owed cash is left out.
    let cash = day_map(sqlx::query_as::<_, (NaiveDate, Decimal)>("
            SELECT d, SUM(price) FROM (
                SELECT price,
                       CASE WHEN cash_pay_date IS NULL THEN exp_date ELSE cash_paid_date END AS d
                FROM Expens
                WHERE payment_method = 'CASH'
            ) paid
            WHERE d IS NOT NULL AND d >= ? AND d < ?
            GROUP BY d;
        ")
        .bind(start).bind(end)
        .fetch_all(pool).await.map_err(db_err)?);
    
    // written checks count on their due date
    let cheques = day_map(sqlx::query_as::<_, (NaiveDate, Decimal)>("
            SELECT check_due_date, SUM(amount)
            FROM Expense_Checks
            WHERE status = 'ISSUED' AND check_due_date >= ? AND check_due_date < ?
            GROUP BY check_due_date;
        ")
        .bind(start).bind(end)
        .fetch_all(pool).await.map_err(db_err)?);
    
    let zero = Decimal::ZERO;
    let amounts = |day: NaiveDate| (
        sales.get(&day).copied().unwrap_or(zero),
        cash.get(&day).copied().unwrap_or(zero),
        cheques.get(&day).copied().unwrap_or(zero),
    );
    
    // chart buckets: one per month for a year, otherwise one per day
    let mut buckets = Vec::new();
    if range == "yearly" {
        for month in 1..=12u32 {
            let first = NaiveDate::from_ymd_opt(start.year(), month, 1)
                .ok_or_else(|| AppErrors::FailedToGetDataFromDatabase("Invalid month".to_string()))?;
            let next = first.checked_add_months(Months::new(1))
                .ok_or_else(|| AppErrors::FailedToGetDataFromDatabase("Invalid month".to_string()))?;
            let (mut s, mut c, mut q) = (zero, zero, zero);
            let mut day = first;
            while day < next {
                let (ds, dc, dq) = amounts(day);
                s += ds; c += dc; q += dq;
                day = day + Days::new(1);
            }
            let name = MONTH_NAMES[(month - 1) as usize];
            buckets.push(ProfitBucket {
                label: name[..3].to_string(),
                full_label: format!("{} {}", name, start.year()),
                sales: s, cash_expenses: c, cheques_due: q, net_profit: s - c - q,
            });
        }
    } else {
        let weekly = range == "weekly";
        let mut day = start;
        while day < end {
            let (s, c, q) = amounts(day);
            buckets.push(ProfitBucket {
                label: if weekly || range == "daily" { day.format("%a").to_string() } else { day.day().to_string() },
                full_label: day.format("%a, %d %b %Y").to_string(),
                sales: s, cash_expenses: c, cheques_due: q, net_profit: s - c - q,
            });
            day = day + Days::new(1);
        }
    }
    
    // headline totals
    let (mut total_sales, mut cash_expenses, mut cheques_due) = (zero, zero, zero);
    let mut day = start;
    while day < end {
        let (s, c, q) = amounts(day);
        total_sales += s; cash_expenses += c; cheques_due += q;
        day = day + Days::new(1);
    }
    
    Ok(ProfitSummary {
        range_start: start.to_string(),
        range_end: (end - Days::new(1)).to_string(),
        total_sales,
        cash_expenses,
        cheques_due,
        net_profit: total_sales - cash_expenses - cheques_due,
        buckets,
    })
}

/// Tauri command: profit report (sales - cash expenses - checks due) for a period. Admin only.
#[tauri::command]
pub async fn get_profit_summary(pool: State<'_, MySqlPool>, session: State<'_, Session>, range: String, date: NaiveDate) -> Result<ProfitSummary, AppErrors> {
    require_admin(&session)?;
    fetch_profit(pool.inner(), &range, date).await
}