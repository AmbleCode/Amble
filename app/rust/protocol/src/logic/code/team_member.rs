//! The computer link of `src/team-member.ts`.

use serde_json::Value;

use super::js::{decode_uri_component, encode_uri_component, trim};
use crate::generated::team_member::TEAM_COMPUTER_LINK_SCHEMA;

pub const TEAM_COMPUTER_LINK_PREFIX: &str = "amble://team-computer#";

/// The link for an already valid `TeamComputerLink`.
pub fn encode_team_computer_link(link: &Value) -> String {
    format!(
        "{TEAM_COMPUTER_LINK_PREFIX}{}",
        encode_uri_component(&link.to_string())
    )
}

pub fn decode_team_computer_link(value: &str) -> Result<Value, &'static str> {
    let text = trim(value);
    let decode = || {
        let body = text.strip_prefix(TEAM_COMPUTER_LINK_PREFIX)?;
        if text.encode_utf16().count() > 4096 {
            return None;
        }
        let link = serde_json::from_str(&decode_uri_component(body)?).ok()?;
        TEAM_COMPUTER_LINK_SCHEMA.validate(&link).ok()
    };
    decode().ok_or("TEAM_COMPUTER_LINK_INVALID")
}
