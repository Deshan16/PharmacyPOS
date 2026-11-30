use crate::session::{Session, require_admin};
use tauri::State;

use std::collections::HashMap;

use chrono::{Datelike, Days, Months, NaiveDate};
use rust_decimal::Decimal;
use sqlx::MySqlPool;

use crate::error::AppErrors;

/// Value stored in Orders.order_status for a finished sale (the frontend sends "complete").
const COMPLETE: &str = "complete";

#[derive(serde::Serialize)]
pub struct SalesBucket {
    /// Short axis label: "9", "Mon", "16".
    pub label: String,
    /// Longer text for the hover tooltip: "09:00", "Mon, 16 Nov 2026".
    pub full_label: String,
    #[serde(with = "rust_decimal::serde::str")]
    pub total: Decimal
}

#[derive(serde::Serialize, sqlx::FromRow)]
pub struct TopProduct {
    pub product: String,
    #[serde(with = "rust_decimal::serde::str")]
    pub quantity: Decimal,
    #[serde(with = "rust_decimal::serde::str")]
    pub revenue: Decimal
}

#[derive(serde::Serialize)]
pub struct SalesSummary {
    /// First and last day of the period, "YYYY-MM-DD".
    pub range_start: String,
    pub range_end: String,
    pub order_count: i64,
    /// Money taken after discounts (Orders.total_amount minus Orders.discount).
    #[serde(with = "rust_decimal::serde::str")]
    pub total_sales: Decimal,
    #[serde(with = "rust_decimal::serde::str")]
    pub items_sold: Decimal,
    #[serde(with = "rust_decimal::serde::str")]
    pub average_order: Decimal,
    #[serde(with = "rust_decimal::serde::str")]
    pub discount_total: Decimal,
    #[serde(with = "rust_decimal::serde::str")]
    pub cash_total: Decimal,
    #[serde(with = "rust_decimal::serde::str")]
    pub card_total: Decimal,
    /// Daily: 24 hours. Weekly: 7 days. Monthly: every day of the month. Empty buckets have total 0.
    pub buckets: Vec<SalesBucket>,
    pub top_products: Vec<TopProduct>
}

#[derive(sqlx::FromRow)]
struct Totals {
    order_count: i64,
    total_sales: Decimal,
    discount_total: Decimal,
    cash_total: Decimal,
    card_total: Decimal
}

fn db_err(e: sqlx::Error) -> AppErrors {
    AppErrors::FailedToGetDataFromDatabase(e.to_string())
}

/// First day of the period, and the first day AFTER it. `date` can be any day inside the period.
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

pub async fn fetch_summary(pool: &MySqlPool, range: &str, date: NaiveDate) -> Result<SalesSummary, AppErrors> {
    let (start, end) = bounds(range, date)?;
    
    // NULL discounts (orders saved before the discount feature) count as 0.
    let totals = sqlx::query_as::<_, Totals>("
            SELECT COUNT(*) AS order_count,
                COALESCE(SUM(total_amount - COALESCE(discount, 0)), 0) AS total_sales,
                COALESCE(SUM(COALESCE(discount, 0)), 0) AS discount_total,
                COALESCE(SUM(CASE WHEN payment_method = 'cash' THEN total_amount - COALESCE(discount, 0) END), 0) AS cash_total,
                COALESCE(SUM(CASE WHEN payment_method = 'card' THEN total_amount - COALESCE(discount, 0) END), 0) AS card_total
            FROM Orders
            WHERE order_date >= ? AND order_date < ? AND order_status = ?;
        ")
        .bind(start)
        .bind(end)
        .bind(COMPLETE)
        .fetch_one(pool)
        .await
        .map_err(db_err)?;
    
    let items_sold = sqlx::query_scalar::<_, Decimal>("
            SELECT COALESCE(SUM(od.bought_quantity), 0)
            FROM Order_Details od
            JOIN Orders o ON o.order_id = od.order_id
            WHERE o.order_date >= ? AND o.order_date < ? AND o.order_status = ?;
        ")
        .bind(start)
        .bind(end)
        .bind(COMPLETE)
        .fetch_one(pool)
        .await
        .map_err(db_err)?;
    
    let buckets = match range {
        "daily" => hourly_buckets(pool, start, end).await?,
        "yearly" => monthly_buckets(pool, start, end).await?,
        _ => daily_buckets(pool, start, end, range == "weekly").await?,
    };
    
    // revenue = quantity x the batch's selling price, before any order discount
    let top_products = sqlx::query_as::<_, TopProduct>("
            SELECT CONCAT_WS(' ', p.name, m.strength, m.form) AS product,
                SUM(od.bought_quantity) AS quantity,
                SUM(od.bought_quantity * b.unit_sell_price) AS revenue
            FROM Order_Details od
            JOIN Orders o ON o.order_id = od.order_id
            JOIN Batches b ON b.batch_id = od.batch_id
            JOIN Product p ON p.prod_id = b.prod_id
            LEFT JOIN Medicines m ON m.prod_id = p.prod_id
            WHERE o.order_date >= ? AND o.order_date < ? AND o.order_status = ?
            GROUP BY p.prod_id, p.name, m.strength, m.form
            ORDER BY quantity DESC, revenue DESC
            LIMIT 10;
        ")
        .bind(start)
        .bind(end)
        .bind(COMPLETE)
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
        discount_total: totals.discount_total,
        cash_total: totals.cash_total,
        card_total: totals.card_total,
        buckets,
        top_products
    })
}

/// One bucket per hour (0 to 23) of a single day.
async fn hourly_buckets(pool: &MySqlPool, start: NaiveDate, end: NaiveDate) -> Result<Vec<SalesBucket>, AppErrors> {
    let rows = sqlx::query_as::<_, (i64, Decimal)>("
            SELECT CAST(HOUR(order_time) AS SIGNED) AS bucket,
                SUM(total_amount - COALESCE(discount, 0)) AS total
            FROM Orders
            WHERE order_date >= ? AND order_date < ? AND order_status = ?
            GROUP BY bucket;
        ")
        .bind(start)
        .bind(end)
        .bind(COMPLETE)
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

/// One bucket per calendar day of the period. Days with no sales get total 0.
async fn daily_buckets(pool: &MySqlPool, start: NaiveDate, end: NaiveDate, weekly: bool) -> Result<Vec<SalesBucket>, AppErrors> {
    let rows = sqlx::query_as::<_, (NaiveDate, Decimal)>("
            SELECT order_date, SUM(total_amount - COALESCE(discount, 0)) AS total
            FROM Orders
            WHERE order_date >= ? AND order_date < ? AND order_status = ?
            GROUP BY order_date;
        ")
        .bind(start)
        .bind(end)
        .bind(COMPLETE)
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

#[tauri::command]
pub async fn get_sales_summary(pool: State<'_, MySqlPool>, session: State<'_, Session>, range: String, date: NaiveDate) -> Result<SalesSummary, AppErrors> {
    require_admin(&session)?;
    fetch_summary(pool.inner(), &range, date).await
}

const MONTH_NAMES: [&str; 12] = ["January", "February", "March", "April", "May", "June",
    "July", "August", "September", "October", "November", "December"];

async fn monthly_buckets(pool: &MySqlPool, start: NaiveDate, end: NaiveDate) -> Result<Vec<SalesBucket>, AppErrors> {
    let rows = sqlx::query_as::<_, (i64, Decimal)>("
            SELECT CAST(MONTH(order_date) AS SIGNED) AS bucket,
                SUM(total_amount - COALESCE(discount, 0)) AS total
            FROM Orders
            WHERE order_date >= ? AND order_date < ? AND order_status = ?
            GROUP BY bucket;
        ")
        .bind(start).bind(end).bind(COMPLETE)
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