//! Session state and authentication/authorization guard helpers.
//!
//! Manages the active user session in Tauri application state and provides
//! guard functions (`require_login` and `require_admin`) used to protect commands.


use crate::error::AppErrors;

/// Represents an authenticated user record loaded from the database and stored in session state.
#[derive(Clone, serde::Serialize, sqlx::FromRow)]
pub struct CurrentUser {
    /// Unique database identifier for the user.
    pub user_id: i64,
    /// Unique login username of the user.
    pub username: String,
    /// The person's real name. `None` for an account that has no full name saved yet.
    pub full_name: Option<String>,
    /// Cryptographically hashed password stored in the database for credential verification.
    /// Excluded from serialization so password hashes are never exposed to the frontend.
    #[serde(skip_serializing)]
    pub password_hash: String,
    /// Access role assigned to the user (e.g., `"admin"`, `"pharmacist"`).
    pub role: String,
}

impl CurrentUser {
    /// The name to show to people (receipts, expense lists): the full name, or the username
    /// when no full name is saved.
    pub fn display_name(&self) -> &str {
        self.full_name.as_deref()
            .map(str::trim)
            .filter(|name| !name.is_empty())
            .unwrap_or(&self.username)
    }
}

/// Thread-safe wrapper holding the optional [`CurrentUser`] in Tauri managed state.
///
/// Holds `Some(CurrentUser)` when a user is signed in, or `None` when logged out.
pub struct Session(pub std::sync::Mutex<Option<CurrentUser>>);

/// Verifies that a user is currently logged into the session.
///
/// # Arguments
///
/// * `session` - Reference to the managed [`Session`] state.
///
/// # Errors
///
/// * Returns [`AppErrors::NotLoggedIn`] if no user is currently stored in `session`.
///
/// # Panics
///
/// * Panics if the internal [`std::sync::Mutex`] is poisoned.
pub fn require_login(session: &Session) -> Result<(), AppErrors> {
    match &*session.0.lock().unwrap() {
        Some(_) => Ok(()),
        None => Err(AppErrors::NotLoggedIn("Failed to login".to_string()))
    }
}

/// Returns a copy of the signed-in user.
///
/// # Errors
///
/// * Returns [`AppErrors::NotLoggedIn`] if no user is currently stored in `session`.
///
/// # Panics
///
/// * Panics if the internal [`std::sync::Mutex`] is poisoned.
pub fn current_user(session: &Session) -> Result<CurrentUser, AppErrors> {
    session.0.lock().unwrap().clone()
        .ok_or_else(|| AppErrors::NotLoggedIn("Failed to login".to_string()))
}

/// Verifies that a user is logged in and possesses the `"admin"` role.
///
/// # Arguments
///
/// * `session` - Reference to the managed [`Session`] state.
///
/// # Errors
///
/// * Returns [`AppErrors::NotLoggedIn`] if no user is currently stored in `session`.
/// * Returns [`AppErrors::NotAllowed`] if a user is logged in but their role is not `"admin"`.
///
/// # Panics
///
/// * Panics if the internal [`std::sync::Mutex`] is poisoned.
pub fn require_admin(session: &Session) -> Result<(), AppErrors> {
    match &*session.0.lock().unwrap() {
        Some(user) if user.role == "admin" => Ok(()),
        Some(_) => Err(AppErrors::NotAllowed("Admin Privileges are required".to_string())),
        None => Err(AppErrors::NotLoggedIn("No users are logged in".to_string()))
    }
}