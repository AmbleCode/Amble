//! Counterpart of `whole-desktop-refresh.test.ts`.

use amble_protocol::generated::whole_desktop as schemas;
use amble_protocol::logic::devices::screen::{
    stream_virtual_display_custom_limits, stream_virtual_display_custom_refresh_limits,
    supports_virtual_display_selection,
};
use serde_json::{json, Value};

use crate::direct_input::support::*;

fn capability() -> Value {
    json!({
        "state": "ready",
        "modes": [],
        "maxDisplays": 1,
        "customMode": stream_virtual_display_custom_limits(),
    })
}

fn mode() -> Value {
    json!({ "kind": "custom", "width": 1920, "height": 1080, "refreshHz": 144 })
}

/// The previous release's strict schema, declared inside the TypeScript test.
fn old_mode_accepts(value: &Value) -> bool {
    value.as_object().is_some_and(|fields| {
        fields.len() == 4
            && value["kind"] == "custom"
            && value["width"].is_number()
            && value["height"].is_number()
            && value["refreshHz"] == 60
    })
}

fn refresh_capability() -> Value {
    with(
        &capability(),
        json!({ "customRefreshRate": stream_virtual_display_custom_refresh_limits() }),
    )
}

#[test]
fn non_60_hz_custom_requests_need_separately_negotiated_refresh_support() {
    let supports = |capability: &Value, mode: &Value| {
        supports_virtual_display_selection(Some(capability), mode)
    };
    assert!(!supports(&capability(), &mode()));
    assert!(supports(&refresh_capability(), &mode()));
    let sixty = with(&mode(), json!({ "refreshHz": 60 }));
    assert!(supports(&capability(), &sixty));
    let rate = json!({ "customRefreshRate": { "minHz": 30, "maxHz": 120 } });
    assert!(!supports(&with(&capability(), rate), &mode()));
}

#[test]
fn rejects_invalid_custom_refresh() {
    // NaN and Infinity become null on the wire.
    for refresh_hz in [
        json!(0),
        json!(29),
        json!(241),
        json!(60.5),
        json!(f64::NAN),
        json!(f64::INFINITY),
    ] {
        rejects(
            &schemas::STREAM_VIRTUAL_DISPLAY_CUSTOM_MODE_SCHEMA,
            &with(&mode(), json!({ "refreshHz": refresh_hz })),
        );
    }
}

#[test]
fn old_strict_custom_size_status_remains_parseable_and_old_requests_remain_unchanged() {
    // `omit({ customRefreshRate })` strips the key, then applies the same rules.
    let stripped = without(&refresh_capability(), "customRefreshRate");
    let schema = &schemas::STREAM_VIRTUAL_DISPLAY_CAPABILITY_SCHEMA;
    assert_eq!(parsed(schema, &stripped), capability());
    assert!(!old_mode_accepts(&mode()));
    let sixty = with(&mode(), json!({ "refreshHz": 60 }));
    assert!(old_mode_accepts(&sixty));
    let custom = &schemas::STREAM_VIRTUAL_DISPLAY_CUSTOM_MODE_SCHEMA;
    assert_eq!(parsed(custom, &sixty), sixty);
}
