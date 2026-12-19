use std::borrow::Cow;

use amble_protocol::logic::accounts::{
    is_model_retired, iso_millis, normalize_agent_model_definition, parse_upkeep_model,
    resolve_model_retirement, resolve_upkeep_model, ModelRetirement, ResolvedUpkeepModel,
    UpkeepModel,
};
use serde_json::{json, Value};

use crate::with;

fn now() -> i64 {
    iso_millis("2026-12-06T12:00:00Z").expect("date")
}

fn model(id: &str, extra: Value) -> Value {
    with(
        &json!({ "provider": "claude", "id": id, "label": id }),
        extra,
    )
}

#[test]
fn keeps_a_valid_cost_tier_retirement_time_and_replacement() {
    let input = model(
        "a",
        json!({ "costTier": "high", "retiresAt": "2026-12-01T00:00:00Z", "replacement": " b " }),
    );
    let out = normalize_agent_model_definition(&input);
    assert_eq!(out["costTier"], "high");
    assert_eq!(out["retiresAt"], "2026-12-01T00:00:00Z");
    assert_eq!(out["replacement"], "b");
}

#[test]
fn drops_unusable_values_instead_of_passing_them_on() {
    let input = model(
        "a",
        json!({ "costTier": "free", "retiresAt": "soon", "replacement": "a" }),
    );
    let out = normalize_agent_model_definition(&input);
    for key in ["costTier", "retiresAt", "replacement"] {
        assert!(out.get(key).is_none(), "{key}");
    }
}

#[test]
fn returns_the_same_object_when_nothing_needs_fixing() {
    let input = model("a", json!({ "costTier": "low" }));
    match normalize_agent_model_definition(&input) {
        Cow::Borrowed(out) => assert!(std::ptr::eq(out, &input)),
        Cow::Owned(out) => panic!("copied: {out}"),
    }
}

fn catalogue() -> Vec<Value> {
    let retiring = |id: &str, at: &str, replacement: &str| {
        model(id, json!({ "retiresAt": at, "replacement": replacement }))
    };
    let past = "2026-11-01T00:00:00Z";
    vec![
        retiring("old", past, "mid"),
        retiring("mid", "2026-12-01T00:00:00Z", "new"),
        model("new", json!({})),
        retiring("later", "2027-01-01T00:00:00Z", "new"),
        retiring("orphan", past, "missing"),
        retiring("loop-a", past, "loop-b"),
        retiring("loop-b", past, "loop-a"),
    ]
}

fn retirement(id: &str) -> Option<ModelRetirement> {
    resolve_model_retirement(Some(&catalogue()), Some(id), now())
}

#[test]
fn is_retired_only_once_its_time_has_passed() {
    let models = catalogue();
    assert!(!is_model_retired(&models[3], now()));
    assert!(is_model_retired(&models[0], now()));
    assert!(!is_model_retired(&json!({ "retiresAt": "nope" }), now()));
}

#[test]
fn follows_a_chain_of_retired_replacements_to_a_current_model() {
    assert_eq!(
        retirement("old"),
        Some(ModelRetirement {
            from: "old".into(),
            to: Some("new".into()),
            retires_at: "2026-11-01T00:00:00Z".into(),
        })
    );
}

#[test]
fn leaves_a_current_upcoming_or_unknown_model_alone() {
    for id in ["new", "later", "ghost"] {
        assert_eq!(retirement(id), None, "{id}");
    }
}

#[test]
fn reports_a_retirement_with_no_usable_replacement() {
    for id in ["orphan", "loop-a"] {
        assert_eq!(retirement(id).expect(id).to, None);
    }
}

fn upkeep(label: &str) -> Option<ResolvedUpkeepModel> {
    let models = [
        model(
            "old",
            json!({ "retiresAt": "2026-11-01T00:00:00Z", "replacement": "new" }),
        ),
        model("new", json!({})),
    ];
    resolve_upkeep_model(Some(label), "claude", Some(&models), now())
}

#[test]
fn parses_provider_and_model_and_rejects_malformed_labels() {
    assert_eq!(
        parse_upkeep_model(Some("claude/new")),
        Some(UpkeepModel {
            provider: "claude".into(),
            model: "new".into()
        })
    );
    for label in [Some("claude/"), Some("new"), None] {
        assert_eq!(parse_upkeep_model(label), None, "{label:?}");
    }
}

#[test]
fn uses_the_labels_model_on_the_bots_own_provider() {
    assert_eq!(
        upkeep("claude/new"),
        Some(ResolvedUpkeepModel {
            model: "new".into(),
            remapped_from: None
        })
    );
}

#[test]
fn remaps_a_retired_upkeep_model_and_says_what_it_replaced() {
    assert_eq!(
        upkeep("claude/old"),
        Some(ResolvedUpkeepModel {
            model: "new".into(),
            remapped_from: Some("old".into())
        })
    );
}

#[test]
fn never_moves_upkeep_to_another_provider_or_an_unlisted_model() {
    assert_eq!(upkeep("codex/new"), None);
    assert_eq!(upkeep("claude/ghost"), None);
}
