//! `src/workspace-share.test.ts`.

use amble_protocol::generated::messages::{
    SERVER_INFO_STATUS_PAYLOAD_SCHEMA as SERVER_INFO, SESSION_INBOUND_MESSAGE_SCHEMA as INBOUND,
    WS_INBOUND_MESSAGE_SCHEMA,
};
use amble_protocol::generated::workspace_share::{
    WORKSPACE_SHARE_GUEST_FRAME_SCHEMA as GUEST, WORKSPACE_SHARE_HOST_FRAME_SCHEMA as HOST,
    WORKSPACE_SHARE_INSPECT_RESPONSE_MESSAGE_SCHEMA as INSPECT,
};
use amble_protocol::logic::code::workspace_share_link::{
    encode_workspace_share_link as encode, parse_workspace_share_link as parse,
};
use serde_json::{json, Value};

use crate::support::*;

fn key() -> String {
    "+/".repeat(21) + "a="
}

fn relay() -> Value {
    json!({
        "serverId": "host", "daemonPublicKeyB64": key(), "relayEndpoint": "relay.example:443",
        "relayUseTls": true,
    })
}

fn link() -> Value {
    json!({ "shareId": "share", "secret": "s".repeat(43), "expiresAt": 1234, "relay": relay() })
}

fn text() -> String {
    encode(&link()).unwrap()
}

/// TS: round-trips, with the computer's key intact
#[test]
fn links_round_trip() {
    let text = text();
    assert!(text.starts_with("amble://shared-chat#"));
    let value = parse(&format!(" {text}\n")).unwrap();
    assert_eq!(value["shareId"], "share");
    assert_eq!(value["secret"], link()["secret"]);
    assert_eq!(value["expiresAt"], 1234);
    assert_eq!(value["relay"], relay());
    assert!(value.get("lan").is_none());
}

/// TS: round-trips a local network address
#[test]
#[ignore = "needs owner_route.refine.a211bb3140, ported with the devices domain"]
fn links_round_trip_a_lan_address() {
    let lan = json!({
        "kind": "amble-owner-lan-v1", "serverId": "host", "daemonPublicKeyB64": key(),
        "endpoint": { "address": "192.168.1.2", "port": 4000 },
    });
    let value = parse(&encode(&with(&link(), json!({ "lan": lan }))).unwrap()).unwrap();
    assert_eq!(value["lan"]["endpoint"], lan["endpoint"]);
}

/// TS: names no workspace, chat or permission
#[test]
fn links_name_no_workspace_or_permission() {
    let text = text();
    let mut keys: Vec<_> = text
        .split_once('#')
        .unwrap()
        .1
        .split('&')
        .map(|pair| pair.split_once('=').unwrap().0)
        .collect();
    keys.sort_unstable();
    assert_eq!(keys, ["exp", "id", "k", "relay", "s", "share", "tls", "v"]);
}

/// TS: needs a way to reach the computer
#[test]
fn links_need_a_route() {
    let unreachable = with(&link(), json!({ "relay": UNDEFINED }));
    assert_eq!(encode(&unreachable), Err("WORKSPACE_SHARE_NO_ROUTE"));
}

/// `text.replace(/&<name>=[^&]+/, replacement)`.
fn replace_parameter(text: &str, name: &str, replacement: &str) -> String {
    let start = text.find(&format!("&{name}=")).unwrap();
    let end = text[start + 1..]
        .find('&')
        .map_or(text.len(), |at| start + 1 + at);
    format!("{}{replacement}{}", &text[..start], &text[end..])
}

/// TS: refuses %j
#[test]
fn refuses_bad_links() {
    let text = text();
    for value in [
        String::new(),
        "amble://shared-chat#".to_owned(),
        "https://example.test/join#offer=x".to_owned(),
        text.replacen("v=1", "v=2", 1),
        replace_parameter(&text, "s", "&s=short"),
        replace_parameter(&text, "relay", ""),
        replace_parameter(&text, "share", ""),
        format!("{text}&lan=203.0.113.9%3A4000"),
        format!("{text}&x={}", "a".repeat(3000)),
    ] {
        assert_eq!(
            parse(&value),
            Err("WORKSPACE_SHARE_INVITATION_INVALID"),
            "{value}"
        );
    }
}

/// TS: allow nothing else: %j
#[test]
fn guest_frames_allow_nothing_else() {
    let prompt = |extra: Value| with(&json!({ "type": "amble.workspace-share.prompt" }), extra);
    for frame in [
        prompt(json!({ "text": "x", "model": "m" })),
        prompt(json!({ "text": "x", "agentId": "a" })),
        prompt(json!({ "text": "" })),
        prompt(json!({ "text": "x".repeat(20_001) })),
        json!({ "type": "amble.workspace-share.set_model", "model": "m" }),
        json!({ "type": "amble.workspace-share.ping", "extra": 1 }),
        json!({
            "type": "amble.workspace-share.hello", "v": 1, "shareId": "s", "secret": "short",
        }),
    ] {
        assert_rejects(&GUEST, &frame);
    }
}

/// TS: carry no field the app did not expect from the computer
#[test]
fn host_frames_drop_unexpected_fields() {
    let frame = json!({
        "type": "amble.workspace-share.status", "status": "idle", "expiresAt": 1,
        "cwd": "/secret",
    });
    assert!(parsed(&HOST, &frame).get("cwd").is_none());
}

/// TS: keep history rows of kinds this app does not know, for it to skip
#[test]
fn keeps_unknown_history_rows() {
    let items = json!([{ "type": "something_newer", "value": 1 }]);
    let frame = json!({ "type": "amble.workspace-share.snapshot", "items": items });
    assert_eq!(parsed(&HOST, &frame)["items"], items);
}

/// TS: are never admitted by a first frame they would read as a hello
#[test]
fn a_hello_is_no_daemon_message() {
    let hello = json!({
        "type": "amble.workspace-share.hello", "v": 1, "shareId": "share",
        "secret": "s".repeat(43),
    });
    assert_accepts(&GUEST, &hello);
    // The daemon's WebSocket door, in this and earlier releases, has no such message.
    assert_rejects(&WS_INBOUND_MESSAGE_SCHEMA, &hello);
}

/// TS: report no support, and unknown features stay readable
#[test]
#[ignore = "needs messages.transform.c9e215dc1f, ported with the messages domain"]
fn server_info_reports_no_support() {
    let info = |features: Value| {
        parsed(
            &SERVER_INFO,
            &json!({ "status": "server_info", "serverId": "host", "features": features }),
        )
    };
    assert!(info(json!({}))["features"].get("workspaceShare").is_none());
    info(json!({ "workspaceShare": true, "somethingNewer": true }));
}

/// TS: accepts the Owner requests on this release
#[test]
fn accepts_owner_requests() {
    assert_accepts(
        &INBOUND,
        &json!({
            "type": "workspace.share.create.request", "agentId": "a", "requestId": "1",
            "acceptedRisk": true,
        }),
    );
}

/// TS: carries the chat's permission mode, which may be unknown or absent
#[test]
fn inspection_carries_the_mode() {
    let response = json!({
        "type": "workspace.share.inspect.response",
        "payload": {
            "requestId": "r", "agentId": "a", "workspaceLabel": "W", "title": "T",
            "eligible": true, "code": null, "reachable": { "lan": true, "relay": false },
            "error": null,
        },
    });
    let payload = with(&response["payload"], json!({ "mode": "Plan" }));
    assert_eq!(
        parsed(&INSPECT, &with(&response, json!({ "payload": payload })))["payload"]["mode"],
        "Plan"
    );
    assert_accepts(&INSPECT, &response);
}

fn answer() -> Value {
    json!({
        "type": "agent_permission_response", "agentId": "agent", "requestId": "request",
        "response": { "behavior": "allow" },
    })
}

/// TS: carry whether a person answered
#[test]
fn permission_answers_say_who_answered() {
    let person = with(&answer(), json!({ "answeredBy": "person" }));
    assert_eq!(parsed(&INBOUND, &person)["answeredBy"], "person");
}

/// TS: from previous releases still parse, without the mark
#[test]
fn previous_permission_answers_parse() {
    assert!(parsed(&INBOUND, &answer()).get("answeredBy").is_none());
}
