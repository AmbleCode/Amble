//! Counterpart of `remote_access` tests.

use amble_protocol::generated::client_identity::IDENTITY_OPERATION_SCHEMA as OPERATION;
use amble_protocol::generated::messages::SERVER_INFO_STATUS_PAYLOAD_SCHEMA as SERVER_INFO;
use amble_protocol::generated::owner_overlay_offer::OWNER_OVERLAY_OFFER_SCHEMA as OVERLAY;
use amble_protocol::generated::owner_route::AUTHENTICATED_OWNER_LAN_OFFER_SCHEMA as LAN;
use amble_protocol::generated::remote_access::{
    OWNER_ACCOUNT_ENROLLMENT_SCHEMA as ENROLLMENT, OWNER_ACCOUNT_ENROLL_REQUEST_SCHEMA as ENROLL,
    OWNER_MANAGEMENT_REQUEST_SCHEMA as MANAGE, OWNER_MANAGEMENT_RESPONSE_SCHEMA as MANAGED,
    OWNER_READY_SCHEMA as READY,
};
use serde_json::{json, Value};

use crate::client_preview::{parsed, rejects, with};

fn relay_offer() -> Value {
    json!({
        "serverId": "srv_host",
        "daemonPublicKeyB64": "A".repeat(43) + "=",
        "relayEndpoint": "relay.example.test:443",
        "relayUseTls": true,
    })
}

fn enrollment() -> Value {
    json!({
        "principalId": "principal-1",
        "label": "Reviewer phone",
        "credential": "credential",
        "permissions": ["daemon.read", "workspace.read"],
    })
}

#[test]
fn paired_facts_are_opt_in_and_remain_optional_on_list_responses() {
    let request = json!({
        "type": "lyre.owner.manage",
        "action": "list",
        "credential": "c",
        "accessToken": "a".repeat(20),
    });
    assert_eq!(parsed(&MANAGE, &request), request);
    let with_facts = parsed(
        &MANAGE,
        &with(&request, json!({ "includePairingFacts": true })),
    );
    assert_eq!(with_facts["includePairingFacts"], true);
    let response = json!({
        "type": "lyre.owner.managed",
        "action": "list",
        "serverId": "host",
        "principals": [{ "id": "p", "label": "Phone" }],
        "users": [],
    });
    assert_eq!(parsed(&MANAGED, &response), response);
    let principal = with(
        &response["principals"][0],
        json!({ "pairedBy": "This computer", "pairedAt": 1, "lastSeenAt": 2 }),
    );
    let paired = parsed(
        &MANAGED,
        &with(&response, json!({ "principals": [principal] })),
    );
    assert_eq!(paired["principals"].as_array().map(Vec::len), Some(1));
    assert_eq!(paired["principals"][0]["pairedBy"], "This computer");
    assert_eq!(paired["principals"][0]["pairedAt"], 1);
    assert_eq!(paired["principals"][0]["lastSeenAt"], 2);
}

#[test]
fn owner_account_is_a_declared_identity_operation() {
    assert_eq!(
        parsed(&OPERATION, &json!("owner.account")),
        json!("owner.account")
    );
    rejects(&OPERATION, &json!("owner.unknown"));
}

#[test]
fn enrollment_request_is_strict_and_bounds_the_token() {
    let request = json!({
        "type": "lyre.owner.account",
        "accessToken": "account-token-abcdefghijklmnopqrstuvwxyz",
        "identity": { "signature": "A".repeat(86) + "==" },
        "deviceModel": "Reviewer phone",
    });
    assert_eq!(parsed(&ENROLL, &request), request);
    for patch in [
        json!({ "extra": true }),
        json!({ "accessToken": "short" }),
        json!({ "accessToken": "with space and stuff" }),
    ] {
        rejects(&ENROLL, &with(&request, patch));
    }
}

#[test]
fn enrollment_response_carries_the_credential_and_optional_relay_link() {
    assert_eq!(parsed(&ENROLLMENT, &enrollment()), enrollment());
    let linked = parsed(
        &ENROLLMENT,
        &with(&enrollment(), json!({ "relayOffer": relay_offer() })),
    );
    assert_eq!(linked["relayOffer"], relay_offer());
    let unlinked = parsed(
        &ENROLLMENT,
        &with(&enrollment(), json!({ "relayOffer": null })),
    );
    assert_eq!(unlinked.get("relayOffer"), Some(&Value::Null));
    rejects(
        &ENROLLMENT,
        &with(&enrollment(), json!({ "permissions": [] })),
    );
}

#[test]
fn relay_endpoints_are_limited_to_host_port_shapes_before_any_dial() {
    let at = |endpoint: &str| {
        let offer = with(&relay_offer(), json!({ "relayEndpoint": endpoint }));
        with(&enrollment(), json!({ "relayOffer": offer }))
    };
    for endpoint in [
        "https://user:pass@host/path",
        "relay.example.test:443/path",
        "host with spaces:443",
    ] {
        rejects(&ENROLLMENT, &at(endpoint));
    }
    let loopback = parsed(&ENROLLMENT, &at("[::1]:443"));
    assert_eq!(loopback["relayOffer"]["relayEndpoint"], "[::1]:443");
}

fn route_offer(kind: &str, address: &str, port: u32) -> Value {
    json!({
        "kind": kind,
        "serverId": relay_offer()["serverId"],
        "daemonPublicKeyB64": relay_offer()["daemonPublicKeyB64"],
        "endpoint": { "address": address, "port": port },
    })
}

fn overlay_offer(address: &str, port: u32) -> Value {
    route_offer("amble-owner-overlay-v1", address, port)
}

fn lan_offer(address: &str) -> Value {
    route_offer("amble-owner-lan-v1", address, 6792)
}

#[test]
fn only_shared_range_or_private_numeric_endpoints_are_accepted() {
    let offer = overlay_offer("100.101.102.103", 6792);
    assert_eq!(parsed(&OVERLAY, &offer), offer);
    for address in [
        "100.63.255.255",
        "100.128.0.0",
        "172.32.0.1",
        "169.254.1.1",
        "127.0.0.1",
        "8.8.8.8",
        "0.0.0.0",
        "100.101.102.999",
        "fd7a:115c:a1e0::1",
    ] {
        rejects(&OVERLAY, &overlay_offer(address, 6792));
    }
    let edge = parsed(&OVERLAY, &overlay_offer("100.64.0.0", 65535));
    assert_eq!(edge["endpoint"]["address"], "100.64.0.0");
    for address in ["10.147.17.5", "172.16.0.9", "192.168.191.20"] {
        let chosen = parsed(&OVERLAY, &overlay_offer(address, 6792));
        assert_eq!(chosen["endpoint"]["address"], address);
    }
}

#[test]
fn ready_metadata_carries_or_withdraws_the_overlay_route_additively() {
    let ready = json!({ "type": "lyre.owner.ready" });
    assert_eq!(parsed(&READY, &ready), ready);
    let offer = overlay_offer("100.101.102.103", 6792);
    let carried = parsed(&READY, &with(&ready, json!({ "overlayOffer": offer })));
    assert_eq!(carried["overlayOffer"], offer);
    let withdrawn = parsed(&READY, &with(&ready, json!({ "overlayOffer": null })));
    assert_eq!(withdrawn.get("overlayOffer"), Some(&Value::Null));
    let wrong = with(&offer, json!({ "kind": "amble-owner-lan-v1" }));
    rejects(&READY, &with(&ready, json!({ "overlayOffer": wrong })));
}

#[test]
fn accepts_only_private_numeric_lan_endpoints() {
    let offer = lan_offer("192.168.1.20");
    assert_eq!(parsed(&LAN, &offer), offer);
    for address in ["100.101.102.103", "8.8.8.8", "0.0.0.0", "192.168.1.999"] {
        rejects(&LAN, &lan_offer(address));
    }
}

#[test]
#[ignore = "needs the server_info transforms of the messages domain (messages.ts hooks)"]
fn server_info_carries_or_withdraws_the_lan_route_additively() {
    let info = |offer: Value| {
        parsed(
            &SERVER_INFO,
            &json!({
                "status": "server_info",
                "serverId": relay_offer()["serverId"],
                "authenticatedLanOffer": offer,
            }),
        )
    };
    let offer = lan_offer("192.168.1.20");
    assert_eq!(info(offer.clone())["authenticatedLanOffer"], offer);
    assert_eq!(
        info(Value::Null).get("authenticatedLanOffer"),
        Some(&Value::Null)
    );
}
