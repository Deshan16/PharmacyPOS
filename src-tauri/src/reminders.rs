//! Desktop reminders for allocated checks that have not been written yet.
//! A check is allocated for the day it is entered and written later that day, so the reminder
//! waits until the time the admin chose (Settings window) and then repeats until every check is
//! marked as written.

use std::collections::HashSet;

use chrono::{DateTime, Duration, Local, NaiveDate, Timelike};
use rust_decimal::{Decimal, prelude::ToPrimitive};
use sqlx::MySqlPool;
use tauri::{AppHandle, Manager, State};
use tauri_plugin_notification::NotificationExt;

use crate::{error::AppErrors, session::{Session, require_admin}};

/// Used until the admin changes them: start at 8:00 PM, repeat every 90 minutes.
const DEFAULT_START_MINUTE: u32 = 20 * 60;
const DEFAULT_REPEAT_MINUTES: u32 = 90;
/// Shortest and longest gap the admin may choose.
const REPEAT_MIN: u32 = 5;
const REPEAT_MAX: u32 = 720;
const START_KEY: &str = "reminder_start_minute";
const REPEAT_KEY: &str = "reminder_repeat_minutes";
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

/// When and how often to remind.
#[derive(serde::Serialize, Clone, Copy, Debug, PartialEq)]
pub struct ReminderSettings {
    /// Minutes after midnight when reminders start each day. 0 means all day.
    pub start_minute: u32,
    /// Minutes between one reminder and the next.
    pub repeat_minutes: u32,
}

impl Default for ReminderSettings {
    fn default() -> Self {
        Self { start_minute: DEFAULT_START_MINUTE, repeat_minutes: DEFAULT_REPEAT_MINUTES }
    }
}

fn check_settings(start_minute: u32, repeat_minutes: u32) -> Result<ReminderSettings, AppErrors> {
    if start_minute >= 24 * 60 {
        return Err(AppErrors::InvalidInput("Pick a start time between 12:00 AM and 11:59 PM".to_string()));
    }
    if !(REPEAT_MIN..=REPEAT_MAX).contains(&repeat_minutes) {
        return Err(AppErrors::InvalidInput(format!("Repeat every {REPEAT_MIN} to {REPEAT_MAX} minutes")));
    }
    Ok(ReminderSettings { start_minute, repeat_minutes })
}

/// The saved settings. A missing or unusable value falls back to its default.
async fn read_settings(pool: &MySqlPool) -> Result<ReminderSettings, sqlx::Error> {
    let rows = sqlx::query_as::<_, (String, Decimal)>("SELECT setting_key, setting_value FROM AppSettings WHERE setting_key IN (?, ?);")
        .bind(START_KEY)
        .bind(REPEAT_KEY)
        .fetch_all(pool)
        .await?;
    let value = |key: &str, default: u32| {
        rows.iter().find(|(k, _)| k == key).and_then(|(_, v)| v.trunc().to_u32()).unwrap_or(default)
    };
    let saved = check_settings(value(START_KEY, DEFAULT_START_MINUTE), value(REPEAT_KEY, DEFAULT_REPEAT_MINUTES));
    Ok(saved.unwrap_or_default())
}

/// Has the daily start time been reached? `minute_of_day` counts from midnight.
fn reminding_time(minute_of_day: u32, settings: ReminderSettings) -> bool {
    minute_of_day >= settings.start_minute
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
            let settings = read_settings(&pool).await.unwrap_or_default();
            // Not time yet. Reset so the first reminder comes as soon as it is.
            if !reminding_time(now.hour() * 60 + now.minute(), settings) {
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
            let repeat_due = last_sent.is_none_or(|t| now - t >= Duration::minutes(i64::from(settings.repeat_minutes)));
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
#[tauri::command]
pub async fn get_reminder_settings(pool: State<'_, MySqlPool>, session: State<'_, Session>) -> Result<ReminderSettings, AppErrors> {
    require_admin(&session)?;
    read_settings(pool.inner()).await.map_err(|e| AppErrors::FailedToGetDataFromDatabase(e.to_string()))
}

#[tauri::command]
pub async fn update_reminder_settings(pool: State<'_, MySqlPool>, session: State<'_, Session>, start_minute: u32, repeat_minutes: u32) -> Result<(), AppErrors> {
    require_admin(&session)?;
    let settings = check_settings(start_minute, repeat_minutes)?;
    let mut tx = pool.begin().await.map_err(|e| AppErrors::FailedToUpdateDatabase(e.to_string()))?;
    for (key, value) in [(START_KEY, settings.start_minute), (REPEAT_KEY, settings.repeat_minutes)] {
        sqlx::query("INSERT INTO AppSettings (setting_key, setting_value) VALUES (?, ?) ON DUPLICATE KEY UPDATE setting_value = VALUES(setting_value);")
            .bind(key)
            .bind(value)
            .execute(&mut *tx)
            .await
            .map_err(|e| AppErrors::FailedToUpdateDatabase(e.to_string()))?;
    }
    tx.commit().await.map_err(|e| AppErrors::FailedToUpdateDatabase(e.to_string()))
}

#[cfg(test)]
mod tests {
    use super::*;

    fn check(days_ago: i64, today: NaiveDate) -> DueCheck {
        DueCheck { check_id: 1, name: "Credit bill".into(), company: Some("Abc Pharma".into()),
                   amount: Decimal::new(40_000_00, 2), planned_date: today - Duration::days(days_ago) }
    }

    fn at(start_minute: u32) -> ReminderSettings {
        ReminderSettings { start_minute, repeat_minutes: 90 }
    }

    #[test]
    fn reminders_wait_for_the_chosen_time() {
        let half_past_seven = 19 * 60 + 30;
        assert!(!reminding_time(half_past_seven - 1, at(half_past_seven)));
        assert!(reminding_time(half_past_seven, at(half_past_seven)));
        assert!(reminding_time(23 * 60 + 59, at(half_past_seven)));
        // 0 = all day
        assert!(reminding_time(0, at(0)));
        assert!(reminding_time(9 * 60, at(0)));
    }

    #[test]
    fn the_defaults_are_8pm_every_90_minutes() {
        assert_eq!(ReminderSettings::default(), ReminderSettings { start_minute: 1200, repeat_minutes: 90 });
    }

    #[test]
    fn only_sensible_settings_are_accepted() {
        assert!(check_settings(0, 5).is_ok());
        assert!(check_settings(24 * 60 - 1, 720).is_ok());
        assert!(check_settings(24 * 60, 90).is_err());
        assert!(check_settings(1200, 4).is_err());
        assert!(check_settings(1200, 721).is_err());
    }

    #[test]
    fn the_message_says_when_each_cheque_was_allocated() {
        let today = NaiveDate::from_ymd_opt(2026, 12, 20).unwrap();
        assert_eq!(message(&[check(0, today), check(2, today)], today),
                   "Abc Pharma: Rs. 40000.00, allocated today\nAbc Pharma: Rs. 40000.00, allocated 2 day(s) ago");
    }
}
