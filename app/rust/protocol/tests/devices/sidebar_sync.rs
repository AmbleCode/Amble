//! Counterpart of `sidebar_sync` tests.

use std::cmp::Ordering;

use amble_protocol::generated::messages::{
    SERVER_INFO_STATUS_PAYLOAD_SCHEMA as SERVER_INFO, SESSION_INBOUND_MESSAGE_SCHEMA as INBOUND,
    WS_OUTBOUND_MESSAGE_SCHEMA as WS_OUTBOUND,
};
use amble_protocol::generated::sidebar_sync::{
    SIDEBAR_SYNC_ENTRIES_SCHEMA as ENTRIES, SIDEBAR_SYNC_ENTRY_SCHEMA as ENTRY,
    SIDEBAR_SYNC_EXCHANGE_REQUEST_SCHEMA as REQUEST,
};
use amble_protocol::logic::devices::connect::remote::compare_sidebar_sync_entries as compare;
use serde_json::{json, Map, Value};

use crate::client_preview::{parsed, rejects, with};

fn entry(value: Value) -> Value {
    json!({ "value": value, "clock": 1, "sourceId": "phone" })
}

#[test]
fn retains_stamped_tombstones_and_supported_presentation_values() {
    for value in [
        json!(null),
        json!(false),
        json!("project"),
        json!(["host/project"]),
        json!([{ "id": "one", "name": "Work", "keys": ["project"] }]),
    ] {
        let entries = json!({ "field": entry(value) });
        assert_eq!(parsed(&ENTRIES, &entries), entries);
    }
    let request = json!({
        "type": "sidebar.sync.exchange.request",
        "requestId": "one",
        "changes": { "field": entry(json!(true)) },
    });
    assert_eq!(parsed(&INBOUND, &request), parsed(&REQUEST, &request));
}

#[test]
fn rejects_unknown_entry_fields_arbitrary_objects_unsafe_clocks_and_prototype_keys() {
    let base = entry(json!(true));
    for value in [
        json!({ "value": { "secret": "no" }, "clock": 1, "sourceId": "phone" }),
        with(&base, json!({ "clock": -1 })),
        with(&base, json!({ "clock": 1.2 })),
        with(&base, json!({ "clock": 9_007_199_254_740_992_u64 })),
        with(&base, json!({ "sourceId": "" })),
        with(&base, json!({ "extra": "not retained" })),
    ] {
        rejects(&ENTRY, &value);
    }
    let reserved: Value =
        serde_json::from_str(r#"{"__proto__":{"value":true,"clock":0,"sourceId":"x"}}"#).unwrap();
    rejects(&ENTRIES, &reserved);
}

fn keyed(count: usize, value: &Value) -> Value {
    Value::Object(
        (0..count)
            .map(|index| (index.to_string(), value.clone()))
            .collect::<Map<_, _>>(),
    )
}

#[test]
fn bounds_count_keys_arrays_and_canonical_utf8_byte_size() {
    rejects(&ENTRIES, &keyed(2049, &entry(json!(true))));
    rejects(&ENTRIES, &json!({ "x".repeat(2049): entry(json!(true)) }));
    rejects(&ENTRIES, &json!({ "field": entry(json!(vec!["x"; 1025])) }));
    rejects(&ENTRIES, &keyed(25, &entry(json!("\u{754c}".repeat(4096)))));
}

#[test]
fn uses_clock_then_code_unit_source_order_and_keeps_equal_stamps_equal() {
    let stamp = |value: Value, clock: u32, source: &str| {
        json!({ "value": value, "clock": clock, "sourceId": source })
    };
    assert_eq!(
        compare(&stamp(json!(null), 2, "a"), &stamp(json!(true), 1, "z")),
        Ordering::Greater
    );
    assert_eq!(
        compare(&stamp(json!(null), 1, "Z"), &stamp(json!(true), 1, "a")),
        Ordering::Less
    );
    assert_eq!(
        compare(&stamp(json!(null), 1, "a"), &stamp(json!(true), 1, "a")),
        Ordering::Equal
    );
}

#[test]
fn keeps_optional_host_compatibility_and_canonical_outbound_validation() {
    let message = |stored: Value| {
        json!({
            "type": "session",
            "message": {
                "type": "sidebar.sync.exchange.response",
                "payload": { "requestId": "r", "entries": { "field": stored } },
            },
        })
    };
    parsed(&WS_OUTBOUND, &message(entry(json!(true))));
    let extra = with(&entry(json!(true)), json!({ "extra": "no" }));
    rejects(&WS_OUTBOUND, &message(extra));
}

#[test]
#[ignore = "needs the server_info transforms of the messages domain (messages.ts hooks)"]
fn keeps_optional_host_compatibility_for_server_info() {
    // `parseServerInfoStatusPayload` is the schema's `safeParse` with null for a refusal.
    let info = parsed(
        &SERVER_INFO,
        &json!({ "status": "server_info", "serverId": "host", "hostname": null, "version": null }),
    );
    assert!(info["features"].get("sidebarSync").is_none());
}
