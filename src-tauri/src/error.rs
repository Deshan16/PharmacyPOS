//! Application-wide IPC error types and sanitized error serialization.
//!
//! # Security & Logging Architecture
//! [`AppErrors`] implements a custom [`serde::Serialize`] that separates internal diagnostics
//! from user-facing messages:
//! 1. The full `Debug` representation (including raw database errors) is appended to `log.txt`.
//! 2. A generic, safe message string is serialized across the Tauri IPC boundary so internal
//!    schema details are never exposed to the frontend.

use std::{io::Write, path::PathBuf, sync::OnceLock};

pub static LOG_DIR: OnceLock<PathBuf> = OnceLock::new();

/// Appends a timestamped error entry to `~/.local/share/com.deshan.ph-t-3/logs/log.txt` in the current working directory.
///
/// Silently ignores file I/O failures so logging errors never mask or panic during
/// application error handling.
fn log_to_file(msg: String) {
    let Some(dir) = LOG_DIR.get() else { return; };
    if let Ok(mut f) = std::fs::OpenOptions::new().create(true).append(true).open(dir.join("log.txt")) {
        let now = chrono::Local::now();
        let _ = writeln!(f, "{:=^80}", format!("[{}::{}]", now.date_naive(), now.time()));
        let _ = writeln!(f, "{}", msg);
        let _ = writeln!(f, "{:=>90}", "");
    }
}

/// Unified error type returned by Tauri IPC commands.
///
/// Each variant wraps a detailed internal diagnostic string for logging, while serializing
/// to a sanitized user-facing string when sent to the frontend.
#[derive(Debug)]
pub enum AppErrors {
    /// A database read (`SELECT`) operation or connection acquisition failed.
    #[allow(dead_code)]
    FailedToGetDataFromDatabase(String),
    /// A database write (`INSERT`, `UPDATE`, `DELETE`) or transaction commit failed.
    #[allow(dead_code)]
    FailedToUpdateDatabase(String),
    /// A protected command was invoked without an active user session.
    #[allow(dead_code)]
    NotLoggedIn(String),
    /// The authenticated user's role lacks permission for the requested operation.
    #[allow(dead_code)]
    NotAllowed(String),
    
    FailedToParseToDecimal,
    
    /// Argon2 Failed to hash the given text.
    #[allow(dead_code)]
    FailedToHashTheText(String),
    
    #[allow(dead_code)]
    InvalidInput(String)
}

impl serde::Serialize for AppErrors {
    /// Logs the detailed internal error to `log.txt` and serializes a sanitized
    /// user-facing message for the Tauri frontend.
    ///
    /// # Note
    /// Do not replace this manual implementation with `#[derive(serde::Serialize)]`,
    /// as doing so would expose raw database error strings to the UI and bypass file logging.
    fn serialize<S: serde::Serializer>(&self, serializer: S) -> Result<S::Ok, S::Error> {
        log_to_file(format!("{:?}", self));
        
        let msg: &str = match self {
            AppErrors::FailedToGetDataFromDatabase(_) => "Failed to get data from database due to an error",
            AppErrors::FailedToUpdateDatabase(_) => "Failed to update data due to an error",
            AppErrors::NotLoggedIn(_) => "Please log in again",
            AppErrors::NotAllowed(_) => "You don't have permission to do this",
            AppErrors::FailedToParseToDecimal => "Failed to parse the string -> rust_decimal",
            AppErrors::FailedToHashTheText(_) => "Failed to get the password.",
            // These messages are written by us for the cashier, never raw database text.
            AppErrors::InvalidInput(message) => message.as_str(),
        };
        
        serializer.serialize_str(msg)
    }
}