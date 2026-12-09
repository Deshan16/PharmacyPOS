
use std::io::Write;

fn log_to_file(msg: String) {
    if let Ok(mut f) = std::fs::OpenOptions::new().create(true).append(true).open("log.txt") {
        let now = chrono::Local::now();
        let _ = writeln!(f, "{:=^80}", format!("[{}::{}]", now.date_naive(), now.time()));
        let _ = writeln!(f, "{}", msg);
        let _ = writeln!(f, "{:=>90}", "");
    }
}

#[derive(Debug)]
pub enum AppErrors {
    #[allow(dead_code)]
    FailedToGetDataFromDatabase(String),
    FailedToParseToDecimal,
    NotLoggedIn,
    NotAllowed,
    #[allow(dead_code)]
    FailedToHashTheText(String),
    #[allow(dead_code)]
    FailedToUpdateDatabase(String)
}

impl serde::Serialize for AppErrors {
    fn serialize<S:serde::Serializer>(&self, serializer: S) -> Result<S::Ok, S::Error> {
        log_to_file(format!("{:?}", self));
        
        let msg = match self {
            AppErrors::FailedToGetDataFromDatabase(_) => "Failed to get data from database",
            AppErrors::FailedToParseToDecimal => "Failed to parsed to Decimal",
            AppErrors::NotLoggedIn => "Please login to an account",
            AppErrors::NotAllowed => "You don't have permission to do this",
            AppErrors::FailedToHashTheText(_) => "Failed to get the password",
            AppErrors::FailedToUpdateDatabase(_) => "Failed to update data due to an error",
        };
        
        serializer.serialize_str(msg)
    }
}