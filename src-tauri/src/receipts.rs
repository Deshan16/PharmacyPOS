//! Read-only access to recent sales, for viewing and reprinting receipts.

use chrono::{Days, NaiveDate, NaiveTime};
use rust_decimal::Decimal;
use sqlx::MySqlPool;
use tauri::State;

use crate::{error::AppErrors, session::{Session, require_login}, billing::PaymentLine};

#[derive(sqlx::FromRow, serde::Serialize)]
pub struct ReceiptItem {
    #[serde(skip)]
    pub order_id: i64,
    /// Built the same way as `billName` in the billing table.
    pub name: String,
    #[serde(with = "rust_decimal::serde::str")]
    pub bought_quantity: Decimal,
    #[serde(with = "rust_decimal::serde::str")]
    pub unit_price: Decimal
}

#[derive(sqlx::FromRow, serde::Serialize)]
pub struct Receipt {
    pub order_id: i64,
    pub order_date: NaiveDate,
    pub order_time: NaiveTime,
    pub cashier: String,
    /// Subtotal before the discount.
    #[serde(with = "rust_decimal::serde::str")]
    pub total_amount: Decimal,
    #[serde(with = "rust_decimal::serde::str")]
    pub discount: Decimal,
    pub payment_method: String,
    pub customer_name: Option<String>,
    pub customer_mobile: Option<String>,
    /// Money handed over; `None` for sales made before it was saved.
    #[serde(with = "rust_decimal::serde::str_option")]
    pub amount_paid: Option<Decimal>,
    #[sqlx(skip)]
    pub payments: Vec<PaymentLine>,
    #[sqlx(skip)]
    pub items: Vec<ReceiptItem>
}

#[derive(serde::Serialize)]
pub struct RecentReceipts {
    pub today: NaiveDate,
    /// Newest first.
    pub receipts: Vec<Receipt>
}

fn read_err(e: sqlx::Error) -> AppErrors {
    AppErrors::FailedToGetDataFromDatabase(e.to_string())
}

/// Orders that were fully paid today or yesterday, with their lines. An order is listed on the day
/// of its last payment, so an order handed over earlier and paid today appears under today.
#[tauri::command]
pub async fn get_recent_receipts(pool: State<'_, MySqlPool>, session: State<'_, Session>) -> Result<RecentReceipts, AppErrors> {
    require_login(&session)?;
    
    // The same clock that `add_order` stamps sales with.
    let today = chrono::Local::now().date_naive();
    let yesterday = today - Days::new(1);
    
    let mut receipts = sqlx::query_as::<_, Receipt>("
            SELECT o.order_id, DATE(lp.paid_at) AS order_date, TIME(lp.paid_at) AS order_time,
                COALESCE(NULLIF(TRIM(u.full_name), ''), u.username) AS cashier,
                o.total_amount, o.discount, o.payment_method,
                o.customer_name, o.customer_mobile, o.amount_paid
            FROM Orders o
            JOIN Users u ON u.user_id = o.user_id
            JOIN (SELECT order_id, MAX(TIMESTAMP(paid_date, paid_time)) AS paid_at
                  FROM Order_Payments GROUP BY order_id) lp ON lp.order_id = o.order_id
            WHERE DATE(lp.paid_at) >= ? AND o.order_status = 'completed'
            ORDER BY lp.paid_at DESC, o.order_id DESC;
        ")
        .bind(yesterday)
        .fetch_all(pool.inner())
        .await
        .map_err(read_err)?;
    
    let items = sqlx::query_as::<_, ReceiptItem>("
            SELECT d.order_id,
                CONCAT(CONCAT_WS(' ', p.name, NULLIF(m.strength, '')),
                    COALESCE(CONCAT(' (', NULLIF(m.brand_name, ''), ')'), '')) AS name,
                d.bought_quantity, d.unit_sell_price AS unit_price
            FROM Order_Details d
            JOIN Orders o ON o.order_id = d.order_id
            JOIN Batches b ON b.batch_id = d.batch_id
            JOIN Product p ON p.prod_id = b.prod_id
            LEFT JOIN Medicines m ON m.prod_id = p.prod_id
            JOIN (SELECT order_id, MAX(TIMESTAMP(paid_date, paid_time)) AS paid_at
                  FROM Order_Payments GROUP BY order_id) lp ON lp.order_id = o.order_id
            WHERE DATE(lp.paid_at) >= ? AND o.order_status = 'completed'
            ORDER BY d.order_detail_id;
        ")
        .bind(yesterday)
        .fetch_all(pool.inner())
        .await
        .map_err(read_err)?;
    
    let payments = sqlx::query_as::<_, PaymentLine>("
            SELECT order_id, amount, payment_method, paid_date
            FROM Order_Payments
            WHERE order_id IN (SELECT order_id FROM Order_Payments WHERE paid_date >= ?)
            ORDER BY payment_id;
        ")
        .bind(yesterday)
        .fetch_all(pool.inner())
        .await
        .map_err(read_err)?;
    for payment in payments {
        if let Some(receipt) = receipts.iter_mut().find(|r| r.order_id == payment.order_id) {
            receipt.payments.push(payment);
        }
    }
    
    let mut by_order: std::collections::HashMap<i64, Vec<ReceiptItem>> = std::collections::HashMap::new();
    for item in items {
        by_order.entry(item.order_id).or_default().push(item);
    }
    for receipt in &mut receipts {
        receipt.items = by_order.remove(&receipt.order_id).unwrap_or_default();
    }
    
    Ok(RecentReceipts { today, receipts })
}

/// One order's receipt as it stands now, paid in full or not. Dated by its latest payment.
pub async fn load_receipt(pool: &MySqlPool, order_id: u64) -> Result<Receipt, AppErrors> {
    let mut receipt = sqlx::query_as::<_, Receipt>("
            SELECT o.order_id, p.paid_date AS order_date, p.paid_time AS order_time,
                COALESCE(NULLIF(TRIM(u.full_name), ''), u.username) AS cashier,
                o.total_amount, o.discount, o.payment_method,
                o.customer_name, o.customer_mobile, o.amount_paid
            FROM Orders o
            JOIN Users u ON u.user_id = o.user_id
            JOIN Order_Payments p ON p.order_id = o.order_id
            WHERE o.order_id = ?
            ORDER BY p.payment_id DESC
            LIMIT 1;
        ")
        .bind(order_id)
        .fetch_one(pool)
        .await
        .map_err(read_err)?;
    
    receipt.payments = sqlx::query_as::<_, PaymentLine>("
            SELECT order_id, amount, payment_method, paid_date
            FROM Order_Payments WHERE order_id = ? ORDER BY payment_id;
        ")
        .bind(order_id)
        .fetch_all(pool)
        .await
        .map_err(read_err)?;
    
    receipt.items = sqlx::query_as::<_, ReceiptItem>("
            SELECT d.order_id,
                CONCAT(CONCAT_WS(' ', p.name, NULLIF(m.strength, '')),
                    COALESCE(CONCAT(' (', NULLIF(m.brand_name, ''), ')'), '')) AS name,
                d.bought_quantity, d.unit_sell_price AS unit_price
            FROM Order_Details d
            JOIN Batches b ON b.batch_id = d.batch_id
            JOIN Product p ON p.prod_id = b.prod_id
            LEFT JOIN Medicines m ON m.prod_id = p.prod_id
            WHERE d.order_id = ?
            ORDER BY d.order_detail_id;
        ")
        .bind(order_id)
        .fetch_all(pool)
        .await
        .map_err(read_err)?;
    
    Ok(receipt)
}
