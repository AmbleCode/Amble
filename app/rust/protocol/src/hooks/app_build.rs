//! Hand-written hooks of `src/app-build.ts`. Ids are listed in `hooks-manifest.json`.

use std::collections::HashSet;

use serde_json::Value;

use crate::Hook;

pub(crate) static HOOKS: &[Hook] = &[Hook::check("app_build.super_refine.dd9f5114ab", |state| {
    progress_is_consistent(state)
})];

fn progress_is_consistent(state: &Value) -> bool {
    let Some(requirements) = state["requirements"].as_array() else {
        return false;
    };
    let ids: HashSet<_> = requirements
        .iter()
        .map(|item| item["id"].as_str())
        .collect();
    let phase = state["phase"].as_str();
    // Evidence is a non-empty string when present, so presence is JavaScript truthiness.
    let unproven = |item: &Value| item.get("evidence").is_none();
    let verified = |item: &Value| item["status"] == "verified";
    ids.len() == requirements.len()
        && (phase == Some("review")) == state.get("checkpoint").is_some()
        && !requirements
            .iter()
            .any(|item| verified(item) && unproven(item))
        && !(phase == Some("ready-for-review")
            && requirements
                .iter()
                .any(|item| !verified(item) || unproven(item)))
}
