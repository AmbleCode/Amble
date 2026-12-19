//! Counterpart of `whole-desktop.custom-resolution.test.ts`.

use amble_protocol::generated::whole_desktop as schemas;
use amble_protocol::logic::devices::screen::{
    stream_virtual_display_custom_limits, supports_virtual_display_selection,
};
use serde_json::{json, Value};

use crate::direct_input::support::*;

fn preset() -> Value {
    json!({ "width": 1920, "height": 1080, "refreshHz": 60 })
}

fn capability() -> Value {
    json!({
        "state": "ready",
        "modes": [preset()],
        "maxDisplays": 1,
        "customMode": stream_virtual_display_custom_limits(),
    })
}

fn custom(width: Value, height: Value) -> Value {
    json!({ "kind": "custom", "width": width, "height": height, "refreshHz": 60 })
}

fn supports(capability: &Value, selection: &Value) -> bool {
    supports_virtual_display_selection(Some(capability), selection)
}

#[test]
fn custom_sizes_pass_bounded_protocol_and_advertised_host_admission() {
    for (width, height) in [
        (320, 568),
        (390, 844),
        (393, 852),
        (768, 1024),
        (1080, 2400),
        (1440, 3200),
        (3840, 2160),
    ] {
        let mode = custom(json!(width), json!(height));
        let schema = &schemas::STREAM_VIRTUAL_DISPLAY_SELECTION_SCHEMA;
        assert_eq!(parsed(schema, &mode), mode);
        assert!(supports(&capability(), &mode), "{width}x{height}");
    }
}

#[test]
fn rejects_invalid_custom_sizes() {
    for (width, height) in [
        (json!(319), json!(844)),
        (json!(390), json!(199)),
        (json!(7681), json!(500)),
        (json!(7680), json!(7680)),
        (json!(390.5), json!(844)),
        // NaN becomes null on the wire.
        (json!(f64::NAN), json!(844)),
    ] {
        let mode = custom(width, height);
        rejects(&schemas::STREAM_VIRTUAL_DISPLAY_SELECTION_SCHEMA, &mode);
        assert!(!supports(&capability(), &mode), "{mode}");
    }
}

#[test]
fn custom_sizes_require_explicit_host_support_and_obey_narrower_adapter_bounds() {
    let mode = custom(json!(390), json!(844));
    assert!(!supports(&json!({ "modes": [preset()] }), &mode));
    let limits = stream_virtual_display_custom_limits();
    let narrow = with(&limits, json!({ "minWidth": 640 }));
    assert!(!supports(
        &with(&capability(), json!({ "customMode": narrow })),
        &mode
    ));
    let inverted = with(&limits, json!({ "minHeight": 3000, "maxHeight": 2000 }));
    rejects(
        &schemas::STREAM_VIRTUAL_DISPLAY_CAPABILITY_SCHEMA,
        &with(&capability(), json!({ "customMode": inverted })),
    );
}

#[test]
fn named_mode_and_automatic_shapes_keep_their_existing_bounds_and_gates() {
    let schema = &schemas::STREAM_VIRTUAL_DISPLAY_SELECTION_SCHEMA;
    let unnamed = json!({ "width": 390, "height": 844, "refreshHz": 60 });
    rejects(schema, &unnamed);
    assert_eq!(parsed(schema, &preset()), preset());
    assert!(supports(&json!({ "modes": [preset()] }), &preset()));
    let automatic = json!({ "kind": "automatic" });
    assert!(!supports(&json!({ "modes": [] }), &automatic));
    let advertised = json!({ "modes": [], "automaticMode": true });
    assert!(supports(&advertised, &automatic));
}

#[test]
fn old_status_payloads_omit_custom_capability_and_still_parse() {
    let display = json!({ "state": "ready", "modes": [preset()], "maxDisplays": 1 });
    let value = parsed(
        &schemas::STREAM_DESKTOP_STATUS_RESPONSE_SCHEMA,
        &json!({
            "type": "stream.desktop.status.response",
            "payload": {
                "requestId": "old",
                "availability": {
                    "available": true,
                    "protocol": "native",
                    "reason": null,
                    "virtualDisplay": display,
                },
            },
        }),
    );
    let parsed = &value["payload"]["availability"]["virtualDisplay"];
    assert!(parsed.is_object());
    assert_eq!(parsed.get("customMode"), None);
}
