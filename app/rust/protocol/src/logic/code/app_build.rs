//! `readAppBuildRecord` of `src/app-build.ts`.

use serde_json::Value;

use crate::generated::app_build::APP_BUILD_RECORD_SCHEMA;

/// Existing agent labels carry this optional record.
pub const APP_BUILD_LABEL: &str = "lyre.app-build.v1";

/// The record in an agent's labels, when it is present and readable.
pub fn read_app_build_record(labels: Option<&Value>) -> Option<Value> {
    let value = labels?.get(APP_BUILD_LABEL)?.as_str()?;
    if value.is_empty() || value.encode_utf16().count() > 32_768 {
        return None;
    }
    APP_BUILD_RECORD_SCHEMA
        .validate(&serde_json::from_str(value).ok()?)
        .ok()
}
