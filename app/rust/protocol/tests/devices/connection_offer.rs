//! Counterpart of `connection_offer` tests.

use amble_protocol::generated::connection_offer::CONNECTION_OFFER_SCHEMA as OFFER;
use amble_protocol::logic::devices::connect::offer::{
    decode_offer_fragment_payload, owner_invitation_from_connection_offer,
    parse_connection_offer_from_url, parse_owner_invitation,
};
use amble_protocol::logic::devices::connect::remote::DAEMON_PERMISSIONS;
use serde_json::{json, Value};

use crate::client_preview::{parsed, with};

fn encode_base64_url_no_pad(input: &str) -> String {
    const ALPHABET: &[u8] = b"ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_";
    let mut out = String::new();
    for chunk in input.as_bytes().chunks(3) {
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

fn from_url(url: &str) -> Option<Value> {
    parse_connection_offer_from_url(url).expect("well-formed offer")
}

#[test]
fn owner_enrollment_keeps_pinned_identity_and_rejects_legacy_authority() {
    let old = parsed(
        &OFFER,
        &json!({
            "v": 2,
            "serverId": "host",
            "daemonPublicKeyB64": "key",
            "relay": { "endpoint": "127.0.0.1:1234", "useTls": false },
        }),
    );
    let error = owner_invitation_from_connection_offer(&old).unwrap_err();
    assert!(error.contains("OWNER_HOST_UPDATE_REQUIRED"), "{error}");
    let offered = with(
        &old,
        json!({ "enrollment": {
            "kind": "amble-owner-v1",
            "code": "one-use",
            "permissions": DAEMON_PERMISSIONS,
        } }),
    );
    let url = format!(
        "https://app.example/#offer={}",
        encode_base64_url_no_pad(&offered.to_string())
    );
    let invitation = parse_owner_invitation(&url).expect("invitation");
    assert_eq!(
        invitation["offer"],
        json!({
            "serverId": "host",
            "daemonPublicKeyB64": "key",
            "relayEndpoint": "127.0.0.1:1234",
            "relayUseTls": false,
        })
    );
    assert_eq!(invitation["code"], "one-use");
    assert_eq!(
        parse_owner_invitation(&invitation.to_string()),
        Ok(invitation)
    );
    let error = parse_owner_invitation(&"x".repeat(4097)).unwrap_err();
    assert!(error.contains("OWNER_INVITATION_INVALID"), "{error}");
}

#[test]
fn decodes_base64url_json_payloads() {
    let payload = json!({
        "v": 2,
        "serverId": "server-123",
        "daemonPublicKeyB64": "pubkey",
        "relay": { "endpoint": "relay.paseo.sh:443" },
    });
    assert_eq!(
        decode_offer_fragment_payload(&encode_base64_url_no_pad(&payload.to_string())),
        Ok(payload)
    );
}

#[test]
fn parses_connection_offers_from_qr_style_urls() {
    let offer = parsed(
        &OFFER,
        &json!({
            "v": 2,
            "serverId": "server-123",
            "daemonPublicKeyB64": "pubkey",
            "relay": { "endpoint": "relay.paseo.sh:443" },
        }),
    );
    let encoded = encode_base64_url_no_pad(&offer.to_string());
    assert_eq!(
        from_url(&format!("https://app.paseo.sh/#offer={encoded}")),
        Some(offer)
    );
}

#[test]
fn leaves_relay_tls_unset_when_absent() {
    let offer = json!({
        "v": 2,
        "serverId": "server-123",
        "daemonPublicKeyB64": "pubkey",
        "relay": { "endpoint": "relay.example.com:80" },
    });
    assert_eq!(parsed(&OFFER, &offer), offer);
}

#[test]
fn round_trips_relay_tls_in_offers_without_rejecting_extra_relay_fields() {
    let offer = parsed(
        &OFFER,
        &json!({
            "v": 2,
            "serverId": "server-123",
            "daemonPublicKeyB64": "pubkey",
            "relay": { "endpoint": "relay.example.com:443", "useTls": true, "extra": "future" },
        }),
    );
    let encoded = encode_base64_url_no_pad(&offer.to_string());
    assert_eq!(
        from_url(&format!("https://app.paseo.sh/#offer={encoded}")),
        Some(json!({
            "v": 2,
            "serverId": "server-123",
            "daemonPublicKeyB64": "pubkey",
            "relay": { "endpoint": "relay.example.com:443", "useTls": true },
        }))
    );
}

#[test]
fn returns_null_when_the_url_has_no_offer_fragment() {
    assert_eq!(from_url("https://app.paseo.sh/pair"), None);
}
