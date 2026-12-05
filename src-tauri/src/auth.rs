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

#[derive(serde::Deserialize)]
pub struct NewUser {
    pub username: String,
    pub password: String,
    pub role: String
}

/// Authenticates a user against the database and initializes a session.
///
/// Queries the `Users` table for matching credentials.
///
/// On success, store authenticated [`CurrentUser`] in the managed [`Session`] state and return it to the frontend.
///
/// # Frontend Invocation
///
/// Expects `username` and `password` arguments via `invoke("login", { username, password })`
///
/// # Returns
///
/// * `Ok(Some(CurrentUser))` - Credentials matched abd the session was updated.
/// * `Ok(None) - No users matched the provided credentials. session remains unchanged.
///
/// # Errors
///
/// Returns [`AppErrors::FailedToGetDataFromDatabase`] if MySQL query fails or a database connection cannot be acquired from the pool.
///
/// # Panics
///
/// Panics if the [`Session`] mutex is poisoned.
#[tauri::command]
pub async fn login(pool: State<'_, MySqlPool>, session: State<'_, Session>, username: String, password: String) -> Result<Option<CurrentUser>, AppErrors> {
    let user = sqlx::query_as::<_, CurrentUser>("
            SELECT user_id, username, password_hash, role FROM Users WHERE username = ?;
        ")
        .bind(&username)
        .fetch_optional(pool.inner())
        .await
        .map_err(|e| AppErrors::FailedToGetDataFromDatabase(e.to_string()))?;
    
    if let Some(u) = &user {
        if verify_password(&password, &u.password_hash) {
            *session.0.lock().unwrap() = Some(u.clone());
        }
    }
    
    Ok(user)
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

fn hash_password(password: &String) -> Result<String, AppErrors> {
    match Argon2::default().hash_password(password.as_bytes()) {
        Ok(hash) => Ok(hash.to_string()),
        Err(err) => Err(AppErrors::FailedToHashTheText(err.to_string())),
    }
}

fn verify_password(password_text: &String, password_hash: &String) -> bool {
    let Ok(parsed_hash) = PasswordHash::new(password_hash) else {
        return false;
    };
    
    Argon2::default().verify_password(password_text.as_bytes(), &parsed_hash).is_ok()
}

#[tauri::command]
pub async fn add_user(pool: State<'_, MySqlPool>, session: State<'_, Session>, user: NewUser) -> Result<(), AppErrors> {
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

#[tauri::command]
pub async fn get_all_users(pool: State<'_, MySqlPool>, session: State<'_, Session>) -> Result<Vec<CurrentUser>, AppErrors> {
    require_admin(&session)?;
    sqlx::query_as("
            SELECT user_id, username, password_hash, role FROM Users;
        ")
        .fetch_all(pool.inner())
        .await
        .map_err(|e| AppErrors::FailedToGetDataFromDatabase(e.to_string()))
}