//! Counterpart of `owner-preview.test.ts`.

use amble_protocol::generated::owner_preview::OWNER_PREVIEW_REQUEST_SCHEMA as REQUEST;
use amble_protocol::logic::devices::connect::owner::pinned_owner_preview_offer;
use serde_json::{json, Value};

use crate::client_preview::{parsed, rejects, with};

fn pinned(response: Value) -> Result<Value, String> {
    pinned_owner_preview_offer(&response, "host", "key")
}

fn request() -> Value {
    json!({ "type": "lyre.owner.preview-offer", "credential": "credential" })
}

#[test]
fn metadata_control_cannot_carry_a_target_enrollment_code_or_permission_escalation() {
    parsed(&REQUEST, &request());
    for extra in [
        json!({ "code": "123456" }),
        json!({ "remote": {} }),
        json!({ "permissions": ["*"] }),
    ] {
        rejects(&REQUEST, &with(&request(), extra));
    }
}

#[test]
fn only_an_explicit_overlay_direct_opt_in_is_accepted_as_an_extra_routing_field() {
    parsed(
        &REQUEST,
        &with(&request(), json!({ "overlayDirect": true })),
    );
    for overlay_direct in [json!(false), json!("true"), json!(1)] {
        rejects(
            &REQUEST,
            &with(&request(), json!({ "overlayDirect": overlay_direct })),
        );
    }
}

#[test]
fn a_version_2_offer_can_carry_the_owner_overlay_direct_endpoint() {
    let offer = json!({
        "version": 2,
        "serverId": "host",
        "daemonPublicKeyB64": "key",
        "direct": { "kind": "lan-e2ee-v1", "address": "100.101.102.103", "port": 6791 },
        "relay": { "endpoint": "relay.example:443", "useTls": true },
    });
    let response = json!({ "type": "lyre.owner.preview-offer", "offer": offer });
    assert_eq!(pinned(response), Ok(offer));
}

#[test]
fn malformed_metadata_fails_with_a_bounded_diagnostic_without_echoing_hostile_payloads() {
    assert_eq!(
        pinned(json!({ "type": "hostile-private-value" })),
        Err("OWNER_IDENTITY_DENIED".to_owned())
    );
}

#[test]
fn explicit_unavailable_metadata_preserves_its_diagnostic() {
    assert_eq!(
        pinned(json!({
            "type": "lyre.owner.preview-unavailable",
            "code": "PREVIEW_ACCESS_UNAVAILABLE",
        })),
        Err("PREVIEW_ACCESS_UNAVAILABLE".to_owned())
    );
}
