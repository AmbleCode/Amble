use amble_protocol::generated::app_badge::PUSH_APP_BADGE_SCHEMA;
use amble_protocol::generated::messages::REGISTER_PUSH_TOKEN_MESSAGE_SCHEMA;
use amble_protocol::logic::accounts::{
    count_app_badge_chats, AppBadgeAgent, AppBadgeMode, WorkspaceStateBucket,
};
use serde_json::json;

use crate::{accepts, rejects};

#[test]
fn stays_optional_so_older_apps_and_computers_keep_registering() {
    let plain = json!({ "type": "register_push_token", "token": "t" });
    assert_eq!(
        accepts(&REGISTER_PUSH_TOKEN_MESSAGE_SCHEMA, plain.clone()),
        plain
    );
    let with_badge = json!({
        "type": "register_push_token",
        "token": "t",
        "appBadge": { "mode": "needs_you", "otherComputers": 4 },
    });
    assert_eq!(
        accepts(&REGISTER_PUSH_TOKEN_MESSAGE_SCHEMA, with_badge.clone()),
        with_badge
    );
}

#[test]
fn bounds_what_a_phone_can_ask_a_computer_to_add() {
    for other in [json!(-1), json!(1.5), json!(10_000)] {
        rejects(
            &PUSH_APP_BADGE_SCHEMA,
            json!({ "mode": "unread", "otherComputers": other }),
        );
    }
}

#[test]
fn ends_on_a_cycle_of_parents_instead_of_looping() {
    let agent = |id: &str, parent: &str| AppBadgeAgent {
        id: id.to_owned(),
        parent_agent_id: Some(parent.to_owned()),
        bucket: WorkspaceStateBucket::Attention,
    };
    assert_eq!(
        count_app_badge_chats(&[agent("a", "b"), agent("b", "a")], AppBadgeMode::Unread),
        0
    );
}
