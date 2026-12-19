//! `src/git-settings.test.ts`.

use amble_protocol::generated::git_tools::{
    GIT_TOOLS_EXECUTE_REQUEST_SCHEMA as REQUEST, GIT_TOOLS_OPERATION_SCHEMA as OPERATION,
    GIT_TOOLS_QUERY_SCHEMA as QUERY, GIT_TOOLS_REPOSITORY_SETTINGS_SCHEMA as SETTINGS,
};
use serde_json::{json, Value};

use crate::support::*;

const KEYS: [&str; 5] = [
    "user.name",
    "user.email",
    "core.autocrlf",
    "core.safecrlf",
    "init.defaultBranch",
];

/// The five rows, each with `patch(key)` applied.
fn rows(patch: impl Fn(&str) -> Value) -> Value {
    KEYS.iter()
        .map(|key| {
            let row = json!({ "key": key, "local": { "status": "unset" }, "worktree": null });
            with(&row, patch(key))
        })
        .collect()
}

/// Rows whose `selected` one holds `value` locally.
fn rows_with_value(selected: &str, value: &Value) -> Value {
    rows(|key| {
        if key == selected {
            json!({ "local": { "status": "value", "value": value } })
        } else {
            json!({})
        }
    })
}

fn page() -> Value {
    json!({
        "workspaceId": "w", "scope": "repository-local", "settingsToken": "private-token",
        "expiresAt": "2026-10-09T08:00:00.000Z", "worktreeStatus": "disabled",
        "localIncludes": false, "worktreeIncludes": null, "rows": rows(|_| json!({})),
    })
}

fn wire(result: Value) -> Value {
    session(json!({
        "type": "git.tools.read.response",
        "payload": { "requestId": "r", "workspaceId": "w", "result": result },
    }))
}

fn request(operation: Value) -> Value {
    json!({
        "type": "git.tools.execute.request", "requestId": "r", "workspaceId": "w",
        "expectedHead": null, "expectedState": "a".repeat(64), "operation": operation,
    })
}

fn patch(key: &str, value: Value) -> Value {
    json!({ "kind": "repositorySettingSet", "settingsToken": "opaque", "key": key, "value": value })
}

/// TS: repository settings preserve explicit local and worktree facts through the real outbound boundary
#[test]
fn settings_preserve_local_and_worktree_facts() {
    let selected = with(
        &page(),
        json!({
            "worktreeStatus": "enabled",
            "localIncludes": true,
            "worktreeIncludes": false,
            "rows": rows(|key| if key == "user.name" {
                json!({
                    "local": { "status": "value", "value": "Local Author" },
                    "worktree": { "status": "value", "value": "Other Author" },
                })
            } else {
                json!({ "worktree": { "status": "unset" } })
            }),
        }),
    );
    assert_unchanged(&SETTINGS, &selected);
    assert_outbound(&wire(selected), true);
    let duplicate = json!({ "local": { "status": "unavailable", "reason": "duplicate" } });
    let unavailable = with(
        &page(),
        json!({ "worktreeStatus": "unavailable", "rows": rows(|_| duplicate.clone()) }),
    );
    assert_outbound(&wire(unavailable), true);
    assert_unchanged(&QUERY, &json!({ "kind": "repositorySettings" }));
}

/// TS: exact five keys and worktree extension facts cannot become contradictory or leak private fields
#[test]
fn five_keys_and_worktree_facts_cannot_contradict() {
    let value = page();
    let all = value["rows"].as_array().unwrap().clone();
    let mut repeated = vec![all[0].clone()];
    repeated.extend_from_slice(&all[..4]);
    let mut extra = all.clone();
    extra.push(json!({
        "key": "credential.helper", "local": { "status": "unset" }, "worktree": null,
    }));
    let private = json!({
        "local": { "status": "unavailable", "reason": "duplicate", "value": "private" },
    });
    for change in [
        json!({ "rows": [] }),
        json!({ "rows": all[1..] }),
        json!({ "rows": repeated }),
        json!({ "rows": extra }),
        json!({ "worktreeStatus": "enabled" }),
        json!({ "worktreeIncludes": false }),
        json!({ "scope": "effective" }),
        json!({ "configPath": "private" }),
        json!({ "effective": {} }),
        json!({ "settingsToken": "x".repeat(161) }),
        json!({ "expiresAt": "tomorrow" }),
        json!({ "rows": rows(|_| private.clone()) }),
    ] {
        let changed = with(&value, change);
        assert_rejects(&SETTINGS, &changed);
        assert_outbound(&wire(changed), false);
    }
    assert_rejects(
        &QUERY,
        &json!({ "kind": "repositorySettings", "scope": "global" }),
    );
}

/// TS: setting key controls its value and preserves safe Unicode without legacy ASCII names
#[test]
fn setting_key_controls_its_value() {
    for (key, value) in [
        ("user.name", "Zo\u{eb}"),
        ("user.email", "author@example.invalid"),
        ("core.autocrlf", "input"),
        ("core.safecrlf", "warn"),
        ("init.defaultBranch", "caf\u{e9}+topic"),
        ("init.defaultBranch", "-flag"),
    ] {
        let value = json!(value);
        assert_unchanged(&OPERATION, &patch(key, value.clone()));
        let result = with(&page(), json!({ "rows": rows_with_value(key, &value) }));
        assert_outbound(&wire(result), true);
    }
    for (key, value) in [
        ("user.name", json!(" ")),
        ("user.name", json!("https://private")),
        ("user.name", json!("a:secret@host")),
        ("user.name", json!("a\u{85}b")),
        ("user.email", json!("a b@host")),
        ("user.email", json!("user:secret@host")),
        ("core.autocrlf", json!(true)),
        ("core.safecrlf", json!("input")),
        ("init.defaultBranch", json!("topic@{1}")),
        ("init.defaultBranch", json!("a.lock")),
    ] {
        assert_rejects(&OPERATION, &patch(key, value.clone()));
        let result = with(&page(), json!({ "rows": rows_with_value(key, &value) }));
        assert_outbound(&wire(result), false);
    }
}

/// TS: fixed-key local removal retains mandatory outer review guards and rejects arbitrary command scope
#[test]
fn local_removal_retains_outer_review_guards() {
    for key in KEYS {
        assert_accepts(&REQUEST, &request(patch(key, Value::Null)));
    }
    let name = patch("user.name", json!("Name"));
    for operation in [
        patch("include.path", json!("private")),
        with(&name, json!({ "scope": "global" })),
        with(&name, json!({ "settingsToken": "" })),
    ] {
        assert_rejects(&REQUEST, &request(operation));
    }
    for key in ["expectedHead", "expectedState"] {
        let mut value = request(name.clone());
        value.as_object_mut().unwrap().shift_remove(key);
        assert_rejects(&REQUEST, &value);
    }
}

/// TS: unavailable fields retain an explicit reason and do not silently acquire defaults
#[test]
fn unavailable_fields_retain_an_explicit_reason() {
    let with_local = |local: Value| {
        with(
            &page(),
            json!({ "rows": rows(|_| json!({ "local": local })) }),
        )
    };
    for reason in ["duplicate", "invalid"] {
        let local = json!({ "status": "unavailable", "reason": reason });
        assert_outbound(&wire(with_local(local)), true);
    }
    for local in [
        json!({ "status": "unavailable" }),
        json!({ "status": "unavailable", "reason": "empty" }),
        json!({ "status": "unset", "value": "guessed" }),
        json!({ "status": "value" }),
    ] {
        assert_outbound(&wire(with_local(local)), false);
    }
}
