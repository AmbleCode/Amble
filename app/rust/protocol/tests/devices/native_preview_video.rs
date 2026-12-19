//! Counterpart of `native-preview-video.test.ts`.

use amble_protocol::generated::native_preview_video as schemas;
use serde_json::{json, Value};

use crate::direct_input::support::*;

fn binding() -> Value {
    json!({
        "projectId": "project",
        "workspaceId": "workspace",
        "targetId": "native",
        "deviceId": "device",
        "sessionId": "session",
        "grantId": "grant",
        "generation": 1,
        "grant": "view",
    })
}

fn open() -> Value {
    json!({
        "type": "lyre.native.video.open",
        "version": 1,
        "requestId": "open",
        "binding": binding(),
    })
}

#[test]
fn native_media_requires_exact_binding_and_forbids_remote_source_selectors() {
    let schema = &schemas::NATIVE_VIDEO_REQUEST_SCHEMA;
    accepts(schema, &open());
    let stale = with(&binding(), json!({ "generation": 0 }));
    rejects(schema, &with(&open(), json!({ "binding": stale })));
    rejects(schema, &with(&open(), json!({ "serial": "emulator-5554" })));
    rejects(
        &schemas::NATIVE_VIDEO_ENGINE_BIND_SCHEMA,
        &json!({
            "type": "preview.native.engine.bind.request",
            "requestId": "bind",
            "sourceId": "s".repeat(32),
            "sessionId": "r".repeat(32),
            "width": 30,
            "height": 60,
            "desktopWindowId": 1,
        }),
    );
}

#[test]
fn opened_and_denied_native_responses_remain_strictly_bounded() {
    let schema = &schemas::NATIVE_VIDEO_RESPONSE_SCHEMA;
    let opened = json!({
        "type": "lyre.native.video.opened",
        "requestId": "open",
        "status": "opened",
        "version": 1,
        "binding": binding(),
        "sessionId": "r".repeat(32),
    });
    accepts(schema, &opened);
    accepts(
        schema,
        &json!({
            "type": "lyre.native.video.opened",
            "requestId": "open",
            "status": "denied",
            "code": "PREVIEW_ACCESS_UNAVAILABLE",
        }),
    );
    rejects(schema, &with(&opened, json!({ "sessionId": "short" })));
}

#[test]
fn relay_mode_is_explicit_and_viewers_cannot_supply_turn_or_accounting_identity() {
    let schema = &schemas::NATIVE_VIDEO_REQUEST_SCHEMA;
    let request = with(&open(), json!({ "transport": "relay" }));
    accepts(schema, &request);
    for extra in [
        json!({ "transport": "auto" }),
        json!({ "iceServers": [] }),
        json!({ "accountId": "owner" }),
        json!({ "accountingPrincipalId": "owner" }),
    ] {
        rejects(schema, &with(&request, extra));
    }
}

#[test]
fn local_android_encoded_units_have_bounded_exact_source_and_no_target_selector() {
    let unit = json!({
        "type": "preview.native.engine.unit.request",
        "requestId": "unit",
        "sourceId": "s".repeat(32),
        "sessionId": "r".repeat(32),
        "sequence": 1,
        "codec": "avc1.42e01e",
        "format": "annex-b",
        "width": 720,
        "height": 1280,
        "bytesBase64": "AAAAAQVA",
        "keyframe": true,
        "timestampUs": 1000,
        "timestampOrigin": "host-arrival",
        "discontinuity": false,
        "configurationGeneration": 1,
    });
    let schema = &schemas::NATIVE_VIDEO_ENGINE_UNIT_SCHEMA;
    accepts(schema, &unit);
    accepts(
        schema,
        &with(&unit, json!({ "width": 1080, "height": 2400 })),
    );
    for change in [
        json!({ "serial": "emulator-5554" }),
        json!({ "sessionId": "short" }),
        json!({ "width": 7681 }),
        json!({ "height": 4321 }),
        json!({ "width": 2560, "height": 2560 }),
        json!({ "bytesBase64": "!" }),
        json!({ "timestampOrigin": "guest" }),
    ] {
        rejects(schema, &with(&unit, change));
    }
}

#[test]
fn local_native_source_dimensions_admit_the_recorded_iphone_viewport_before_canvas_scaling() {
    let bind = |viewport: &Value| {
        let base = json!({
            "type": "preview.native.engine.bind.request",
            "requestId": "bind",
            "sourceId": "s".repeat(32),
            "sessionId": "r".repeat(32),
        });
        with(&base, viewport.clone())
    };
    let frame = |viewport: &Value| {
        let base = json!({
            "type": "preview.native.engine.frame.request",
            "requestId": "bind",
            "sourceId": "s".repeat(32),
            "sequence": 0,
            "pngBase64": "AAAA",
        });
        with(&base, viewport.clone())
    };
    let bind_schema = &schemas::NATIVE_VIDEO_ENGINE_BIND_SCHEMA;
    let frame_schema = &schemas::NATIVE_VIDEO_ENGINE_FRAME_SCHEMA;
    for viewport in [
        json!({ "width": 1206, "height": 2622 }),
        json!({ "width": 2622, "height": 1206 }),
    ] {
        accepts(bind_schema, &bind(&viewport));
        accepts(frame_schema, &frame(&viewport));
    }
    for viewport in [
        json!({ "width": 2560, "height": 2560 }),
        json!({ "width": 7681, "height": 1 }),
        json!({ "width": 1, "height": 4321 }),
    ] {
        rejects(bind_schema, &bind(&viewport));
        rejects(frame_schema, &frame(&viewport));
    }
}
