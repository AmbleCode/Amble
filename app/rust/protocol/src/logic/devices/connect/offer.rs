//! `connection-offer.ts` and `connection-offer-wire.ts`: pairing offers and owner invitations.

use serde_json::{json, Value};

use super::endpoints::should_use_tls_for_default_hosted_relay;
use super::js_trim;
use crate::generated::{connection_offer::CONNECTION_OFFER_SCHEMA, remote_access};

const INVALID_INVITATION: &str = "OWNER_INVITATION_INVALID";

/// `atob`: the WHATWG forgiving base64 decoder.
fn atob(text: &str) -> Option<Vec<u8>> {
    let mut data: Vec<u8> = text
        .bytes()
        .filter(|b| !matches!(b, b'\t' | b'\n' | 0x0c | b'\r' | b' '))
        .collect();
    if data.len().is_multiple_of(4) {
        for _ in 0..2 {
            if data.last() == Some(&b'=') {
                data.pop();
            }
        }
    }
    if data.len() % 4 == 1 {
        return None;
    }
    let mut out = Vec::with_capacity(data.len() * 3 / 4);
    let (mut buffer, mut bits) = (0u32, 0);
    for byte in data {
        let sextet = match byte {
            b'A'..=b'Z' => byte - b'A',
            b'a'..=b'z' => byte - b'a' + 26,
            b'0'..=b'9' => byte - b'0' + 52,
            b'+' => 62,
            b'/' => 63,
            _ => return None,
        };
        buffer = (buffer << 6) | u32::from(sextet);
        bits += 6;
        if bits >= 8 {
            bits -= 8;
            out.push((buffer >> bits) as u8);
        }
    }
    Some(out)
}

/// `decodeOfferFragmentPayload`: base64url, strict UTF-8, JSON.
pub fn decode_offer_fragment_payload(encoded: &str) -> Result<Value, String> {
    let base64 = encoded.replace('-', "+").replace('_', "/");
    let units = base64.encode_utf16().count();
    let padded = base64 + &"=".repeat((4 - units % 4) % 4);
    let bytes = atob(&padded).ok_or("Invalid character")?;
    let text = String::from_utf8(bytes).map_err(|_| "The encoded data was not valid")?;
    // `TextDecoder` drops a leading byte order mark.
    let text = text.strip_prefix('\u{feff}').unwrap_or(&text);
    serde_json::from_str(text).map_err(|error| error.to_string())
}

/// `parseConnectionOfferFromUrl`: `None` without an `#offer=` fragment.
pub fn parse_connection_offer_from_url(input: &str) -> Result<Option<Value>, String> {
    let Some((_, encoded)) = js_trim(input).split_once("#offer=") else {
        return Ok(None);
    };
    let encoded = js_trim(encoded);
    if encoded.is_empty() {
        return Ok(None);
    }
    let payload = decode_offer_fragment_payload(encoded)?;
    CONNECTION_OFFER_SCHEMA
        .validate(&payload)
        .map(Some)
        .map_err(|failure| failure.to_string())
}

fn parse_invitation(value: &Value) -> Result<Value, String> {
    remote_access::OWNER_INVITATION_SCHEMA
        .validate(value)
        .map_err(|failure| failure.to_string())
}

/// `ownerInvitationFromConnectionOffer`, for an offer the connection offer schema produced.
pub fn owner_invitation_from_connection_offer(offer: &Value) -> Result<Value, String> {
    let Some(enrollment) = offer["enrollment"].as_object() else {
        return Err("OWNER_HOST_UPDATE_REQUIRED".into());
    };
    let relay = &offer["relay"];
    let use_tls = relay["useTls"].as_bool().unwrap_or_else(|| {
        should_use_tls_for_default_hosted_relay(relay["endpoint"].as_str().unwrap_or_default())
    });
    let mut invitation = enrollment.clone();
    invitation.insert(
        "offer".into(),
        json!({
            "serverId": offer["serverId"],
            "daemonPublicKeyB64": offer["daemonPublicKeyB64"],
            "relayEndpoint": relay["endpoint"],
            "relayUseTls": use_tls,
        }),
    );
    parse_invitation(&Value::Object(invitation))
}

/// `parseOwnerInvitation`: invitation JSON or a pairing URL.
pub fn parse_owner_invitation(input: &str) -> Result<Value, String> {
    if input.encode_utf16().count() > 4096 {
        return Err(INVALID_INVITATION.into());
    }
    let value = js_trim(input);
    if value.starts_with('{') {
        let parsed = serde_json::from_str(value).map_err(|error| error.to_string())?;
        return parse_invitation(&parsed);
    }
    let offer = parse_connection_offer_from_url(value)?.ok_or(INVALID_INVITATION)?;
    owner_invitation_from_connection_offer(&offer)
}
