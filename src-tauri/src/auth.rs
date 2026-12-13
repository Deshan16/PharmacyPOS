//! Authenticate and session management in Tauri commands.
//!
//! Manages the active user session in Tauri's managed state ('Session')
//! Only one user session is active per application instance.

use crate::{
    error::AppErrors, session::{CurrentUser, Session, require_admin}
};
use argon2::{Argon2, PasswordHash, PasswordHasher, PasswordVerifier};
use sqlx::MySqlPool;
use tauri::State;

/// `Users.full_name` is VARCHAR(100).
const MAX_FULL_NAME: usize = 100;

/// Payload received from the frontend when creating a new user account.
#[derive(serde::Deserialize)]
pub struct NewUser {
    /// The person's real name, shown on receipts and expense lists (1 to 100 characters).
    pub full_name: String,
    /// Unique login username for the new account.
    pub username: String,
    /// Plaintext password to be hashed with Argon2 before database storage.
    pub password: String,
    /// Access role assigned to the user (e.g., `"admin"`, `"pharmacist"`).
    pub role: String,
}

/// Authenticates a user against the database using Argon2 password verification and initializes a session.
///
/// Queries the `Users` table by `username`, verifies `password` against the stored
/// `password_hash`, and stores the authenticated [`CurrentUser`] in managed [`Session`] state.
///
/// # Arguments
///
/// * `pool` - Shared MySQL connection pool managed by Tauri state.
/// * `session` - Current user [`Session`] state updated upon valid authentication.
/// * `username` - Login username submitted from the frontend.
/// * `password` - Plaintext password to verify against the stored Argon2 hash.
///
/// # Errors
///
/// * Returns [`AppErrors::FailedToGetDataFromDatabase`] if the MySQL query fails.
///
/// # Panics
///
/// * Panics if the [`Session`] mutex is poisoned.
#[tauri::command]
pub async fn login(pool: State<'_, MySqlPool>, session: State<'_, Session>, username: String, password: String) -> Result<Option<CurrentUser>, AppErrors> {
    let user = sqlx::query_as::<_, CurrentUser>("
            SELECT user_id, username, full_name, password_hash, role FROM Users WHERE username = ?;
        ")
        .bind(&username)
        .fetch_optional(pool.inner())
        .await
        .map_err(|e| AppErrors::FailedToGetDataFromDatabase(e.to_string()))?;
    
    if let Some(u) = user && verify_password(&password, &u.password_hash) {
        *session.0.lock().unwrap() = Some(u.clone());
        return Ok(Some(u));
    }
    
    Ok(None)
}

/// Retrieves the currently authenticated user from the active session.
///
/// Returns `None` if no user is logged in or if the session was cleared.
///
/// # Panics
///
/// Panics if the [`Session`] mutex is poisoned.
#[tauri::command]
pub fn get_current_user(session: State<'_, Session>) -> Option<CurrentUser> {
    session.0.lock().unwrap().clone()
}

/// Clears the active user session, logging out the current user.
///
/// Safe to call even no user is currently logged in .
///
///
/// # Panics
///
/// Panics if the [`Session`] mutex is poisoned.
#[tauri::command]
pub fn logout(session: State<'_, Session>) {
    *session.0.lock().unwrap() = None;
}

/// Hashes a plaintext password into a PHC-formatted Argon2 hash string.
///
/// # Arguments
///
/// * `password` - Plaintext password string to hash.
///
/// # Errors
///
/// * Returns [`AppErrors::FailedToHashTheText`] if Argon2 password hashing fails.
fn hash_password(password: &String) -> Result<String, AppErrors> {
    match Argon2::default().hash_password(password.as_bytes()) {
        Ok(hash) => Ok(hash.to_string()),
        Err(err) => Err(AppErrors::FailedToHashTheText(err.to_string())),
    }
}

/// Verifies a plaintext password against a PHC-formatted Argon2 hash string.
///
/// Returns `false` if `password_hash` is malformed or does not match `password_text`.
///
/// # Arguments
///
/// * `password_text` - Plaintext password candidate to check.
/// * `password_hash` - Stored Argon2 hash string loaded from the database.
fn verify_password(password_text: &String, password_hash: &String) -> bool {
    let Ok(parsed_hash) = PasswordHash::new(password_hash) else {
        return false;
    };
    
    Argon2::default().verify_password(password_text.as_bytes(), &parsed_hash).is_ok()
}

/// Creates a new user account in the database with an Argon2-hashed password.
///
/// Requires administrator privileges. Executes within a database transaction.
///
/// # Arguments
///
/// * `pool` - Shared MySQL connection pool managed by Tauri state.
/// * `session` - Current user session state used to verify admin privileges.
/// * `user` - [`NewUser`] payload containing full name, username, plaintext password, and role.
///
/// # Errors
///
/// * Returns an authorization error from [`require_admin`] if the user is not an admin.
/// * Returns [`AppErrors::InvalidInput`] if the full name is empty or longer than 100 characters.
/// * Returns [`AppErrors::FailedToHashTheText`] if password hashing fails.
/// * Returns [`AppErrors::FailedToGetDataFromDatabase`] if acquiring a transaction fails.
/// * Returns [`AppErrors::FailedToUpdateDatabase`] if inserting the user or committing the transaction fails.
#[tauri::command]
pub async fn add_user(pool: State<'_, MySqlPool>, session: State<'_, Session>, user: NewUser) -> Result<(), AppErrors> {
    require_admin(&session)?;
    
    let full_name = user.full_name.trim().to_string();
    if full_name.is_empty() {
        return Err(AppErrors::InvalidInput("Enter the full name.".to_string()));
    }
    if full_name.chars().count() > MAX_FULL_NAME {
        return Err(AppErrors::InvalidInput("The full name is too long (100 characters at most).".to_string()));
    }
    
    let password_hash = hash_password(&user.password)?;
    let mut tx = pool.begin().await.map_err(|err| AppErrors::FailedToGetDataFromDatabase(err.to_string()))?;
    
    sqlx::query("
            INSERT INTO Users (username, full_name, password_hash, role) VALUES
            (?, ?, ?, ?)
        ")
        .bind(user.username)
        .bind(full_name)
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
/// * `pool` - Shared MySQL connection pool managed by Tauri state.
/// * `session` - Current user session state used to verify admin privileges.
///
/// # Errors
///
/// * Returns an authorization error from [`require_admin`] if the user is not an admin.
/// * Returns [`AppErrors::FailedToGetDataFromDatabase`] if the SQL query fails.
#[tauri::command]
pub async fn get_all_users(pool: State<'_, MySqlPool>, session: State<'_, Session>) -> Result<Vec<CurrentUser>, AppErrors> {
    require_admin(&session)?;
    sqlx::query_as("
            SELECT user_id, username, full_name, password_hash, role FROM Users;
        ")
        .fetch_all(pool.inner())
        .await
        .map_err(|e| AppErrors::FailedToGetDataFromDatabase(e.to_string()))
}