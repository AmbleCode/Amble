//! `owner-lan.ts` pin links and `owner-preview.ts` offer pinning.

use serde_json::Value;

use super::js_trim;
use super::offer::decode_offer_fragment_payload;
use crate::generated::{client_preview, owner_preview, owner_route};
use crate::logic::devices::js::stringify;

const REPAIR: &str = "OWNER_REPAIR_REQUIRED";
const PIN_PREFIX: &str = "lyre://owner-lan#pin=";
const ALPHABET: &[u8] = b"ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_";

fn base64_url_no_pad(bytes: &[u8]) -> String {
    let mut out = String::new();
    for chunk in bytes.chunks(3) {
        let mut block = [0; 4];
        block[1..=chunk.len()].copy_from_slice(chunk);
        let bits = u32::from_be_bytes(block);
        for index in 0..=chunk.len() {
            out.push(char::from(
                ALPHABET[(bits >> (18 - 6 * index)) as usize & 63],
            ));
        }
    }
    out
}

/// `canonicalAmbleLinkScheme`: `amble://` is read as `lyre://`.
fn canonical_amble_link_scheme(value: &str) -> String {
    match value.get(..8) {
        Some(scheme) if scheme.eq_ignore_ascii_case("amble://") => {
            format!("lyre://{}", &value[8..])
        }
        _ => value.to_owned(),
    }
}

fn parse_offer(value: &Value) -> Result<Value, String> {
    owner_route::AUTHENTICATED_OWNER_LAN_OFFER_SCHEMA
        .validate(value)
        .map_err(|failure| failure.to_string())
}

/// `ownerLanPinLink`.
pub fn owner_lan_pin_link(raw: &Value) -> Result<String, String> {
    let pin = parse_offer(raw)?;
    Ok(format!(
        "{PIN_PREFIX}{}",
        base64_url_no_pad(stringify(&pin).as_bytes())
    ))
}

/// `parseOwnerLanPin`.
pub fn parse_owner_lan_pin(raw: &str) -> Result<Value, String> {
    if raw.encode_utf16().count() > 4096 {
        return Err(REPAIR.into());
    }
    let value = canonical_amble_link_scheme(js_trim(raw));
    let parsed = if value.starts_with('{') {
        serde_json::from_str(&value).map_err(|error| error.to_string())
    } else {
        value
            .strip_prefix(PIN_PREFIX)
            .ok_or_else(|| REPAIR.to_owned())
            .and_then(decode_offer_fragment_payload)
    };
    parsed
        .and_then(|pin| parse_offer(&pin))
        .map_err(|_| REPAIR.to_owned())
}

/// `pinnedOwnerPreviewOffer`: the error is the diagnostic code.
pub fn pinned_owner_preview_offer(
    response: &Value,
    server_id: &str,
    daemon_public_key_b64: &str,
) -> Result<Value, String> {
    if owner_preview::OWNER_PREVIEW_UNAVAILABLE_SCHEMA
        .validate(response)
        .is_ok()
    {
        return Err("PREVIEW_ACCESS_UNAVAILABLE".into());
    }
    if let Ok(denial) = client_preview::PREVIEW_DENIAL_SCHEMA.validate(response) {
        return Err(denial["code"].as_str().unwrap_or_default().to_owned());
    }
    let denied = || "OWNER_IDENTITY_DENIED".to_owned();
    let parsed = owner_preview::OWNER_PREVIEW_RESPONSE_SCHEMA
        .validate(response)
        .map_err(|_| denied())?;
    let offer = &parsed["offer"];
    if offer["serverId"] != server_id || offer["daemonPublicKeyB64"] != daemon_public_key_b64 {
        return Err(denied());
    }
    Ok(offer.clone())
}
