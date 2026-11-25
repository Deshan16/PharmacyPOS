//! Authenticate and session management in Tauri commands.
//!
//! Manages the active user session in Tauri's managed state ('Session')
//! Only one user session is active per application instance.

use crate::{
    error::AppErrors,
    session::{CurrentUser, Session}
};
use sqlx::MySqlPool;
use tauri::State;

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
            SELECT user_name, role FROM Users WHERE user_name = ? AND password = ?;
        ")
        .bind(username)
        .bind(password)
        .fetch_optional(pool.inner())
        .await
        .map_err(|e| AppErrors::FailedToGetDataFromDatabase(e.to_string()))?;
    
    if let Some(u) = user {
        *session.0.lock().unwrap() = Some(u.clone());
        Ok(Some(u))
    } else {
        Ok(None)
    }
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
