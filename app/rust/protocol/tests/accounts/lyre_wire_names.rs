use amble_protocol::generated::connection_offer::CONNECTION_OFFER_SCHEMA;
use amble_protocol::generated::developer_access::DEVELOPER_INVITATION_SCHEMA;
use amble_protocol::generated::managed_ai_screening::MANAGED_AI_SCREENING_CONSENT_STATE_SCHEMA;
use amble_protocol::generated::owner_lan::{
    OWNER_CONNECTION_OFFER_SCHEMA, OWNER_LAN_INVITATION_SCHEMA,
};
use amble_protocol::generated::owner_nearby::OWNER_NEARBY_CHALLENGE_SCHEMA;
use amble_protocol::generated::owner_overlay_offer::OWNER_OVERLAY_OFFER_SCHEMA;
use amble_protocol::generated::owner_route::AUTHENTICATED_OWNER_LAN_OFFER_SCHEMA as OWNER_LAN_OFFER_SCHEMA;
use amble_protocol::generated::project_memory::BRIEF_SCHEMA;
use amble_protocol::generated::project_review::REVIEW_PRESETS_DOCUMENT_SCHEMA;
use amble_protocol::generated::remote_access::{OWNER_INVITATION_SCHEMA, OWNER_READY_SCHEMA};
use amble_protocol::generated::team_access::TEAM_LINK_PAYLOAD_SCHEMA;
use amble_protocol::logic::accounts::*;
use serde_json::{json, Value};

use crate::{accepts, rejects, with};

fn lan(kind: &str) -> Value {
    json!({
        "kind": kind,
        "serverId": "srv",
        "daemonPublicKeyB64": "A".repeat(43) + "=",
        "endpoint": { "address": "192.168.1.5", "port": 6767 },
    })
}

fn relay() -> Value {
    json!({
        "serverId": "srv",
        "daemonPublicKeyB64": "k",
        "relayEndpoint": "relay.example.net:443",
        "relayUseTls": true,
    })
}

#[test]
#[ignore = "needs the owner_route hooks, ported by another domain"]
fn owner_lan_pin() {
    for kind in ["lyre-owner-lan-v1", "amble-owner-lan-v1"] {
        assert_eq!(accepts(&OWNER_LAN_OFFER_SCHEMA, lan(kind))["kind"], kind);
        assert_eq!(
            accepts(&OWNER_CONNECTION_OFFER_SCHEMA, lan(kind)),
            lan(kind)
        );
    }
}

#[test]
#[ignore = "needs the owner_route and owner_overlay_offer hooks, ported by another domain"]
fn round_trips_a_saved_v0_1_11_lan_pin_and_overlay_offer_unchanged() {
    let saved = lan("lyre-owner-lan-v1");
    assert_eq!(accepts(&OWNER_LAN_OFFER_SCHEMA, saved.clone()), saved);
    let overlay = with(
        &lan("lyre-owner-overlay-v1"),
        json!({ "endpoint": { "address": "100.64.0.9", "port": 1 } }),
    );
    assert_eq!(
        accepts(&OWNER_OVERLAY_OFFER_SCHEMA, overlay.clone()),
        overlay
    );
    accepts(
        &OWNER_READY_SCHEMA,
        json!({ "type": "lyre.owner.ready", "overlayOffer": overlay }),
    );
}

#[test]
fn emits_the_v0_1_11_spelling_by_default() {
    assert_eq!(OWNER_LAN_EMIT, "lyre-owner-lan-v1");
}

#[test]
#[ignore = "needs the remote_access hooks, ported by another domain"]
fn owner_invitation_and_offer_enrollment() {
    for kind in ["lyre-owner-v1", "amble-owner-v1"] {
        let permissions = json!(["workspace.read"]);
        let invitation = accepts(
            &OWNER_INVITATION_SCHEMA,
            json!({ "kind": kind, "code": "123456", "offer": relay(), "permissions": permissions }),
        );
        assert_eq!(invitation["kind"], kind);
        let offer = accepts(
            &CONNECTION_OFFER_SCHEMA,
            json!({
                "v": 2,
                "serverId": "srv",
                "daemonPublicKeyB64": "k",
                "relay": { "endpoint": "relay.example.net:443" },
                "enrollment": { "kind": kind, "code": "123456", "permissions": permissions },
            }),
        );
        assert_eq!(offer["enrollment"]["kind"], kind);
    }
}

#[test]
#[ignore = "needs the owner_route hooks, ported by another domain"]
fn lan_enrollment() {
    for kind in [
        "lyre-owner-lan-enrollment-v1",
        "amble-owner-lan-enrollment-v1",
    ] {
        let parsed = accepts(
            &OWNER_LAN_INVITATION_SCHEMA,
            json!({
                "kind": kind,
                "code": "123456",
                "offer": lan("lyre-owner-lan-v1"),
                "permissions": ["workspace.read"],
            }),
        );
        assert_eq!(parsed["kind"], kind);
    }
}

#[test]
fn developer() {
    for kind in ["lyre-developer-v1", "amble-developer-v1"] {
        let parsed = accepts(
            &DEVELOPER_INVITATION_SCHEMA,
            json!({ "kind": kind, "code": "c", "offer": relay(), "projectIds": ["p"] }),
        );
        assert_eq!(parsed["kind"], kind);
    }
}

#[test]
fn team_link() {
    for kind in ["lyre-team-viewer-v1", "amble-team-viewer-v1"] {
        let parsed = accepts(
            &TEAM_LINK_PAYLOAD_SCHEMA,
            json!({ "v": 1, "kind": kind, "code": "c", "teamId": "t", "expiresAt": 1 }),
        );
        assert_eq!(parsed["kind"], kind);
    }
}

#[test]
#[ignore = "needs the project_memory and project_review hooks, ported by another domain"]
fn record_owners_accept_both_spellings() {
    for owner in ["lyre-project-brief", "amble-project-brief"] {
        let brief = with(&empty_project_brief(), json!({ "owner": owner }));
        assert_eq!(accepts(&BRIEF_SCHEMA, brief)["owner"], owner);
    }
    for owner in ["lyre-review-presets", "amble-review-presets"] {
        let document = json!({ "owner": owner, "version": 1, "presets": [] });
        assert_eq!(
            accepts(&REVIEW_PRESETS_DOCUMENT_SCHEMA, document)["owner"],
            owner
        );
    }
    assert_eq!(empty_project_brief()["owner"], "lyre-project-brief");
}

#[test]
fn consent_versions_accept_both_spellings_and_emit_the_v0_1_11_one() {
    for version in [
        "lyre-ai-screening-20261016-1",
        "amble-ai-screening-20261016-1",
    ] {
        let parsed = accepts(
            &MANAGED_AI_SCREENING_CONSENT_STATE_SCHEMA,
            json!({ "policyVersion": version, "accepted": true }),
        );
        assert_eq!(parsed["policyVersion"], version);
    }
    assert_eq!(IMAGE_REVIEW_NOTICE_VERSION, "lyre-image-transfer-1");
}

#[test]
fn rejects_an_unknown_kind_owner_and_consent_version() {
    rejects(&OWNER_LAN_OFFER_SCHEMA, lan("lyre-owner-lan-v2"));
    rejects(&OWNER_LAN_OFFER_SCHEMA, lan("other-owner-lan-v1"));
    rejects(
        &BRIEF_SCHEMA,
        with(&empty_project_brief(), json!({ "owner": "lyre-other" })),
    );
    rejects(
        &MANAGED_AI_SCREENING_CONSENT_STATE_SCHEMA,
        json!({ "policyVersion": "lyre-ai", "accepted": true }),
    );
    assert!(!is_wire_name(&["a"], "b"));
}

#[test]
#[ignore = "needs the owner_route hooks, ported by another domain"]
fn binds_the_challenge_kind_into_the_nearby_context() {
    let offer = accepts(&OWNER_LAN_OFFER_SCHEMA, lan("lyre-owner-lan-v1"));
    let context = owner_nearby_context(&offer, &["b", "a"], None).expect("context");
    assert!(context.contains("\"lyre-owner-nearby-v1\""));
    let context =
        owner_nearby_context(&offer, &["a"], Some("amble-owner-nearby-v1")).expect("context");
    assert!(context.contains("\"amble-owner-nearby-v1\""));
    accepts(
        &OWNER_NEARBY_CHALLENGE_SCHEMA,
        json!({
            "kind": "lyre-owner-nearby-v1",
            "session": "0".repeat(32),
            "salt": "0".repeat(64),
            "B": "0".repeat(768),
            "offer": offer,
            "permissions": ["workspace.read"],
        }),
    );
}

#[test]
fn studio_local_proof_payload_defaults_to_the_v0_1_11_label() {
    let input = |label| StudioLocalProof {
        path: "/p",
        server_id: "s",
        daemon_public_key_b64: "k",
        target: "t",
        issued_at: "1",
        nonce: "n",
        label,
    };
    assert!(studio_local_proof_payload(&input(None)).contains("lyre-studio-local-v1"));
    assert!(
        studio_local_proof_payload(&input(Some("amble-studio-local-v1")))
            .contains("amble-studio-local-v1")
    );
}

#[test]
fn normalizes_legacy_ids_and_maps_back_for_old_peers() {
    assert_eq!(normalize_lyre_wire_provider_id("lyre-ai"), "amble-ai");
    assert_eq!(
        normalize_lyre_wire_provider_id("lyre-routing:auto"),
        "amble-routing:auto"
    );
    assert_eq!(normalize_lyre_wire_provider_id("claude"), "claude");
    assert_eq!(legacy_lyre_wire_provider_id("amble-ai"), "lyre-ai");
    assert_eq!(
        parse_amble_routing_strategy(Some("lyre-routing/random")),
        "random"
    );
    assert_eq!(
        parse_amble_routing_strategy(Some("amble-routing:fill-first")),
        "fill-first"
    );
}

#[test]
fn rewrites_provider_id_fields_to_lyre_ai_lyre_routing() {
    let message = json!({
        "type": "providers_snapshot",
        "payload": {
            "entries": [
                { "provider": "amble-ai", "status": "ready" },
                { "provider": "amble-routing", "status": "ready" },
                { "provider": "claude", "status": "ready" },
            ],
            "agent": { "provider": "amble-routing:auto", "id": "amble-ai" },
            "supportedRuntimes": ["amble-ai", "remote-model"],
        },
    });
    let out = legacy_lyre_wire_provider_ids(&message).expect("changed");
    let providers: Vec<&Value> = out["payload"]["entries"]
        .as_array()
        .into_iter()
        .flatten()
        .map(|entry| &entry["provider"])
        .collect();
    assert_eq!(providers, ["lyre-ai", "lyre-routing", "claude"]);
    assert_eq!(
        out["payload"]["agent"],
        json!({ "provider": "lyre-routing:auto", "id": "amble-ai" })
    );
    assert_eq!(
        out["payload"]["supportedRuntimes"],
        json!(["lyre-ai", "remote-model"])
    );
    // The original message is not mutated.
    assert_eq!(message["payload"]["entries"][0]["provider"], "amble-ai");
}

#[test]
fn leaves_free_text_timelines_and_unrelated_messages_untouched_same_object() {
    let message = json!({
        "type": "agent_stream",
        "payload": { "event": { "provider": "amble-ai" }, "text": "amble-ai", "provider": "claude" },
    });
    // `None` is "return the same object".
    assert_eq!(legacy_lyre_wire_provider_ids(&message), None);
}

#[test]
fn still_accepts_the_new_spelling_when_mapped_back() {
    assert_eq!(
        normalize_lyre_wire_provider_id(&legacy_lyre_wire_provider_id("amble-routing:random")),
        "amble-routing:random"
    );
    assert_eq!(normalize_lyre_wire_provider_id("amble-ai"), "amble-ai");
}
