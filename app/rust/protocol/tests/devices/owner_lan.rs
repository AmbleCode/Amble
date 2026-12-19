//! Counterpart of `owner-lan.test.ts`.

use amble_protocol::generated::host_config::OWNER_LAN_CONFIG_SCHEMA as CONFIG;
use amble_protocol::generated::owner_route::AUTHENTICATED_OWNER_LAN_OFFER_SCHEMA as OFFER;
use amble_protocol::logic::devices::connect::owner::{owner_lan_pin_link, parse_owner_lan_pin};
use serde_json::{json, Value};

use crate::client_preview::{parsed, rejects, with};

fn pin() -> Value {
    json!({
        "kind": "amble-owner-lan-v1",
        "serverId": "host",
        "daemonPublicKeyB64": format!("{}=", "A".repeat(43)),
        "endpoint": { "address": "192.168.1.2", "port": 6792 },
    })
}

#[test]
fn owner_pin_is_strictly_separate_from_credential_and_preview_offers() {
    parsed(&OFFER, &pin());
    for patch in [
        json!({ "code": "123456" }),
        json!({ "credential": "secret" }),
        json!({ "kind": "lan-e2ee-v1" }),
    ] {
        rejects(&OFFER, &with(&pin(), patch));
    }
}

#[test]
fn owner_lan_cannot_accept_public_loopback_or_ambiguous_endpoint_hints() {
    for address in [
        "127.0.0.1",
        "0.0.0.0",
        "8.8.8.8",
        "192.168.001.2",
        "host.local",
        "192.168.1.999",
    ] {
        let endpoint = json!({ "address": address, "port": 6792 });
        rejects(&OFFER, &with(&pin(), json!({ "endpoint": endpoint })));
    }
}

#[test]
fn owner_listener_enablement_requires_its_own_complete_configuration() {
    assert_eq!(
        parsed(&CONFIG, &json!({ "enabled": false })),
        json!({ "enabled": false })
    );
    rejects(&CONFIG, &json!({ "enabled": true }));
}

#[test]
#[ignore = "needs host_config.refine.a211bb3140 (private LAN address) of the accounts domain"]
fn owner_listener_accepts_a_complete_configuration() {
    parsed(
        &CONFIG,
        &json!({
            "enabled": true,
            "interfaceName": "Ethernet",
            "address": "192.168.1.2",
            "port": 6792,
        }),
    );
}

#[test]
fn an_amble_owner_pin_is_read_like_the_lyre_link_it_is_emitted_as() {
    let link = owner_lan_pin_link(&pin()).unwrap();
    assert!(link.starts_with("lyre://owner-lan#pin="));
    let alias = format!("amble://{}", &link["lyre://".len()..]);
    let read = parse_owner_lan_pin(&link).unwrap();
    assert_eq!(parse_owner_lan_pin(&alias).unwrap(), read);
    assert_eq!(read, pin());
}
