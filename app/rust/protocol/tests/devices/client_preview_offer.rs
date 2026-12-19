//! Counterpart of `client_preview_offer` tests.

use amble_protocol::generated::client_preview::PREVIEW_OFFER_SCHEMA as OFFER;
use serde_json::{json, Value};

use crate::client_preview::{parsed, rejects, with};

fn identity() -> Value {
    json!({ "serverId": "host", "daemonPublicKeyB64": "pinned" })
}

fn direct() -> Value {
    json!({ "kind": "lan-e2ee-v1", "address": "192.168.4.2", "port": 6791 })
}

fn v2(patch: Value) -> Value {
    with(&with(&identity(), json!({ "version": 2 })), patch)
}

#[test]
fn legacy_relay_offers_and_offline_v2_offers_retain_explicit_transport_semantics() {
    let legacy = parsed(
        &OFFER,
        &with(
            &identity(),
            json!({ "relayEndpoint": "relay.example:443", "relayUseTls": true }),
        ),
    );
    assert!(legacy.get("version").is_none());
    let offline = parsed(&OFFER, &v2(json!({ "direct": direct() })));
    assert!(offline.get("relay").is_none());
}

#[test]
fn v2_accepts_a_lan_candidate_an_overlay_candidate_or_both_but_not_neither() {
    let overlay = json!({ "kind": "lan-e2ee-v1", "address": "100.101.102.103", "port": 6791 });
    parsed(&OFFER, &v2(json!({ "overlay": overlay })));
    parsed(
        &OFFER,
        &v2(json!({ "direct": direct(), "overlay": overlay })),
    );
    rejects(&OFFER, &v2(json!({})));
}

#[test]
fn rejects_nonliteral_or_private_endpoint() {
    for address in [
        "8.8.8.8",
        "127.0.0.1",
        "0.0.0.0",
        "localhost",
        "192.168.1.2@evil",
        "192.168.01.2",
        "192.168.1.256",
    ] {
        let direct = with(&direct(), json!({ "address": address }));
        rejects(&OFFER, &v2(json!({ "direct": direct })));
    }
}

#[test]
fn no_arbitrary_path_userinfo_relay_default_or_invalid_port_can_enter_v2() {
    for changed in [
        json!({ "port": 0 }),
        json!({ "port": 65536 }),
        json!({ "path": "/api/admin" }),
        json!({ "kind": "plaintext" }),
    ] {
        rejects(&OFFER, &v2(json!({ "direct": with(&direct(), changed) })));
    }
    rejects(&OFFER, &v2(json!({ "direct": direct(), "relay": {} })));
}
