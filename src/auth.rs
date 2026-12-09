use tauri::State;
use sqlx::sqlite::SqlitePool;
use argon2::{Argon2, PasswordHash, PasswordHasher, PasswordVerifier};
use crate::{error::AppErrors, session::{CurrentUser, Session}};

/// Payload received from the frontend when creating a new user account.
#[derive(serde::Deserialize)]
pub struct NewUser {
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
/// * `pool` - Shared SQLite connection pool managed by Tauri state.
/// * `session` - Current user [`Session`] state updated upon valid authentication.
/// * `username` - Login username submitted from the frontend.
/// * `password` - Plaintext password to verify against the stored Argon2 hash.
///
/// # Errors
///
/// * Returns [`AppErrors::FailedToGetDataFromDatabase`] if the SQLite query fails.
///
/// # Panics
///
/// * Panics if the [`Session`] mutex is poisoned.
#[tauri::command]
pub async fn login(pool: State<'_, SqlitePool>, session: State<'_, Session>, username: String, password: String) -> Result<Option<CurrentUser>, AppErrors> {
    let user = sqlx::query_as::<_, CurrentUser>("
            SELECT user_id, username, password_hash, role FROM Users WHERE username = ?;
        ")
        .bind(username)
        .fetch_optional(pool.inner())
        .await
        .map_err(|err| AppErrors::FailedToGetDataFromDatabase(err.to_string()))?;
    
    if let Some(u) = user && verify_password(&password, &u.password_hash) {
        *session.0.lock().unwrap() = Some(u.clone());
        return Ok(Some(u));
    }
    Ok(None)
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
pub fn hash_password(password: &String) -> Result<String, AppErrors> {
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