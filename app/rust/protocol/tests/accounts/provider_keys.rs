use amble_protocol::generated::provider_keys::*;
use serde_json::{json, Value};

use crate::{accepts, rejects, with};

fn request(extra: Value) -> Value {
    with(
        &json!({
            "type": "provider.keys.request",
            "requestId": "account",
            "operation": "save-account",
            "name": "Work",
        }),
        extra,
    )
}

fn parse(value: Value) -> Value {
    accepts(&PROVIDER_KEYS_REQUEST_SCHEMA, value)
}

#[test]
fn accepts_only_explicit_native_adapters_while_preserving_omitted_provider_codex_semantics() {
    assert!(parse(request(json!({}))).get("provider").is_none());
    for provider in ["codex", "claude", "copilot", "pi", "omp", "opencode"] {
        let parsed = parse(request(json!({ "provider": provider })));
        assert_eq!(parsed["provider"], provider);
    }
    for provider in ["acp", "plugin", "unknown"] {
        rejects(
            &PROVIDER_KEYS_REQUEST_SCHEMA,
            request(json!({ "provider": provider })),
        );
    }
}

#[test]
fn separates_additional_native_metadata_from_api_keys_and_bounds_model_service_selection() {
    let request = request(json!({ "requestId": "new", "provider": "omp", "service": "anthropic" }));
    assert_eq!(parse(request.clone()), request);
    for service in ["".to_owned(), "../private".to_owned(), "x".repeat(101)] {
        rejects(
            &PROVIDER_KEYS_REQUEST_SCHEMA,
            with(&request, json!({ "service": service })),
        );
    }
    rejects(
        &PROVIDER_KEYS_REQUEST_SCHEMA,
        with(&request, json!({ "operation": "save", "apiKey": "secret" })),
    );
    let entry = json!({
        "id": "cli-account-omp",
        "provider": "omp",
        "name": "Work",
        "service": "anthropic",
        "kind": "cli-account",
        "enabled": false,
    });
    let response = |entry: &Value| {
        json!({
            "type": "provider.keys.response",
            "payload": { "requestId": "new", "entries": [entry] },
        })
    };
    let parsed = accepts(&PROVIDER_KEYS_RESPONSE_SCHEMA, response(&entry));
    assert_eq!(parsed["payload"]["entries"], json!([entry]));
    rejects(
        &PROVIDER_KEYS_RESPONSE_SCHEMA,
        response(&crate::without(&entry, "kind")),
    );
    let listed = parse(json!({
        "type": "provider.keys.request",
        "requestId": "new",
        "operation": "list-accounts",
        "catalogVersion": 3,
    }));
    assert_eq!(listed["catalogVersion"], 3);
}

#[test]
fn bounds_native_account_names_and_removes_arbitrary_credential_home_input() {
    let request =
        request(json!({ "name": " Work ", "CODEX_HOME": "private-home", "apiKey": "secret" }));
    assert_eq!(
        parse(request.clone()),
        json!({
            "type": "provider.keys.request",
            "requestId": "account",
            "operation": "save-account",
            "name": "Work",
        })
    );
    for name in ["".to_owned(), "  ".to_owned(), "x".repeat(101)] {
        rejects(
            &PROVIDER_KEYS_REQUEST_SCHEMA,
            with(&request, json!({ "name": name })),
        );
    }
    let response = accepts(
        &PROVIDER_KEYS_RESPONSE_SCHEMA,
        json!({
            "type": "provider.keys.response",
            "payload": {
                "requestId": "account",
                "entries": [{
                    "id": "cli-account-work",
                    "provider": "codex",
                    "name": "Work",
                    "enabled": false,
                    "kind": "cli-account",
                    "home": "private-home",
                    "token": "secret",
                }],
            },
        }),
    );
    assert_eq!(response["payload"]["entries"][0]["kind"], "cli-account");
    let text = response.to_string();
    assert!(!text.contains("private-home") && !text.contains("secret"));
}

#[test]
fn bounds_credential_writes_and_exposes_metadata_only_in_responses() {
    let save = json!({
        "type": "provider.keys.request",
        "requestId": "1",
        "operation": "save",
        "provider": "codex",
        "name": "Work",
        "apiKey": "key",
    });
    accepts(&PROVIDER_KEYS_REQUEST_SCHEMA, save.clone());
    rejects(
        &PROVIDER_KEYS_REQUEST_SCHEMA,
        with(&save, json!({ "provider": "unknown" })),
    );
    let response = accepts(
        &PROVIDER_KEYS_RESPONSE_SCHEMA,
        json!({
            "type": "provider.keys.response",
            "payload": {
                "requestId": "1",
                "entries": [{
                    "id": "direct-key-work",
                    "provider": "codex",
                    "name": "Work",
                    "enabled": true,
                    "apiKey": "secret",
                }],
            },
        }),
    );
    assert!(!response.to_string().contains("secret"));
    parse(with(
        &save,
        json!({ "requestId": "2", "catalogVersion": 2, "provider": "opencode-zen", "name": "Personal" }),
    ));
    parse(json!({
        "type": "provider.keys.request",
        "requestId": "3",
        "operation": "edit",
        "catalogVersion": 2,
        "id": "direct-key-work",
        "name": "Renamed",
    }));
    let expanded = accepts(
        &PROVIDER_KEYS_RESPONSE_SCHEMA,
        json!({
            "type": "provider.keys.response",
            "payload": {
                "requestId": "4",
                "entries": [{ "id": "direct-key-groq", "provider": "groq", "name": "Work", "enabled": true }],
                "sources": ["groq", "opencode-zen"],
            },
        }),
    );
    assert_eq!(
        expanded["payload"]["sources"],
        json!(["groq", "opencode-zen"])
    );
}
