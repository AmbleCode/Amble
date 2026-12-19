use amble_protocol::generated::limit_policy::HOST_LIMIT_POLICY_SCHEMA;
use amble_protocol::logic::accounts::{
    parse_limit_policy, resolve_limit_policy, waits_on_limit, LimitPolicy, LimitPolicyChoices,
    LimitPolicyScope, LIMIT_POLICY_LABEL,
};
use serde_json::{json, Map, Value};

use crate::{accepts, rejects};

fn label(value: &str) -> Map<String, Value> {
    Map::from_iter([(LIMIT_POLICY_LABEL.to_owned(), json!(value))])
}

#[test]
fn reads_only_the_four_known_values() {
    for (value, policy) in [
        ("wait", LimitPolicy::Wait),
        ("switch-then-wait", LimitPolicy::SwitchThenWait),
        ("switch", LimitPolicy::Switch),
        ("ask", LimitPolicy::Ask),
    ] {
        assert_eq!(parse_limit_policy(Some(&json!(value))), Some(policy));
    }
    for value in [
        json!(""),
        json!("WAIT"),
        json!("later"),
        json!(1),
        json!(null),
        json!({}),
    ] {
        assert_eq!(parse_limit_policy(Some(&value)), None);
    }
    assert_eq!(parse_limit_policy(None), None);
}

#[test]
fn the_chat_wins_then_the_workspace_then_the_bot_then_the_host() {
    let (chat, bot, empty) = (label("ask"), label("switch"), Map::new());
    let (wait, switch, then_wait) = (json!("wait"), json!("switch"), json!("switch-then-wait"));
    assert_eq!(
        resolve_limit_policy(LimitPolicyChoices {
            chat: Some(&chat),
            workspace: Some(&wait),
            bot: Some(&bot),
            host: Some(&then_wait),
        }),
        Some((LimitPolicy::Ask, LimitPolicyScope::Chat))
    );
    assert_eq!(
        resolve_limit_policy(LimitPolicyChoices {
            chat: Some(&empty),
            workspace: Some(&wait),
            bot: Some(&bot),
            host: Some(&switch),
        }),
        Some((LimitPolicy::Wait, LimitPolicyScope::Workspace))
    );
    assert_eq!(
        resolve_limit_policy(LimitPolicyChoices {
            chat: Some(&empty),
            bot: Some(&bot),
            host: Some(&wait),
            ..Default::default()
        }),
        Some((LimitPolicy::Switch, LimitPolicyScope::Bot))
    );
    assert_eq!(
        resolve_limit_policy(LimitPolicyChoices {
            chat: Some(&empty),
            host: Some(&wait),
            ..Default::default()
        }),
        Some((LimitPolicy::Wait, LimitPolicyScope::Host))
    );
    assert_eq!(resolve_limit_policy(LimitPolicyChoices::default()), None);
}

#[test]
fn an_unknown_value_at_one_scope_falls_through_to_the_next() {
    let (chat, bot, wait) = (label("sometime"), label(""), json!("wait"));
    assert_eq!(
        resolve_limit_policy(LimitPolicyChoices {
            chat: Some(&chat),
            bot: Some(&bot),
            host: Some(&wait),
            ..Default::default()
        }),
        Some((LimitPolicy::Wait, LimitPolicyScope::Host))
    );
}

#[test]
fn only_wait_and_switch_then_wait_continue_a_chat_after_the_reset() {
    assert!(waits_on_limit(Some(LimitPolicy::Wait)));
    assert!(waits_on_limit(Some(LimitPolicy::SwitchThenWait)));
    assert!(!waits_on_limit(Some(LimitPolicy::Switch)));
    assert!(!waits_on_limit(Some(LimitPolicy::Ask)));
    assert!(!waits_on_limit(None));
}

#[test]
fn the_host_setting_holds_a_default_and_per_workspace_choices() {
    let setting = json!({ "default": "wait", "workspaces": { "ws-1": "ask" } });
    assert_eq!(accepts(&HOST_LIMIT_POLICY_SCHEMA, setting.clone()), setting);
    assert_eq!(accepts(&HOST_LIMIT_POLICY_SCHEMA, json!({})), json!({}));
    rejects(&HOST_LIMIT_POLICY_SCHEMA, json!({ "default": "later" }));
}
