mod auth;
mod billing;
mod error;
mod expired;
mod inventory;
mod new_stock;
mod reorder;
mod sales;
mod session;
mod utility;
mod expenses;
mod receipts;
mod refunds;
mod reminders;

use sqlx::mysql::MySqlPoolOptions;
use tauri::Manager;
use std::io::Write;

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_fs::init())
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_notification::init())
        .setup(|app| {
            let log_dir = app.path().app_log_dir()?;
            std::fs::create_dir_all(&log_dir)?;
            let _ = error::LOG_DIR.set(log_dir.clone());
            let log_file = log_dir.join("panic.log");
            
            let default_hook = std::panic::take_hook();
            std::panic::set_hook(Box::new(move |info| {
                if let Ok(mut f) = std::fs::OpenOptions::new()
                    .create(true)
                    .append(true)
                    .open(&log_file)
                {
                    let _ = writeln!(f, "[{}] {info}", chrono::Local::now());
                }
                default_hook(info); // still prints to the terminal
            }));
            dotenvy::dotenv().ok();
            let url = std::env::var("DATABASE_LINK")?;
            let pool = tauri::async_runtime::block_on(MySqlPoolOptions::new().max_connections(5).connect(&url))?;
            
            // Bring the database up to date (adds any new columns) before anything else touches it.
            tauri::async_runtime::block_on(sqlx::migrate!("./migrations").run(&pool))?;
            
            match tauri::async_runtime::block_on(utility::deactivate_batches(&pool)) {
                Ok(n) => println!("Deactivated {n} batches"),
                Err(e) => eprintln!("Deactivate Failed {:?}", e)
            }
            app.manage(session::Session(std::sync::Mutex::new(None)));
            reminders::start(app.handle().clone(), pool.clone());
            app.manage(pool);
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            auth::login,
            auth::get_current_user,
            auth::logout,
            auth::add_user,
            auth::get_all_users,
            billing::billing_get_product,
            billing::billing_get_batches,
            billing::add_order,
            billing::list_pending_orders,
            billing::add_order_payment,
            refunds::list_refundable_orders,
            refunds::refund_order,
            inventory::inventory_get_product,
            inventory::inventory_get_batches,
            inventory::update_reorder_level,
            inventory::update_expiry_warning,
            inventory::update_price,
            inventory::disable_batch,
            new_stock::add_new_stock,
            new_stock::get_product_id_for_stock,
            reorder::generate_reorder_list,
            expired::generate_expired_list,
            expired::remove_expired_batch,
            sales::get_sales_summary,
            sales::get_profit_summary,
            expenses::add_expense,
            expenses::list_expenses,
            expenses::list_expenses_month,
            expenses::search_expenses,
            expenses::list_checks_due,
            expenses::delete_expense,
            expenses::issue_expense_check,
            expenses::hand_over_expense_check,
            expenses::get_expense_settings,
            expenses::update_daily_check_limit,
            expenses::list_unpaid_cash,
            expenses::pay_cash_expense,
            expenses::reschedule_cash_expense,
            expenses::list_unallocated_checks,
            expenses::add_expense_check,
            expenses::edit_expense_amount,
            receipts::get_recent_receipts,
            reminders::count_due_checks,
            reminders::get_reminder_settings,
            reminders::update_reminder_settings,
        ])
        .on_window_event(|window, event| {
            if window.label() == "main" && matches!(event, tauri::WindowEvent::Destroyed) {
                window.app_handle().exit(0);
            }
        })
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}