//! Counterpart of `preview_authentication` tests.

use amble_protocol::generated::preview_authentication::{
    PREVIEW_AUTH_CONFIGURATION_SCHEMA as CONFIGURATION, PREVIEW_AUTH_REQUEST_SCHEMA as REQUEST,
    PREVIEW_AUTH_RESPONSE_SCHEMA as RESPONSE, PREVIEW_AUTH_SIGNAL_SCHEMA as SIGNAL,
};
use amble_protocol::logic::devices::connect::preview::parse_preview_auth_intent;
use amble_protocol::logic::devices::connect::{is_preview_auth_origin, is_preview_auth_path};
use serde_json::{json, Value};

use crate::client_preview::{parsed, rejects, with};

fn attempt_id() -> String {
    "a".repeat(32)
}

fn intent() -> Value {
    json!({ "providerId": "google", "appAttemptId": attempt_id() })
}

#[test]
fn completion_paths_reject_every_raw_and_encoded_ascii_control_or_space() {
    for code in 0..=0x20_u8 {
        assert!(!is_preview_auth_path(&format!(
            "/before{}after",
            char::from(code)
        )));
        assert!(!is_preview_auth_path(&format!("/before%{code:02x}after")));
    }
    assert!(is_preview_auth_path("/complete"));
}

#[test]
fn new_authentication_duration_is_optional_and_bounded() {
    let reply = json!({ "type": "lyre.preview.auth.status", "state": "pending" });
    parsed(&RESPONSE, &reply);
    parsed(&RESPONSE, &with(&reply, json!({ "remainingMs": 180000 })));
    // JSON cannot carry Infinity: `json!` turns that row into null, which is refused too.
    for remaining in [json!(-1), json!(180001), json!(0.5), json!(f64::INFINITY)] {
        rejects(
            &RESPONSE,
            &with(&reply, json!({ "remainingMs": remaining })),
        );
    }
}

#[test]
fn intent_is_exact_same_origin_main_frame_data_without_arbitrary_destinations() {
    let raw = format!(
        "https://app.example.com/__lyre/preview-auth/start?provider=google&request={}",
        attempt_id()
    );
    let origin = "https://app.example.com";
    assert_eq!(parse_preview_auth_intent(&raw, origin), Some(intent()));
    for bad in [
        format!("{raw}&url=https://evil.example"),
        format!("{raw}&provider=other"),
        format!("{raw}#code=secret"),
        raw.replacen("app.example", "other.example", 1),
    ] {
        assert_eq!(parse_preview_auth_intent(&bad, origin), None, "{bad}");
    }
    let begin = json!({
        "type": "lyre.preview.auth.begin",
        "credential": "c",
        "token": "t",
        "intent": intent(),
    });
    parsed(&REQUEST, &begin);
    rejects(
        &REQUEST,
        &with(&begin, json!({ "url": "https://evil.example" })),
    );
}

#[test]
fn public_helper_origins_and_exact_completion_paths_fail_closed() {
    for origin in [
        "http://auth.example.com",
        "https://localhost",
        "https://127.0.0.1",
        "https://10.0.0.1",
        "https://[::1]",
        "https://host.local",
        "https://auth.example.com:8443",
        "https://user@auth.example.com",
        "https://auth.example.com/",
    ] {
        assert!(!is_preview_auth_origin(origin), "{origin}");
    }
    for path in [
        "//evil.example/callback",
        "/../admin",
        "/%2e%2e/admin",
        "/%2f%2fevil.example",
        "/%5cadmin",
        "/complete?code=x",
        "/complete#x",
    ] {
        assert!(!is_preview_auth_path(path), "{path}");
    }
    let provider = json!({
        "id": "google",
        "label": "Google",
        "scripts": ["preview"],
        "launch": { "origin": "https://auth.example.com", "path": "/start" },
        "completion": { "mode": "event", "path": "/complete" },
    });
    let config = json!({ "version": 1, "providers": [provider] });
    parsed(&CONFIGURATION, &config);
    rejects(
        &CONFIGURATION,
        &with(&config, json!({ "providers": [provider, provider] })),
    );
}

#[test]
fn completion_is_a_signal_with_a_bounded_host_deadline_never_credentials_or_script() {
    let signal = json!({
        "version": 1,
        "appAttemptId": attempt_id(),
        "outcome": "returned",
        "deadline": { "issuedAt": 100, "expiresAt": 180100 },
        "completion": { "mode": "event", "path": "/complete" },
    });
    parsed(&SIGNAL, &signal);
    let mut without_deadline = signal.clone();
    without_deadline.as_object_mut().unwrap().remove("deadline");
    rejects(&SIGNAL, &without_deadline);
    for deadline in [
        json!({ "issuedAt": 100, "expiresAt": 180101 }),
        json!({ "issuedAt": 100, "expiresAt": 99 }),
        json!({ "issuedAt": -1, "expiresAt": 100 }),
        json!({ "issuedAt": 1.5, "expiresAt": 100 }),
    ] {
        rejects(&SIGNAL, &with(&signal, json!({ "deadline": deadline })));
    }
    for field in ["code", "cookie", "script", "url"] {
        rejects(&SIGNAL, &with(&signal, json!({ field: "x" })));
    }
}
