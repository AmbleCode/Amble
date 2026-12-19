use crate::e2ee_diagnostics::E2eeDiagnosticReason;
use std::fmt;

/// A relay error. `message` is the observable text (it can become a close reason).
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Error {
    message: String,
    /// Local-only diagnostic metadata; never serialized.
    pub(crate) reason: Option<E2eeDiagnosticReason>,
}

impl Error {
    pub fn new(message: impl Into<String>) -> Self {
        Self {
            message: message.into(),
            reason: None,
        }
    }

    pub fn message(&self) -> &str {
        &self.message
    }
}

impl fmt::Display for Error {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        f.write_str(&self.message)
    }
}

impl std::error::Error for Error {}
