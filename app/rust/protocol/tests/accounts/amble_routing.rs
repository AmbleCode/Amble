use amble_protocol::generated::amble_routing::*;
use amble_protocol::generated::messages::{
    SESSION_INBOUND_MESSAGE_SCHEMA, SESSION_OUTBOUND_MESSAGE_SCHEMA,
};
use amble_protocol::logic::accounts::{
    amble_routing_model_id, parse_amble_routing_strategy, parse_routing_backup_ids,
    LYRE_ROUTING_MAX_ENTRIES,
};
use serde_json::{json, Value};

use crate::{accepts, rejects, with};

#[test]
fn routing_models_carry_a_mode_and_an_older_plain_id_stays_priority() {
    assert_eq!(
        amble_routing_model_id("round-robin"),
        "amble-routing:round-robin"
    );
    let parse = parse_amble_routing_strategy;
    assert_eq!(parse(Some("amble-routing:round-robin")), "round-robin");
    assert_eq!(parse(Some("amble-routing/least-used")), "least-used");
    assert_eq!(parse(Some("amble-routing")), "priority");
    assert_eq!(parse(None), "priority");
    assert_eq!(parse(Some("unknown")), "priority");
}

#[test]
fn a_request_from_a_newer_client_keeps_working_unknown_optional_fields_are_ignored() {
    let parsed = accepts(
        &AMBLE_ROUTING_LIST_SAVE_REQUEST_SCHEMA,
        json!({
            "type": "lyre.routing.list.save.request",
            "requestId": "r",
            "futureRequestField": 1,
            "list": {
                "entries": [{ "id": "a", "providerId": "p", "futureEntryField": true }],
                "futureListField": [],
            },
        }),
    );
    assert!(!parsed.to_string().contains("future"));
}

#[test]
fn a_response_from_an_older_host_that_lacks_the_later_optional_fields_still_parses() {
    let list = accepts(
        &AMBLE_ROUTING_LIST_GET_RESPONSE_SCHEMA,
        json!({
            "type": "lyre.routing.list.get.response",
            "payload": {
                "requestId": "r",
                "list": { "entries": [{ "id": "a", "providerId": "p" }], "revision": "abc" },
                "error": null,
            },
        }),
    );
    let entries = &list["payload"]["list"]["entries"];
    assert_eq!(entries.as_array().map(Vec::len), Some(1));
    assert_eq!(usage(json!({}))["entries"], json!([]));
}

#[test]
fn the_session_unions_carry_all_three_routing_operations_in_both_directions() {
    for kind in [
        "lyre.routing.list.get.request",
        "lyre.routing.usage.get.request",
    ] {
        let parsed = accepts(
            &SESSION_INBOUND_MESSAGE_SCHEMA,
            json!({ "type": kind, "requestId": "r" }),
        );
        assert_eq!(parsed["type"], kind);
    }
    let save = accepts(
        &SESSION_INBOUND_MESSAGE_SCHEMA,
        json!({ "type": "lyre.routing.list.save.request", "requestId": "r", "list": { "entries": [] } }),
    );
    assert_eq!(save["type"], "lyre.routing.list.save.request");
    for kind in [
        "lyre.routing.list.get.response",
        "lyre.routing.list.save.response",
    ] {
        let parsed = accepts(
            &SESSION_OUTBOUND_MESSAGE_SCHEMA,
            json!({ "type": kind, "payload": { "requestId": "r", "list": null, "error": null } }),
        );
        assert_eq!(parsed["type"], kind);
    }
}

#[test]
fn lists_are_bounded_and_entries_need_an_id_and_a_connection() {
    let too_many: Vec<Value> = (0..51)
        .map(|index| json!({ "id": format!("e{index}"), "providerId": "p" }))
        .collect();
    for entries in [
        json!(too_many),
        json!([{ "id": "", "providerId": "p" }]),
        json!([{ "id": "a" }]),
    ] {
        rejects(
            &AMBLE_ROUTING_LIST_SAVE_REQUEST_SCHEMA,
            json!({
                "type": "lyre.routing.list.save.request",
                "requestId": "r",
                "list": { "entries": entries },
            }),
        );
    }
}

/// The payload of a usage response carrying `extra`.
fn usage(extra: Value) -> Value {
    let payload = with(
        &json!({ "requestId": "r", "entries": [], "error": null }),
        extra,
    );
    let parsed = accepts(
        &AMBLE_ROUTING_USAGE_GET_RESPONSE_SCHEMA,
        json!({ "type": "lyre.routing.usage.get.response", "payload": payload }),
    );
    parsed["payload"].clone()
}

#[test]
fn active_entry_id_on_the_usage_response_is_optional_in_both_directions() {
    assert!(usage(json!({})).get("activeEntryId").is_none());
    assert_eq!(
        usage(json!({ "activeEntryId": "e1" }))["activeEntryId"],
        "e1"
    );
}

#[test]
fn the_usage_response_carries_per_connection_readings_additively() {
    assert!(usage(json!({})).get("connections").is_none());
    let connections = json!([
        {
            "providerId": "codex",
            "usedPct": 87,
            "backAt": null,
            "runsOutAt": "2026-12-05T20:30:00.000Z",
            "observedAt": "2026-12-05T20:00:00.000Z",
        },
        {
            "providerId": "codex",
            "modelId": "gpt-5",
            "usedPct": 40,
            "backAt": "2026-12-05T21:40:00.000Z",
        },
    ]);
    assert_eq!(
        usage(json!({ "connections": connections }))["connections"],
        connections
    );
}

#[test]
fn the_list_diagnostic_is_optional_and_has_the_shape_the_ui_reads() {
    let parse = |list: Value| {
        accepts(
            &AMBLE_ROUTING_LIST_GET_RESPONSE_SCHEMA,
            json!({
                "type": "lyre.routing.list.get.response",
                "payload": { "requestId": "r", "list": list, "error": null },
            }),
        )["payload"]["list"]
            .clone()
    };
    let base = json!({ "entries": [], "revision": "abc" });
    assert!(parse(base.clone()).get("diagnostic").is_none());
    let diagnostic =
        json!({ "code": "LYRE_ROUTING_LIST_QUARANTINED", "message": "A copy was kept." });
    assert_eq!(
        parse(with(&base, json!({ "diagnostic": diagnostic })))["diagnostic"],
        diagnostic
    );
}

#[test]
fn a_bot_backup_list_is_an_ordered_deduplicated_array_of_entry_ids() {
    let empty: Vec<String> = Vec::new();
    assert_eq!(parse_routing_backup_ids(None), empty);
    assert_eq!(parse_routing_backup_ids(Some("")), empty);
    assert_eq!(parse_routing_backup_ids(Some("not json")), empty);
    assert_eq!(parse_routing_backup_ids(Some(r#"{"id":"e1"}"#)), empty);
    let saved = json!(["e2", " e1 ", "e2", 3, "", "x".repeat(201)]).to_string();
    assert_eq!(parse_routing_backup_ids(Some(&saved)), ["e2", "e1"]);
    let many: Vec<String> = (0..LYRE_ROUTING_MAX_ENTRIES + 5)
        .map(|index| format!("e{index}"))
        .collect();
    assert_eq!(
        parse_routing_backup_ids(Some(&json!(many).to_string())).len(),
        LYRE_ROUTING_MAX_ENTRIES
    );
}
