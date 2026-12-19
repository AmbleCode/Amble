//! `limit-policy.ts`, `app-badge.ts`, the account failure projections, `amble-routing.ts`
//! and the constants of the host apps, safety report and screening contracts.

use std::collections::{HashMap, HashSet};

use serde_json::{Map, Value};

use super::{js_trim, normalize_lyre_wire_provider_id};

pub const HOST_APPS_FEATURE: &str = "hostApps";
pub const HOST_APPS_MAX: usize = 200;
pub const HOST_APP_ICON_MAX_CHARS: usize = 24_000;
pub const SAFETY_REPORT_RECIPIENT_ROLE: &str = "Amble Safety Reviewer";

/// Chat label naming what Amble does when the chat hits a usage limit.
pub const LIMIT_POLICY_LABEL: &str = "lyre.limits.policy";

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum LimitPolicy {
    Wait,
    SwitchThenWait,
    Switch,
    Ask,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum LimitPolicyScope {
    Chat,
    Workspace,
    Bot,
    Host,
}

pub fn parse_limit_policy(value: Option<&Value>) -> Option<LimitPolicy> {
    match value?.as_str()? {
        "wait" => Some(LimitPolicy::Wait),
        "switch-then-wait" => Some(LimitPolicy::SwitchThenWait),
        "switch" => Some(LimitPolicy::Switch),
        "ask" => Some(LimitPolicy::Ask),
        _ => None,
    }
}

#[derive(Debug, Clone, Copy, Default)]
pub struct LimitPolicyChoices<'a> {
    pub chat: Option<&'a Map<String, Value>>,
    pub workspace: Option<&'a Value>,
    pub bot: Option<&'a Map<String, Value>>,
    pub host: Option<&'a Value>,
}

/// The chat's own label, then its workspace's, then its Bot's, then the host default.
pub fn resolve_limit_policy(
    input: LimitPolicyChoices<'_>,
) -> Option<(LimitPolicy, LimitPolicyScope)> {
    [
        (
            LimitPolicyScope::Chat,
            input.chat.and_then(|l| l.get(LIMIT_POLICY_LABEL)),
        ),
        (LimitPolicyScope::Workspace, input.workspace),
        (
            LimitPolicyScope::Bot,
            input.bot.and_then(|l| l.get(LIMIT_POLICY_LABEL)),
        ),
        (LimitPolicyScope::Host, input.host),
    ]
    .into_iter()
    .find_map(|(scope, value)| Some((parse_limit_policy(value)?, scope)))
}

/// Whether the policy continues a chat by itself once usage is back.
pub fn waits_on_limit(policy: Option<LimitPolicy>) -> bool {
    matches!(
        policy,
        Some(LimitPolicy::Wait | LimitPolicy::SwitchThenWait)
    )
}

pub const MAX_APP_BADGE_COUNT: usize = 9999;

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum AppBadgeMode {
    Unread,
    NeedsYou,
    Off,
}

/// Declared most urgent first, so the smaller value wins.
#[derive(Debug, Clone, Copy, PartialEq, Eq, PartialOrd, Ord)]
pub enum WorkspaceStateBucket {
    NeedsInput,
    Failed,
    Running,
    Attention,
    Done,
}

pub fn is_app_badge_bucket(bucket: WorkspaceStateBucket, mode: AppBadgeMode) -> bool {
    use WorkspaceStateBucket::{Attention, Failed, NeedsInput};
    mode != AppBadgeMode::Off
        && (matches!(bucket, NeedsInput | Failed)
            || (mode == AppBadgeMode::Unread && bucket == Attention))
}

#[derive(Debug, Clone)]
pub struct AppBadgeAgent {
    pub id: String,
    /// Set only for a child of an agent on the same computer.
    pub parent_agent_id: Option<String>,
    pub bucket: WorkspaceStateBucket,
}

/// How many top-level chats count under `mode`.
pub fn count_app_badge_chats(agents: &[AppBadgeAgent], mode: AppBadgeMode) -> usize {
    if mode == AppBadgeMode::Off {
        return 0;
    }
    let by_id: HashMap<&str, &AppBadgeAgent> = agents.iter().map(|a| (a.id.as_str(), a)).collect();
    let parent = |agent: &AppBadgeAgent| agent.parent_agent_id.clone().filter(|p| !p.is_empty());
    let mut roots: HashMap<&str, WorkspaceStateBucket> = by_id
        .values()
        .filter(|agent| parent(agent).is_none())
        .map(|agent| (agent.id.as_str(), agent.bucket))
        .collect();
    for child in by_id.values() {
        let mut parent_id = parent(child);
        let mut visited = HashSet::new();
        while let Some(id) = parent_id.filter(|id| !visited.contains(id)) {
            if let Some(root) = roots.get_mut(id.as_str()) {
                *root = (*root).min(child.bucket);
                break;
            }
            parent_id = by_id.get(id.as_str()).and_then(|a| parent(a));
            visited.insert(id);
        }
    }
    roots
        .values()
        .filter(|&&bucket| is_app_badge_bucket(bucket, mode))
        .count()
        .min(MAX_APP_BADGE_COUNT)
}

fn known_code(codes: &[&'static str], message: &str, fallback: &'static str) -> &'static str {
    codes
        .iter()
        .copied()
        .find(|code| *code == message)
        .unwrap_or(fallback)
}

pub const ORGANIZATION_CODES: [&str; 12] = [
    "ACCOUNT_AUTH_REQUIRED",
    "ORG_INVALID",
    "ORG_DENIED",
    "ORG_STALE",
    "ORG_LIMIT",
    "ORG_INVITE_INVALID",
    "ORG_PLAN_REQUIRED",
    "ORG_PLAN_IN_USE",
    "ORG_SEATS_FULL",
    "ORG_LAST_OWNER",
    "ORG_ALREADY_MEMBER",
    "ORG_UNAVAILABLE",
];

/// Only exact diagnostic codes survive transport; backend error text is dropped.
pub fn organization_failure(message: &str) -> &'static str {
    known_code(&ORGANIZATION_CODES, message, "ORG_UNAVAILABLE")
}

pub const PEOPLE_CODES: [&str; 7] = [
    "ACCOUNT_AUTH_REQUIRED",
    "TEAMS_PEOPLE_INVALID",
    "TEAMS_PEOPLE_DENIED",
    "TEAMS_PEOPLE_STALE",
    "TEAMS_PEOPLE_LIMIT",
    "TEAMS_PEOPLE_INVITE_INVALID",
    "TEAMS_PEOPLE_UNAVAILABLE",
];

pub fn people_failure(message: &str) -> &'static str {
    known_code(&PEOPLE_CODES, message, "TEAMS_PEOPLE_UNAVAILABLE")
}

pub const CONVERSATION_SHARE_CODES: [&str; 7] = [
    "ACCOUNT_AUTH_REQUIRED",
    "SESSION_LINK_INVALID",
    "SESSION_LINK_UNAVAILABLE",
    "SESSION_LINK_NOT_FOUND",
    "SESSION_LINK_LIMIT",
    "SESSION_LINK_CONFLICT",
    "SESSION_LINK_SETUP_REQUIRED",
];

pub fn conversation_share_failure(message: &str) -> &'static str {
    known_code(
        &CONVERSATION_SHARE_CODES,
        message,
        "SESSION_LINK_UNAVAILABLE",
    )
}

pub const LYRE_ROUTING_PROVIDER_ID: &str = "amble-routing";
pub const LYRE_ROUTING_MAX_ENTRIES: usize = 50;
pub const LYRE_ROUTING_STRATEGIES: [&str; 6] = [
    "priority",
    "round-robin",
    "random",
    "least-used",
    "fill-first",
    "auto",
];

pub fn amble_routing_model_id(strategy: &str) -> String {
    format!("{LYRE_ROUTING_PROVIDER_ID}:{strategy}")
}

/// Reads a strategy from a selected model id or a provider/model pair.
pub fn parse_amble_routing_strategy(value: Option<&str>) -> &'static str {
    let text = value.map(|value| normalize_lyre_wire_provider_id(js_trim(value)));
    let Some(text) = text else {
        return "priority";
    };
    let candidate = text
        .strip_prefix(LYRE_ROUTING_PROVIDER_ID)
        .and_then(|rest| rest.strip_prefix([':', '/']))
        .unwrap_or(&text);
    LYRE_ROUTING_STRATEGIES
        .into_iter()
        .find(|strategy| *strategy == candidate)
        .unwrap_or("priority")
}

/// A Bot's ordered, deduplicated backup entry ids.
pub fn parse_routing_backup_ids(value: Option<&str>) -> Vec<String> {
    let Some(Ok(Value::Array(items))) = value.map(serde_json::from_str::<Value>) else {
        return Vec::new();
    };
    let mut ids: Vec<String> = Vec::new();
    for item in items.iter().filter_map(Value::as_str) {
        let id = js_trim(item);
        if id.is_empty() || id.encode_utf16().count() > 200 || ids.iter().any(|kept| kept == id) {
            continue;
        }
        ids.push(id.to_owned());
        if ids.len() >= LYRE_ROUTING_MAX_ENTRIES {
            break;
        }
    }
    ids
}
