//! Counterpart of `preview_rtc` tests.

use amble_protocol::generated::preview_rtc::{
    PREVIEW_RTC_ENGINE_DAEMON_MESSAGE_SCHEMA as DAEMON,
    PREVIEW_RTC_ENGINE_HOST_MESSAGE_SCHEMA as HOST,
    PREVIEW_RTC_ENGINE_OPEN_REQUEST_SCHEMA as ENGINE_OPEN, PREVIEW_RTC_OPEN_REQUEST_SCHEMA as OPEN,
    PREVIEW_RTC_SIGNAL_REQUEST_SCHEMA as SIGNAL,
};
use amble_protocol::logic::devices::connect::preview::{
    is_lan_only_preview_rtc_signal as lan_only, is_preview_rtc_signal_allowed as allowed,
};
use serde_json::{json, Value};

use crate::client_preview::{parsed, rejects, with};

fn target() -> Value {
    json!({ "workspaceId": "workspace-a", "scriptName": "web" })
}

fn candidate(line: &str) -> Value {
    json!({ "kind": "candidate", "candidate": line })
}

fn answer(sdp: &str) -> Value {
    json!({ "kind": "answer", "sdp": sdp })
}

#[test]
fn rtc_engine_ipc_discriminates_host_and_daemon_messages_by_exact_type() {
    let register = json!({ "type": "preview.rtc.engine.register.request", "requestId": "r1" });
    let stop = json!({
        "type": "preview.rtc.engine.stop",
        "payload": { "sessionId": "session-id-with-enough-length" },
    });
    parsed(&HOST, &register);
    parsed(
        &HOST,
        &json!({ "type": "preview.rtc.engine.unregister.request", "requestId": "r1" }),
    );
    rejects(&DAEMON, &register);
    parsed(&DAEMON, &stop);
    rejects(&HOST, &stop);
    rejects(&HOST, &with(&register, json!({ "type": "unknown" })));
}

#[test]
fn rtc_signaling_names_only_an_exact_preview_target_and_never_accepts_a_host_port() {
    let open = json!({
        "type": "preview.rtc.open.request",
        "requestId": "r1",
        "target": target(),
    });
    parsed(&OPEN, &open);
    let ported = with(&target(), json!({ "port": 5173 }));
    rejects(&OPEN, &with(&open, json!({ "target": ported })));
    rejects(
        &ENGINE_OPEN,
        &json!({
            "type": "preview.rtc.engine.open.request",
            "requestId": "r1",
            "sessionId": "session-id-with-enough-length",
            "bindingSecret": "not-a-host-secret",
            "target": target(),
            "hostIdentity": { "serverId": "host", "daemonPublicKeyB64": "key" },
        }),
    );
}

#[test]
fn rtc_signaling_accepts_host_ice_only_and_bounds_candidate_payload() {
    let line = "candidate:1 1 udp 1 10.0.0.2 5000 typ host";
    let host = candidate(line);
    assert!(lan_only(&host));
    assert!(!lan_only(&candidate(&format!("{line} typ relay"))));
    assert!(!lan_only(&answer(
        "v=0\r\na=remote-candidates:1 198.51.100.2 5000\r\n"
    )));
    assert!(!lan_only(&candidate(
        "candidate:1 1 udp 1 198.51.100.2 5000 typ srflx"
    )));
    assert!(!lan_only(&answer(
        "v=0\r\na=candidate:1 1 udp 1 198.51.100.2 5000 typ relay\r\n"
    )));
    rejects(
        &SIGNAL,
        &json!({
            "type": "preview.rtc.signal.request",
            "requestId": "r2",
            "sessionId": "session-id-with-enough-length",
            "signal": with(&host, json!({ "candidate": "x".repeat(4097) })),
        }),
    );
}

#[test]
fn paid_relay_signal_policy_accepts_bounded_ice_types_without_changing_lan() {
    for kind in ["host", "srflx", "prflx", "relay"] {
        let signal = candidate(&format!("candidate:1 1 UDP 1 1.2.3.4 123 typ {kind}"));
        assert!(allowed(&signal, true), "{kind}");
        assert_eq!(allowed(&signal, false), kind == "host", "{kind}");
    }
    assert!(!allowed(&candidate("candidate:1 typ bogus"), true));
    assert!(!allowed(
        &json!({ "kind": "offer", "sdp": "a=remote-candidates:1 1.2.3.4 5" }),
        true
    ));
}
