//! Evening desktop reminders for allocated checks that have not been written yet.
//! A check is allocated for the day it is entered; it is written later that day, so the reminder
//! waits until the evening and then repeats until every check is marked as written.

use std::collections::HashSet;

use chrono::{DateTime, Duration, Local, NaiveDate, Timelike};
use rust_decimal::Decimal;
use sqlx::MySqlPool;
use tauri::{AppHandle, Manager, State};
use tauri_plugin_notification::NotificationExt;

use crate::{error::AppErrors, session::{Session, require_admin}};

/// Reminders start at this hour (24-hour clock, local time), so the cheques can all be written at once.
const REMIND_FROM_HOUR: u32 = 20;
/// Gap between repeated reminders.
const REPEAT_MINUTES: i64 = 90;
/// How often the database is checked.
const POLL_SECONDS: u64 = 60;
/// Most checks listed in one notification.
const MAX_LINES: usize = 4;

#[derive(sqlx::FromRow)]
struct DueCheck {
    check_id: i32,
    name: String,
    company: Option<String>,
    amount: Decimal,
    planned_date: NaiveDate,
}

async fn due_checks(pool: &MySqlPool, today: NaiveDate) -> Result<Vec<DueCheck>, sqlx::Error> {
    sqlx::query_as::<_, DueCheck>(
        "SELECT c.check_id, e.name, e.company, c.amount, c.planned_date
            FROM Expense_Checks c
            JOIN Expens e ON e.exp_id = c.exp_id
            WHERE c.status = 'ALLOCATED' AND c.planned_date <= ?
            ORDER BY c.planned_date, c.check_id;",
    )
    .bind(today)
    .fetch_all(pool)
    .await
}

/// Reminders only run from the evening on.
fn reminding_hours(hour: u32) -> bool {
    hour >= REMIND_FROM_HOUR
}

fn message(checks: &[DueCheck], today: NaiveDate) -> String {
    let mut lines: Vec<String> = checks
        .iter()
        .take(MAX_LINES)
        .map(|c| {
            let when = match (today - c.planned_date).num_days() {
                d if d > 0 => format!("allocated {d} day(s) ago"),
                _ => "allocated today".to_string(),
            };
            let payee = c.company.as_deref().unwrap_or(&c.name);
            format!("{payee}: Rs. {:.2}, {when}", c.amount)
        })
        .collect();
    if checks.len() > MAX_LINES {
        lines.push(format!("+{} more", checks.len() - MAX_LINES));
    }
    lines.join("\n")
}

/// Call once from `setup`, after `Session` is managed.
pub fn start(app: AppHandle, pool: MySqlPool) {
    tauri::async_runtime::spawn(async move {
        let mut last_sent: Option<DateTime<Local>> = None;
        // Checks already included in a reminder, so a newly due one is announced at once.
        let mut seen: HashSet<i32> = HashSet::new();
        let mut tick = tokio::time::interval(std::time::Duration::from_secs(POLL_SECONDS));

        loop {
            tick.tick().await;

            // Expenses are admin only. Reset so the next admin login is reminded at once.
            if require_admin(&app.state::<Session>()).is_err() {
                last_sent = None;
                seen.clear();
                continue;
            }

            let now = Local::now();
            // Before the evening there is nothing to say. Reset so the first reminder comes on the hour.
            if !reminding_hours(now.hour()) {
                last_sent = None;
                seen.clear();
                continue;
            }
            let today = now.date_naive();
            let checks = match due_checks(&pool, today).await {
                Ok(checks) => checks,
                Err(e) => {
                    eprintln!("Cheque reminder query failed: {e}");
                    continue;
                }
            };
            if checks.is_empty() {
                last_sent = None;
                seen.clear();
                continue;
            }

            let has_new = checks.iter().any(|c| !seen.contains(&c.check_id));
            let repeat_due = last_sent.is_none_or(|t| now - t >= Duration::minutes(REPEAT_MINUTES));
            if !has_new && !repeat_due {
                continue;
            }

            let shown = app
                .notification()
                .builder()
                .title(format!("{} cheque(s) not written yet", checks.len()))
                .body(message(&checks, today))
                .show();
            match shown {
                Ok(()) => {
                    last_sent = Some(now);
                    seen = checks.iter().map(|c| c.check_id).collect();
                }
                Err(e) => eprintln!("Cheque reminder failed: {e}"),
            }
        }
    });
}

#[tauri::command]
pub async fn count_due_checks(pool: State<'_, MySqlPool>, session: State<'_, Session>) -> Result<usize, AppErrors> {
    require_admin(&session)?;
    due_checks(pool.inner(), Local::now().date_naive())
        .await
        .map(|checks| checks.len())
        .map_err(|e| AppErrors::FailedToGetDataFromDatabase(e.to_string()))
}
#[cfg(test)]
mod tests {
    use super::*;

    fn check(days_ago: i64, today: NaiveDate) -> DueCheck {
        DueCheck { check_id: 1, name: "Credit bill".into(), company: Some("Abc Pharma".into()),
                   amount: Decimal::new(40_000_00, 2), planned_date: today - Duration::days(days_ago) }
    }

    #[test]
    fn reminders_wait_for_the_evening() {
        assert!(!reminding_hours(9));
        assert!(!reminding_hours(REMIND_FROM_HOUR - 1));
        assert!(reminding_hours(REMIND_FROM_HOUR));
        assert!(reminding_hours(23));
    }

    #[test]
    fn the_message_says_when_each_cheque_was_allocated() {
        let today = NaiveDate::from_ymd_opt(2026, 12, 20).unwrap();
        assert_eq!(message(&[check(0, today), check(2, today)], today),
                   "Abc Pharma: Rs. 40000.00, allocated today\nAbc Pharma: Rs. 40000.00, allocated 2 day(s) ago");
    }
}
