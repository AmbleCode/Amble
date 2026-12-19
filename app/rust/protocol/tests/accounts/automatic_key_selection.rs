use amble_protocol::logic::accounts::{
    get_automatic_key_selection, select_automatic_keys, AutomaticKeySelection,
    AUTOMATIC_KEY_SELECTION_LABEL,
};
use serde_json::{json, Map, Value};

const KEYS: [&str; 2] = ["a", "b"];

fn saved(value: &str) -> AutomaticKeySelection {
    let labels = Map::from_iter([(AUTOMATIC_KEY_SELECTION_LABEL.to_owned(), json!(value))]);
    get_automatic_key_selection(Some(&labels))
}

fn select(source: &str, selection: &AutomaticKeySelection) -> Vec<&'static str> {
    select_automatic_keys(&KEYS, |key| key, source, selection)
        .into_iter()
        .copied()
        .collect()
}

#[test]
fn missing_membership_preserves_legacy_pools_explicit_empty_membership_disables_switching() {
    let missing = get_automatic_key_selection(Some(&Map::new()));
    assert_eq!(select("cli:codex", &missing), KEYS);
    let selection = saved(r#"{"cli:codex":[]}"#);
    assert_eq!(select("cli:codex", &selection), Vec::<&str>::new());
    assert_eq!(select("cli:claude", &selection), KEYS);
}

#[test]
fn membership_never_adds_unavailable_stale_duplicate_or_other_service_ids() {
    let Value::Object(map) = json!({ "cli:codex": ["b", "b", "gone", "other"] }) else {
        unreachable!();
    };
    let selection = AutomaticKeySelection::Saved(map);
    assert_eq!(select("cli:codex", &selection), ["b"]);
}

#[test]
fn invalid_membership_fails_closed() {
    let long = "x".repeat(100_001);
    for value in ["{", "[]", "null", r#"{"cli:codex":[12]}"#, long.as_str()] {
        assert_eq!(
            select("cli:codex", &saved(value)),
            Vec::<&str>::new(),
            "{value:.40}"
        );
    }
}
