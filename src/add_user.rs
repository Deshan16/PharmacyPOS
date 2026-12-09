use tauri::State;
use sqlx::sqlite::SqlitePool;
use crate::{auth::{NewUser, hash_password}, error::AppErrors, session::{CurrentUser, Session, require_admin}};

/// Creates a new user account in the database with an Argon2-hashed password.
///
/// Requires administrator privileges. Executes within a database transaction.
///
/// # Arguments
///
/// * `pool` - Shared SQLite connection pool managed by Tauri state.
/// * `session` - Current user session state used to verify admin privileges.
/// * `user` - [`NewUser`] payload containing username, plaintext password, and role.
///
/// # Errors
///
/// * Returns an authorization error from [`require_admin`] if the user is not an admin.
/// * Returns [`AppErrors::FailedToHashTheText`] if password hashing fails.
/// * Returns [`AppErrors::FailedToGetDataFromDatabase`] if acquiring a transaction fails.
/// * Returns [`AppErrors::FailedToUpdateDatabase`] if inserting the user or committing the transaction fails.
#[tauri::command]
pub async fn add_user(pool: State<'_, SqlitePool>, session: State<'_, Session>, user: NewUser) -> Result<(), AppErrors> {
    require_admin(&session)?;
    
    let password_hash = hash_password(&user.password)?;
    let mut tx = pool.begin().await.map_err(|err| AppErrors::FailedToGetDataFromDatabase(err.to_string()))?;
    
    sqlx::query("
            INSERT INTO Users (username, password_hash, role) VALUES
            (?, ?, ?)
        ")
        .bind(user.username)
        .bind(password_hash)
        .bind(user.role)
        .execute(&mut *tx)
        .await
        .map_err(|e| AppErrors::FailedToUpdateDatabase(e.to_string()))?;
    
    tx.commit().await.map_err(|err| AppErrors::FailedToUpdateDatabase(err.to_string()))?;
    Ok(())
}

/// Retrieves all registered user accounts from the database.
///
/// Requires administrator privileges. Note that `password_hash` is omitted from
/// frontend serialization via `#[serde(skip_serializing)]` on [`CurrentUser`].
///
/// # Arguments
///
/// * `pool` - Shared SQLite connection pool managed by Tauri state.
/// * `session` - Current user session state used to verify admin privileges.
///
/// # Errors
///
/// * Returns an authorization error from [`require_admin`] if the user is not an admin.
/// * Returns [`AppErrors::FailedToGetDataFromDatabase`] if the SQL query fails.
#[tauri::command]
pub async fn get_all_users(pool: State<'_, SqlitePool>, session: State<'_, Session>) -> Result<Vec<CurrentUser>, AppErrors> {
    require_admin(&session)?;
    sqlx::query_as("
            SELECT user_id, username, password_hash, role FROM Users;
        ")
        .fetch_all(pool.inner())
        .await
        .map_err(|e| AppErrors::FailedToGetDataFromDatabase(e.to_string()))
}