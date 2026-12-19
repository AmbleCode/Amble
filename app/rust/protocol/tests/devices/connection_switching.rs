//! Counterpart of `connection_switching` tests.

use amble_protocol::logic::devices::connect::switching::{
    active_connection_switching_source, connection_switching_source, provider_switching_source,
    reconcile_connection_switching_selection, select_connection_switching_providers,
    with_connection_switching_selection, KeySelection, Provider, Selection,
};
use serde_json::{json, Value};

fn text(value: &str) -> Option<String> {
    Some(value.to_owned())
}

fn account() -> Provider {
    Provider {
        id: "work".into(),
        cli_account_source: text("codex"),
        ..Provider::default()
    }
}

fn direct(id: &str, source: &str) -> Provider {
    Provider {
        id: id.into(),
        direct_key_source: text(source),
        ..Provider::default()
    }
}

fn key() -> Provider {
    direct("api", "codex")
}

fn foreign() -> Provider {
    direct("other", "claude")
}

fn providers() -> [Provider; 3] {
    [account(), key(), foreign()]
}

fn map(value: Value) -> KeySelection {
    value.as_object().expect("object").clone()
}

fn ids(selected: Vec<&Provider>) -> Vec<&str> {
    selected.iter().map(|p| p.id.as_str()).collect()
}

#[test]
fn compatible_authentication_methods_share_an_adapter_and_service_retaining_legacy_sources() {
    let source = |p: &Provider| connection_switching_source(p);
    assert_eq!(source(&account()), text("connections:codex"));
    assert_eq!(source(&key()), text("connections:codex"));
    assert_eq!(provider_switching_source(&account()), text("cli:codex"));
    assert_eq!(provider_switching_source(&key()), text("codex"));
    assert_eq!(source(&foreign()), text("connections:claude"));
    let opencode = |service: &str| Provider {
        cli_account_source: text("opencode"),
        cli_account_service: text(service),
        ..Provider::default()
    };
    let shared = direct("", "opencode-provider-openai");
    assert_eq!(source(&opencode("openai")), source(&shared));
    assert_ne!(source(&shared), source(&key()));
    assert_eq!(source(&opencode("../private")), None);
}

#[test]
fn unsaved_combined_lists_retain_the_current_authentication_pool_and_its_exclusions() {
    let providers = providers();
    let select = |selection, preferred| {
        ids(select_connection_switching_providers(
            &providers,
            "connections:codex",
            selection,
            preferred,
        ))
    };
    assert_eq!(select(Selection::Missing, None), ["work"]);
    assert_eq!(select(Selection::Missing, Some("codex")), ["api"]);
    let none = map(json!({ "cli:codex": [] }));
    assert!(select(Selection::Saved(&none), None).is_empty());
    let active = |p: &Provider| active_connection_switching_source(p, Selection::Missing);
    assert_eq!(active(&account()), text("cli:codex"));
    assert_eq!(active(&key()), text("codex"));
}

#[test]
fn invalid_empty_and_foreign_combined_membership_never_broadens_eligibility() {
    let empty = map(json!({ "connections:codex": [] }));
    let foreign = map(json!({ "connections:codex": ["deleted", "other"] }));
    for selection in [
        Selection::Invalid,
        Selection::Saved(&empty),
        Selection::Saved(&foreign),
    ] {
        let providers = providers();
        let selected = select_connection_switching_providers(
            &providers,
            "connections:codex",
            selection,
            None,
        );
        assert!(selected.is_empty(), "{selection:?}");
    }
}

#[test]
fn explicit_combined_membership_activates_both_directions_and_mirrors_older_host_pools() {
    let selection =
        with_connection_switching_selection(None, "connections:codex", &json!(["work", "api"]));
    assert_eq!(
        Value::Object(selection.clone()),
        json!({
            "connections:codex": ["work", "api"],
            "cli:codex": ["work", "api"],
            "codex": ["work", "api"],
        })
    );
    let saved = Selection::Saved(&selection);
    for provider in [account(), key()] {
        assert_eq!(
            active_connection_switching_source(&provider, saved),
            text("connections:codex")
        );
    }
    let providers = providers();
    let selected =
        select_connection_switching_providers(&providers, "connections:codex", saved, None);
    assert_eq!(selected, [&account(), &key()]);
}

#[test]
fn an_older_clients_removal_or_addition_updates_only_its_actual_authentication_pool() {
    let providers = providers();
    let previous =
        with_connection_switching_selection(None, "connections:codex", &json!(["work", "api"]));
    let mut edit = previous.clone();
    edit.insert("cli:codex".into(), json!([]));
    let removed = reconcile_connection_switching_selection(Some(&previous), &edit, &providers);
    assert_eq!(removed["connections:codex"], json!(["api"]));
    let mut edit = removed.clone();
    edit.insert("cli:codex".into(), json!(["work"]));
    let added = reconcile_connection_switching_selection(Some(&removed), &edit, &providers);
    assert_eq!(added["connections:codex"], json!(["work", "api"]));
    let empty =
        with_connection_switching_selection(Some(&previous), "connections:codex", &json!([]));
    let result = reconcile_connection_switching_selection(Some(&previous), &empty, &providers);
    assert_eq!(result["connections:codex"], json!([]));
}
