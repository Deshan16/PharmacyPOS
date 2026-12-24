//! Refunds: give back a whole order, completed or pending, within 24 hours of the sale.
//!
//! A refund puts the stock back, returns the money the order had received so far (a pending order
//! may have received none) and marks the order `refunded`. The returned money is saved in
//! `Order_Refunds` and counts against the day the refund was given, so the sales of the day the
//! order was made are never rewritten.
//!
//! # Authentication
//! Every command here needs a signed-in user. The refund is saved with that user's id.

use chrono::{Duration, NaiveDate, NaiveDateTime, NaiveTime};
use rust_decimal::Decimal;
use sqlx::MySqlPool;
use tauri::State;

use crate::{
    error::AppErrors,
    session::{Session, current_user, require_login}
};

/// An order can be refunded for this many hours after it was made.
const REFUND_WINDOW_HOURS: i64 = 24;
const MAX_REASON: usize = 255;

fn read_err(e: sqlx::Error) -> AppErrors {
    AppErrors::FailedToGetDataFromDatabase(e.to_string())
}

fn update_err(e: sqlx::Error) -> AppErrors {
    AppErrors::FailedToUpdateDatabase(e.to_string())
}

/// One line of an order, shown so the cashier can see what is coming back.
#[derive(sqlx::FromRow, serde::Serialize)]
pub struct RefundItem {
    #[serde(skip)]
    pub order_id: i64,
    /// Built the same way as the names on receipts.
    pub name: String,
    #[serde(with = "rust_decimal::serde::str")]
    pub bought_quantity: Decimal,
    #[serde(with = "rust_decimal::serde::str")]
    pub unit_price: Decimal
}

/// An order that is still inside its 24 hour refund window.
#[derive(sqlx::FromRow, serde::Serialize)]
pub struct RefundableOrder {
    pub order_id: i64,
    pub order_date: NaiveDate,
    pub order_time: NaiveTime,
    /// `completed` or `pending`.
    pub order_status: String,
    pub customer_name: Option<String>,
    pub customer_mobile: Option<String>,
    /// Total after the discount.
    #[serde(with = "rust_decimal::serde::str")]
    pub payable: Decimal,
    /// Money received so far. This is what a refund gives back.
    #[serde(with = "rust_decimal::serde::str")]
    pub paid: Decimal,
    /// Minutes left before the refund window closes.
    #[sqlx(skip)]
    pub minutes_left: i64,
    #[sqlx(skip)]
    pub items: Vec<RefundItem>
}

/// Lists completed and pending orders made in the last 24 hours, newest first.
#[tauri::command]
pub async fn list_refundable_orders(pool: State<'_, MySqlPool>, session: State<'_, Session>) -> Result<Vec<RefundableOrder>, AppErrors> {
    require_login(&session)?;
    
    // The same clock that `add_order` stamps orders with.
    let now = chrono::Local::now().naive_local();
    let window = Duration::hours(REFUND_WINDOW_HOURS);
    let cutoff = now - window;
    
    let mut orders = sqlx::query_as::<_, RefundableOrder>("
            SELECT o.order_id, o.order_date, o.order_time, o.order_status,
                o.customer_name, o.customer_mobile,
                o.total_amount - o.discount AS payable,
                COALESCE((SELECT SUM(p.amount) FROM Order_Payments p WHERE p.order_id = o.order_id), 0) AS paid
            FROM Orders o
            WHERE o.order_status IN ('completed', 'pending')
                AND TIMESTAMP(o.order_date, o.order_time) >= ?
            ORDER BY o.order_id DESC;
        ")
        .bind(cutoff)
        .fetch_all(pool.inner())
        .await
        .map_err(read_err)?;
    
    let items = sqlx::query_as::<_, RefundItem>("
            SELECT d.order_id,
                CONCAT(CONCAT_WS(' ', p.name, NULLIF(m.strength, '')),
                    COALESCE(CONCAT(' (', NULLIF(m.brand_name, ''), ')'), '')) AS name,
                d.bought_quantity, d.unit_sell_price AS unit_price
            FROM Order_Details d
            JOIN Orders o ON o.order_id = d.order_id
            JOIN Batches b ON b.batch_id = d.batch_id
            JOIN Product p ON p.prod_id = b.prod_id
            LEFT JOIN Medicines m ON m.prod_id = p.prod_id
            WHERE o.order_status IN ('completed', 'pending')
                AND TIMESTAMP(o.order_date, o.order_time) >= ?
            ORDER BY d.order_detail_id;
        ")
        .bind(cutoff)
        .fetch_all(pool.inner())
        .await
        .map_err(read_err)?;
    
    let mut by_order: std::collections::HashMap<i64, Vec<RefundItem>> = std::collections::HashMap::new();
    for item in items {
        by_order.entry(item.order_id).or_default().push(item);
    }
    for order in &mut orders {
        let placed = NaiveDateTime::new(order.order_date, order.order_time);
        order.minutes_left = (window - (now - placed)).num_minutes().max(0);
        order.items = by_order.remove(&order.order_id).unwrap_or_default();
    }
    
    Ok(orders)
}

/// What a refund gave back.
#[derive(serde::Serialize)]
pub struct RefundResult {
    pub order_id: u64,
    /// Money handed back to the customer. `0.00` for a pending order that had not been paid at all.
    #[serde(with = "rust_decimal::serde::str")]
    pub refunded: Decimal
}

/// Refunds a whole order.
///
/// Runs in one transaction, so a refund is either done completely or not at all:
/// 1. Locks the order and checks that it is `completed` or `pending` and was made less than
///    24 hours ago.
/// 2. Saves the money received so far into `Order_Refunds`, one row for each payment method.
/// 3. Adds each line's quantity back to its batch. A batch that sold out because of this order
///    becomes active again, unless it is expired or was removed.
/// 4. Sets the order status to `refunded`, so it leaves the pending list and cannot be refunded twice.
///
/// # Errors
///
/// * Returns an authentication error from [`current_user`] if no user is logged in.
/// * Returns [`AppErrors::InvalidInput`] (message shown to the cashier) when the order is not found,
///   is already refunded or cancelled, or is older than 24 hours, or when the reason is too long.
/// * Returns [`AppErrors::FailedToUpdateDatabase`] if any database operation fails.
#[tauri::command]
pub async fn refund_order(pool: State<'_, MySqlPool>, session: State<'_, Session>, order_id: u64,
                          reason: Option<String>) -> Result<RefundResult, AppErrors> {
    let user = current_user(&session)?;
    
    let reason = reason.map(|r| r.trim().to_string()).filter(|r| !r.is_empty());
    if let Some(reason) = &reason {
        if reason.chars().count() > MAX_REASON {
            return Err(AppErrors::InvalidInput(format!("The reason is too long ({MAX_REASON} letters at most).")));
        }
    }
    
    let now = chrono::Local::now();
    let mut tx = pool.begin().await.map_err(update_err)?;
    
    // FOR UPDATE locks the order, so it cannot be refunded or paid at the same moment.
    let row: Option<(String, NaiveDate, NaiveTime)> = sqlx::query_as("
            SELECT order_status, order_date, order_time FROM Orders WHERE order_id = ? FOR UPDATE;
        ")
        .bind(order_id)
        .fetch_optional(&mut *tx)
        .await
        .map_err(update_err)?;
    let Some((status, order_date, order_time)) = row else {
        return Err(AppErrors::InvalidInput("Order not found.".to_string()));
    };
    
    match status.as_str() {
        "completed" | "pending" => {}
        "refunded" => return Err(AppErrors::InvalidInput("This order has already been refunded.".to_string())),
        _ => return Err(AppErrors::InvalidInput("This order cannot be refunded.".to_string()))
    }
    
    let placed = NaiveDateTime::new(order_date, order_time);
    if now.naive_local() - placed > Duration::hours(REFUND_WINDOW_HOURS) {
        return Err(AppErrors::InvalidInput(format!(
            "Orders can only be refunded within {REFUND_WINDOW_HOURS} hours of the sale."
        )));
    }
    
    // 2. Give back what was received, in the way it was received.
    let received: Vec<(String, Decimal)> = sqlx::query_as("
            SELECT payment_method, SUM(amount) FROM Order_Payments WHERE order_id = ? GROUP BY payment_method;
        ")
        .bind(order_id)
        .fetch_all(&mut *tx)
        .await
        .map_err(update_err)?;
    
    let mut refunded = Decimal::ZERO;
    for (method, amount) in received {
        if amount <= Decimal::ZERO {
            continue;
        }
        sqlx::query("
                INSERT INTO Order_Refunds (order_id, amount, payment_method, refund_date, refund_time, reason, user_id)
                VALUES (?, ?, ?, ?, ?, ?, ?);
            ")
            .bind(order_id)
            .bind(amount)
            .bind(&method)
            .bind(now.date_naive())
            .bind(now.time())
            .bind(&reason)
            .bind(user.user_id)
            .execute(&mut *tx)
            .await
            .map_err(update_err)?;
        refunded += amount;
    }
    
    // 3. Put the stock back.
    let lines: Vec<(i64, Decimal)> = sqlx::query_as("
            SELECT batch_id, bought_quantity FROM Order_Details WHERE order_id = ?;
        ")
        .bind(order_id)
        .fetch_all(&mut *tx)
        .await
        .map_err(update_err)?;
    
    for (batch_id, quantity) in lines {
        // is_active is set first: MySQL runs the assignments left to right, so it still sees the
        // stock from before this refund. A batch that sold out has 0 stock; one that was disabled or
        // expired with stock left stays off.
        sqlx::query("
                UPDATE Batches
                SET is_active = IF(current_stock <= 0 AND expiry_date >= CURDATE() AND removed_at IS NULL, TRUE, is_active),
                    current_stock = current_stock + ?
                WHERE batch_id = ?;
            ")
            .bind(quantity)
            .bind(batch_id)
            .execute(&mut *tx)
            .await
            .map_err(update_err)?;
    }
    
    // 4. Close the order.
    sqlx::query("UPDATE Orders SET order_status = 'refunded' WHERE order_id = ?;")
        .bind(order_id)
        .execute(&mut *tx)
        .await
        .map_err(update_err)?;
    
    tx.commit().await.map_err(update_err)?;
    
    Ok(RefundResult { order_id, refunded })
}
