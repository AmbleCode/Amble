//! Counterpart of `desktop-permission-levels.test.ts`.

use amble_protocol::logic::devices::elevated::{
    effective_permission_level, elevated_service_may_inject, permission_level_change,
    DESKTOP_PERMISSION_LEVELS,
};
use serde_json::json;

#[test]
fn run_from_the_default_to_the_most_access() {
    assert_eq!(
        DESKTOP_PERMISSION_LEVELS,
        [
            "standard",
            "security-prompts",
            "administrator-windows",
            "administrator-approval",
        ]
    );
}

#[test]
fn anything_not_clearly_reported_is_standard() {
    // `undefined` and `null` are both JSON null here.
    for report in [
        json!(null),
        json!(""),
        json!("uac"),
        json!("Security-Prompts"),
        json!(2),
        json!({}),
    ] {
        assert_eq!(effective_permission_level(&report), "standard");
    }
    assert_eq!(
        effective_permission_level(&json!("security-prompts")),
        "security-prompts"
    );
}

#[test]
fn raising_always_needs_approval_at_the_computer_lowering_never_does() {
    assert_eq!(
        permission_level_change("standard", "security-prompts"),
        "approve-at-computer"
    );
    assert_eq!(
        permission_level_change("administrator-approval", "standard"),
        "lower"
    );
    assert_eq!(permission_level_change("standard", "standard"), "none");
}

#[test]
fn the_privileged_service_reaches_only_what_the_level_names() {
    let targets = [
        "ordinary-window",
        "credential-prompt",
        "administrator-window",
        "administrator-approval",
        "lock-screen",
        "unknown",
    ];
    let reached: Vec<Vec<&str>> = DESKTOP_PERMISSION_LEVELS
        .iter()
        .map(|level| {
            targets
                .into_iter()
                .filter(|target| elevated_service_may_inject(level, target))
                .collect()
        })
        .collect();
    // Ordinary windows stay with Amble's unprivileged input at every level.
    assert_eq!(
        reached,
        [
            vec![],
            vec!["credential-prompt"],
            vec!["credential-prompt", "administrator-window"],
            vec![
                "credential-prompt",
                "administrator-window",
                "administrator-approval"
            ],
        ]
    );
}
