//! Counterpart of `whole-desktop.test.ts`.
//!
//! `omit`/`extend` model the previous release's availability schema, which strips the newer
//! keys: here they are removed before the current schema parses.

use amble_protocol::generated::literals::{
    LitDesktopViewDesktopControl as Grant, LitNativeRdpVnc as Protocol,
    LitUnityProjectFileCommand as SourceKind,
};
use amble_protocol::generated::{messages, remote_desktop, whole_desktop as schemas};
use amble_protocol::logic::devices::screen::STREAM_WHOLE_DESKTOP_FEATURE;
use serde_json::{json, Value};

use crate::direct_input::support::*;

fn has_path_separator(value: &Value) -> bool {
    value.to_string().contains(['/', '\\'])
}

fn available(protocol: &str) -> Value {
    json!({ "available": true, "protocol": protocol, "reason": null })
}

fn open_request(request_id: &str, grant: &str) -> Value {
    json!({ "type": "stream.desktop.open.request", "requestId": request_id, "grant": grant })
}

#[test]
fn motion_negotiation_and_measured_display_cadence_are_optional_and_bounded() {
    let open = &schemas::STREAM_DESKTOP_OPEN_REQUEST_SCHEMA;
    let old = open_request("old", "desktop-view");
    assert_eq!(parsed(open, &old).get("videoPreference"), None);
    let motion = with(&old, json!({ "videoPreference": "motion" }));
    assert_eq!(parsed(open, &motion)["videoPreference"], "motion");
    rejects(open, &with(&old, json!({ "videoPreference": "unbounded" })));
    let screen = json!({
        "id": "screen",
        "label": "Display",
        "width": 1920,
        "height": 1080,
        "refreshHz": 59.94,
    });
    let quality = json!({
        "maxBitrateKbps": 50_000,
        "dynamic": false,
        "videoPreferences": ["detail", "motion"],
    });
    let status = json!({
        "available": true,
        "protocol": "native",
        "reason": null,
        "screens": [screen],
        "quality": quality,
    });
    let schema = &schemas::STREAM_DESKTOP_AVAILABILITY_SCHEMA;
    assert_eq!(parsed(schema, &status)["screens"][0]["refreshHz"], 59.94);
    let previous = with(
        &status,
        json!({
            "quality": without(&quality, "videoPreferences"),
            "screens": [without(&screen, "refreshHz")],
        }),
    );
    let value = parsed(schema, &previous);
    assert_eq!(value["quality"].get("videoPreferences"), None);
    assert_eq!(value["screens"][0].get("refreshHz"), None);
    let stopped = with(&screen, json!({ "refreshHz": 0 }));
    rejects(schema, &with(&status, json!({ "screens": [stopped] })));
}

#[test]
fn audio_negotiation_is_optional_for_previous_release_viewers_and_strictly_boolean() {
    let open = &schemas::STREAM_DESKTOP_OPEN_REQUEST_SCHEMA;
    let legacy = open_request("old", "desktop-view");
    assert_eq!(parsed(open, &legacy).get("systemAudio"), None);
    let audio = with(&legacy, json!({ "systemAudio": true }));
    assert_eq!(parsed(open, &audio)["systemAudio"], true);
    rejects(open, &with(&legacy, json!({ "systemAudio": "true" })));
    let schema = &schemas::STREAM_DESKTOP_AVAILABILITY_SCHEMA;
    assert_eq!(
        parsed(schema, &available("native")).get("systemAudio"),
        None
    );
}

#[test]
fn virtual_display_messages_are_additive_bounded_and_separate_from_app_sources() {
    let availability = &schemas::STREAM_DESKTOP_AVAILABILITY_SCHEMA;
    let physical = json!({ "id": "physical", "label": "Display 1", "width": 1920, "height": 1080 });
    let old = parsed(
        availability,
        &with(&available("native"), json!({ "screens": [physical] })),
    );
    assert_eq!(old.get("virtualDisplay"), None);
    assert_eq!(old["screens"][0].get("kind"), None);
    let mut screens = old["screens"].as_array().expect("screens").clone();
    screens.push(json!({
        "id": "owned",
        "label": "Virtual display",
        "width": 1920,
        "height": 1080,
        "kind": "virtual",
    }));
    let mode = json!({ "width": 1920, "height": 1080, "refreshHz": 60 });
    let display = json!({
        "state": "ready",
        "modes": [mode],
        "maxDisplays": 1,
        "activeScreenId": "owned",
    });
    let current = parsed(
        availability,
        &with(
            &old,
            json!({ "screens": screens, "virtualDisplay": display }),
        ),
    );
    assert_eq!(current["virtualDisplay"]["activeScreenId"], "owned");
    let create = json!({
        "type": "stream.desktop.virtual.create.request",
        "requestId": "v1",
        "mode": mode,
    });
    accepts(&messages::SESSION_INBOUND_MESSAGE_SCHEMA, &create);
    let request = &schemas::STREAM_DESKTOP_VIRTUAL_CREATE_REQUEST_SCHEMA;
    for patch in [json!({ "width": 9000 }), json!({ "rawDisplayId": 123 })] {
        let bad = with(&mode, patch);
        rejects(request, &with(&create, json!({ "mode": bad })));
    }
    accepts(
        &schemas::STREAM_DESKTOP_VIRTUAL_REMOVE_REQUEST_SCHEMA,
        &json!({
            "type": "stream.desktop.virtual.remove.request",
            "requestId": "v2",
            "screenId": "owned",
        }),
    );
    let response = |result: Value| {
        json!({
            "type": "stream.desktop.virtual.create.response",
            "payload": { "requestId": "v1", "result": result },
        })
    };
    accepts(
        &messages::SESSION_OUTBOUND_MESSAGE_SCHEMA,
        &response(json!({ "status": "created", "screenId": "owned" })),
    );
    accepts(
        &schemas::STREAM_DESKTOP_VIRTUAL_CREATE_RESPONSE_SCHEMA,
        &response(json!({ "status": "denied", "code": "STREAM_ACCESS_DENIED" })),
    );
    rejects(
        &remote_desktop::STREAM_SOURCE_KIND_SCHEMA,
        &json!("virtual"),
    );
}

#[test]
fn automatic_mode_is_advertised_separately_from_legacy_fixed_modes() {
    let display = json!({
        "state": "ready",
        "modes": [],
        "automaticMode": true,
        "maxDisplays": 1,
    });
    let status = parsed(
        &schemas::STREAM_DESKTOP_AVAILABILITY_SCHEMA,
        &with(&available("native"), json!({ "virtualDisplay": display })),
    );
    assert_eq!(status["virtualDisplay"]["automaticMode"], true);
    assert_eq!(status["virtualDisplay"]["modes"], json!([]));
    let automatic = json!({
        "type": "stream.desktop.virtual.create.request",
        "requestId": "automatic-1",
        "mode": { "kind": "automatic" },
    });
    let request = &schemas::STREAM_DESKTOP_VIRTUAL_CREATE_REQUEST_SCHEMA;
    accepts(request, &automatic);
    accepts(&messages::SESSION_INBOUND_MESSAGE_SCHEMA, &automatic);
    let mode = &schemas::STREAM_VIRTUAL_DISPLAY_MODE_SCHEMA;
    rejects(mode, &automatic["mode"]);
    let command = json!({ "mode": { "kind": "automatic", "command": "x" } });
    rejects(request, &with(&automatic, command));
}

#[test]
fn native_screen_messages_are_bounded_and_do_not_extend_app_source_kinds() {
    let inbound = &messages::SESSION_INBOUND_MESSAGE_SCHEMA;
    let open = parsed(
        inbound,
        &json!({
            "type": "stream.desktop.open.request",
            "requestId": "r",
            "grant": "desktop-control",
            "screenId": "desktop-screen-1",
            "mode": "native",
        }),
    );
    assert_eq!(open["type"], "stream.desktop.open.request");
    let input = |x: u32| {
        json!({
            "type": "stream.desktop.native-input.request",
            "sessionId": "s",
            "event": { "kind": "pointer", "x": x, "y": 0, "space": "normalized" },
        })
    };
    rejects(inbound, &input(16385));
    accepts(inbound, &input(16384));
    accepts(
        &messages::SESSION_OUTBOUND_MESSAGE_SCHEMA,
        &json!({
            "type": "stream.desktop.signal",
            "payload": { "sessionId": "s", "signal": { "kind": "offer", "sdp": "sdp" } },
        }),
    );
    let screen =
        json!({ "id": "desktop-screen-1", "label": "Display 1", "width": 1920, "height": 1080 });
    let value = parsed(
        &schemas::STREAM_DESKTOP_AVAILABILITY_SCHEMA,
        &with(&available("native"), json!({ "screens": [screen] })),
    );
    assert_eq!(value["screens"].as_array().map(Vec::len), Some(1));
}

#[test]
fn bounds_optional_native_quality_and_keeps_old_availability_valid() {
    let open = &schemas::STREAM_DESKTOP_OPEN_REQUEST_SCHEMA;
    let request = open_request("quality", "desktop-view");
    let bounded = json!({ "maxBitrateKbps": 20_000, "maxFrameRate": 120 });
    accepts(open, &with(&request, bounded));
    rejects(open, &with(&request, json!({ "maxBitrateKbps": 50_001 })));
    rejects(open, &with(&request, json!({ "maxFrameRate": 121 })));
    let availability = &schemas::STREAM_DESKTOP_AVAILABILITY_SCHEMA;
    let plain = parsed(availability, &available("native"));
    assert_eq!(plain.get("quality"), None);
    let quality = json!({ "maxBitrateKbps": 50_000, "maxFrameRate": 120, "dynamic": false });
    let value = parsed(
        availability,
        &with(&available("native"), json!({ "quality": quality })),
    );
    assert_eq!(value["quality"]["dynamic"], false);
}

#[test]
#[ignore = "needs the server_info transforms of the messages domain (messages.ts hooks)"]
fn gates_on_server_info_features_and_stays_additive() {
    assert_eq!(STREAM_WHOLE_DESKTOP_FEATURE, "streamWholeDesktop");
    let schema = &messages::SERVER_INFO_STATUS_PAYLOAD_SCHEMA;
    // An old daemon payload without the flag still parses.
    let old = json!({ "status": "server_info", "serverId": "old" });
    let legacy = parsed(schema, &old);
    assert_eq!(legacy["features"].get(STREAM_WHOLE_DESKTOP_FEATURE), None);
    let capable = parsed(
        schema,
        &json!({
            "status": "server_info",
            "serverId": "new",
            "features": { "streamWholeDesktop": true },
        }),
    );
    assert_eq!(capable["features"]["streamWholeDesktop"], true);
}

#[test]
fn does_not_extend_the_per_app_source_kind_enum() {
    let options = [
        SourceKind::UnityProject,
        SourceKind::File,
        SourceKind::Command,
    ];
    for option in options {
        // Fails to compile if the enum gains a member.
        match option {
            SourceKind::UnityProject | SourceKind::File | SourceKind::Command => {}
        }
        let schema = &remote_desktop::STREAM_SOURCE_KIND_SCHEMA;
        accepts(schema, &json!(option.as_str()));
    }
    assert_eq!(
        options.map(SourceKind::as_str),
        ["unity-project", "file", "command"]
    );
}

#[test]
fn carries_native_desktop_plus_legacy_gateway_protocols() {
    let options = [Protocol::Native, Protocol::Rdp, Protocol::Vnc];
    assert_eq!(options.map(Protocol::as_str), ["native", "rdp", "vnc"]);
    let availability = &schemas::STREAM_DESKTOP_AVAILABILITY_SCHEMA;
    for option in options {
        match option {
            Protocol::Native | Protocol::Rdp | Protocol::Vnc => {}
        }
        let protocol = option.as_str();
        accepts(&schemas::STREAM_DESKTOP_PROTOCOL_SCHEMA, &json!(protocol));
        assert_eq!(
            parsed(availability, &available(protocol)),
            available(protocol)
        );
    }
    // Honest not-enabled / not-reachable states cover Linux and macOS detection.
    for reason in [
        "server-disabled",
        "target-unreachable",
        "credentials-missing",
    ] {
        let value = json!({ "available": false, "protocol": null, "reason": reason });
        assert_eq!(parsed(availability, &value), value);
    }
}

#[test]
fn keeps_the_desktop_grant_separate_from_the_per_app_grant() {
    let options = [Grant::DesktopView, Grant::DesktopControl];
    assert_eq!(
        options.map(Grant::as_str),
        ["desktop-view", "desktop-control"]
    );
    for option in options {
        match option {
            Grant::DesktopView | Grant::DesktopControl => {}
        }
        let schema = &schemas::STREAM_DESKTOP_GRANT_SCHEMA;
        accepts(schema, &json!(option.as_str()));
        assert_ne!(option.as_str(), "view");
        assert_ne!(option.as_str(), "control");
    }
}

#[test]
fn reports_an_absent_operator_managed_guacd_truthfully() {
    let schema = &schemas::STREAM_DESKTOP_AVAILABILITY_SCHEMA;
    let missing = json!({ "available": false, "protocol": null, "reason": "guacd-missing" });
    assert_eq!(parsed(schema, &missing), missing);
    rejects(schema, &with(&missing, json!({ "reason": "guacd-failed" })));
    assert_eq!(parsed(schema, &available("rdp")), available("rdp"));
}

#[test]
fn rides_the_session_envelope_both_directions() {
    let inbound = &messages::SESSION_INBOUND_MESSAGE_SCHEMA;
    for request in [
        json!({ "type": "stream.desktop.status.request", "requestId": "r1" }),
        open_request("r2", "desktop-control"),
        json!({ "type": "stream.desktop.stop.request", "requestId": "r3", "sessionId": "desktop-1" }),
    ] {
        assert_eq!(parsed(inbound, &request), request);
    }
    let response = |kind: &str, request_id: &str, key: &str, value: Value| json!({ "type": kind, "payload": { "requestId": request_id, key: value } });
    let opened = json!({
        "status": "opened",
        "session": {
            "sessionId": "desktop-1",
            "protocol": "rdp",
            "grant": "desktop-control",
            "transport": "opaque-join-token",
        },
    });
    let open = "stream.desktop.open.response";
    let stop = "stream.desktop.stop.response";
    for message in [
        response(
            "stream.desktop.status.response",
            "r1",
            "availability",
            json!({ "available": false, "protocol": null, "reason": "guacd-missing" }),
        ),
        response(open, "r2", "result", opened),
        response(
            open,
            "r2",
            "result",
            json!({ "status": "denied", "code": "STREAM_ACCESS_DENIED" }),
        ),
        response(stop, "r3", "result", json!({ "status": "stopped" })),
        response(
            stop,
            "r3",
            "result",
            json!({ "status": "denied", "code": "STREAM_REVOKED" }),
        ),
    ] {
        let outbound = &messages::SESSION_OUTBOUND_MESSAGE_SCHEMA;
        assert_eq!(parsed(outbound, &message), message);
    }
}

#[test]
fn keeps_desktop_payloads_opaque_path_free_and_grant_checked() {
    let open = &schemas::STREAM_DESKTOP_OPEN_REQUEST_SCHEMA;
    let request = open_request("r1", "desktop-view");
    let value = parsed(open, &request);
    assert_eq!(value.get("sourceId"), None);
    assert!(!has_path_separator(&value));
    // A per-app grant label is not a desktop grant.
    rejects(open, &with(&request, json!({ "grant": "control" })));
    // The availability response carries no path either.
    let availability = parsed(
        &schemas::STREAM_DESKTOP_STATUS_RESPONSE_SCHEMA,
        &json!({
            "type": "stream.desktop.status.response",
            "payload": { "requestId": "r1", "availability": available("rdp") },
        }),
    );
    assert!(!has_path_separator(&availability));
    // An opened session never echoes a source path.
    let opened = json!({
        "status": "opened",
        "session": { "sessionId": "desktop-1", "protocol": "rdp", "grant": "desktop-view" },
    });
    let session = parsed(
        &schemas::STREAM_DESKTOP_OPEN_RESPONSE_SCHEMA,
        &json!({
            "type": "stream.desktop.open.response",
            "payload": { "requestId": "r2", "result": opened },
        }),
    );
    assert!(!has_path_separator(&session));
    let stopped = parsed(
        &schemas::STREAM_DESKTOP_STOP_RESPONSE_SCHEMA,
        &json!({
            "type": "stream.desktop.stop.response",
            "payload": { "requestId": "r3", "result": { "status": "stopped" } },
        }),
    );
    assert_eq!(stopped["payload"]["result"]["status"], "stopped");
}
