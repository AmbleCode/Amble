//! Counterpart of `notification_preferences` tests.

use amble_protocol::generated::notification_preferences::NOTIFICATION_PREFERENCES_SCHEMA as SCHEMA;
use amble_protocol::logic::devices::connect::notifications::{
    normalize_notification_preferences as normalize, should_deliver_notification, AgentReason,
    NotificationEvents, NotificationKind, NotificationPlugins, NotificationPreferences,
    TerminalReason,
};
use serde_json::{json, Value};

use crate::client_preview::parsed;

#[test]
fn defines_default_preferences() {
    let defaults = NotificationPreferences::default().to_value();
    assert_eq!(
        defaults,
        json!({
            "enabled": true,
            "events": {
                "agentPermission": true,
                "agentError": true,
                "agentFinished": false,
                "terminalNeedsInput": true,
                "terminalFinished": false,
            },
            "plugins": { "enabled": true, "muted": [] },
        })
    );
    assert_eq!(parsed(&SCHEMA, &defaults), defaults);
}

#[test]
fn normalizes_undefined_partial_and_malformed_preference_payloads_to_defaults() {
    let defaults = NotificationPreferences::default();
    // `undefined` and `null` are both `Value::Null` here.
    assert_eq!(normalize(&Value::Null), defaults);
    assert_eq!(normalize(&json!("invalid")), defaults);

    let normalized = normalize(&json!({
        "enabled": false,
        "events": { "agentFinished": true, "agentError": "not-a-bool" },
        "plugins": { "muted": ["  review-bot ", "review-bot", "", 42, "ci-watcher"] },
    }));
    assert_eq!(
        normalized.to_value(),
        json!({
            "enabled": false,
            "events": {
                "agentPermission": true,
                "agentError": true,
                "agentFinished": true,
                "terminalNeedsInput": true,
                "terminalFinished": false,
            },
            "plugins": { "enabled": true, "muted": ["ci-watcher", "review-bot"] },
        })
    );
}

#[test]
fn canonicalizes_plugins_muted_order() {
    let a = normalize(&json!({ "plugins": { "muted": ["zeta", "alpha", "beta"] } }));
    let b = normalize(&json!({ "plugins": { "muted": ["beta", "zeta", "alpha"] } }));
    assert_eq!(a.plugins.muted, ["alpha", "beta", "zeta"]);
    assert_eq!(a, b);
}

#[test]
fn returns_fresh_objects_so_callers_cannot_mutate_defaults() {
    let mut first = normalize(&Value::Null);
    first.events.agent_finished = true;
    first.plugins.muted.push("mutated-plugin".into());

    assert!(!NotificationPreferences::default().events.agent_finished);
    assert!(NotificationPreferences::default().plugins.muted.is_empty());
    assert_eq!(normalize(&Value::Null), NotificationPreferences::default());
}

/// Permission, error, finished, needs input, terminal finished, then each plugin.
fn delivered(prefs: &NotificationPreferences, plugins: &[&str]) -> Vec<bool> {
    let mut targets = vec![
        NotificationKind::Agent(AgentReason::Permission),
        NotificationKind::Agent(AgentReason::Error),
        NotificationKind::Agent(AgentReason::Finished),
        NotificationKind::Terminal(TerminalReason::NeedsInput),
        NotificationKind::Terminal(TerminalReason::Finished),
    ];
    targets.extend(plugins.iter().map(|id| NotificationKind::Plugin(id)));
    targets
        .into_iter()
        .map(|target| should_deliver_notification(prefs, target))
        .collect()
}

fn preferences(
    enabled: bool,
    events: [bool; 5],
    plugins_enabled: bool,
    muted: &[&str],
) -> NotificationPreferences {
    let [agent_permission, agent_error, agent_finished, terminal_needs_input, terminal_finished] =
        events;
    NotificationPreferences {
        enabled,
        events: NotificationEvents {
            agent_permission,
            agent_error,
            agent_finished,
            terminal_needs_input,
            terminal_finished,
        },
        plugins: NotificationPlugins {
            enabled: plugins_enabled,
            muted: muted.iter().map(|s| (*s).to_owned()).collect(),
        },
    }
}

#[test]
fn delivers_defaults_while_blocking_finished_events() {
    assert_eq!(
        delivered(&NotificationPreferences::default(), &["review-bot"]),
        [true, true, false, true, false, true]
    );
}

#[test]
fn blocks_every_event_and_plugin_when_master_enabled_is_false() {
    let prefs = preferences(false, [true; 5], true, &[]);
    assert_eq!(delivered(&prefs, &["review-bot"]), [false; 6]);
}

#[test]
fn allows_unmuted_plugins_when_all_built_in_events_are_off() {
    let prefs = preferences(true, [false; 5], true, &["noisy-plugin"]);
    assert_eq!(
        delivered(&prefs, &["review-bot", "noisy-plugin"]),
        [false, false, false, false, false, true, false]
    );
}

#[test]
fn blocks_all_plugins_when_plugins_are_disabled_while_respecting_event_toggles() {
    let prefs = preferences(true, [true, false, true, false, true], false, &[]);
    assert_eq!(
        delivered(&prefs, &["review-bot"]),
        [true, false, true, false, true, false]
    );
}
