//! `notification-preferences.ts`, `preview-notification.ts`, `managed-voice-daily.ts`.

use serde_json::{json, Value};

use super::{js_cmp, js_trim};
use crate::logic::devices::js::number_to_string;

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct NotificationEvents {
    pub agent_permission: bool,
    pub agent_error: bool,
    pub agent_finished: bool,
    pub terminal_needs_input: bool,
    pub terminal_finished: bool,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct NotificationPlugins {
    pub enabled: bool,
    pub muted: Vec<String>,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct NotificationPreferences {
    pub enabled: bool,
    pub events: NotificationEvents,
    pub plugins: NotificationPlugins,
}

/// `DEFAULT_NOTIFICATION_PREFERENCES`.
impl Default for NotificationPreferences {
    fn default() -> Self {
        Self {
            enabled: true,
            events: NotificationEvents {
                agent_permission: true,
                agent_error: true,
                agent_finished: false,
                terminal_needs_input: true,
                terminal_finished: false,
            },
            plugins: NotificationPlugins {
                enabled: true,
                muted: Vec::new(),
            },
        }
    }
}

impl NotificationPreferences {
    /// The object as TypeScript holds it.
    pub fn to_value(&self) -> Value {
        let events = &self.events;
        json!({
            "enabled": self.enabled,
            "events": {
                "agentPermission": events.agent_permission,
                "agentError": events.agent_error,
                "agentFinished": events.agent_finished,
                "terminalNeedsInput": events.terminal_needs_input,
                "terminalFinished": events.terminal_finished,
            },
            "plugins": { "enabled": self.plugins.enabled, "muted": self.plugins.muted },
        })
    }
}

/// `normalizeNotificationPreferences`; `Value::Null` stands for `undefined` too.
pub fn normalize_notification_preferences(raw: &Value) -> NotificationPreferences {
    fn flag(value: &Value, key: &str, target: &mut bool) {
        if let Some(b) = value[key].as_bool() {
            *target = b;
        }
    }
    let mut result = NotificationPreferences::default();
    flag(raw, "enabled", &mut result.enabled);
    let events = &raw["events"];
    let out = &mut result.events;
    flag(events, "agentPermission", &mut out.agent_permission);
    flag(events, "agentError", &mut out.agent_error);
    flag(events, "agentFinished", &mut out.agent_finished);
    flag(events, "terminalNeedsInput", &mut out.terminal_needs_input);
    flag(events, "terminalFinished", &mut out.terminal_finished);
    let plugins = &raw["plugins"];
    flag(plugins, "enabled", &mut result.plugins.enabled);
    if let Some(muted) = plugins["muted"].as_array() {
        let mut muted: Vec<String> = muted
            .iter()
            .filter_map(Value::as_str)
            .map(js_trim)
            .filter(|item| !item.is_empty())
            .map(str::to_owned)
            .collect();
        muted.sort_by(|a, b| js_cmp(a, b));
        muted.dedup();
        result.plugins.muted = muted;
    }
    result
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum AgentReason {
    Permission,
    Error,
    Finished,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum TerminalReason {
    NeedsInput,
    Finished,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum NotificationKind<'a> {
    Agent(AgentReason),
    Terminal(TerminalReason),
    Plugin(&'a str),
}

/// `shouldDeliverNotification`.
pub fn should_deliver_notification(
    prefs: &NotificationPreferences,
    target: NotificationKind,
) -> bool {
    if !prefs.enabled {
        return false;
    }
    let events = &prefs.events;
    match target {
        NotificationKind::Agent(AgentReason::Permission) => events.agent_permission,
        NotificationKind::Agent(AgentReason::Error) => events.agent_error,
        NotificationKind::Agent(AgentReason::Finished) => events.agent_finished,
        NotificationKind::Terminal(TerminalReason::NeedsInput) => events.terminal_needs_input,
        NotificationKind::Terminal(TerminalReason::Finished) => events.terminal_finished,
        NotificationKind::Plugin(id) => {
            prefs.plugins.enabled && !prefs.plugins.muted.iter().any(|muted| muted == id)
        }
    }
}

/// `isPreviewNotificationData`; `Value::Null` stands for `null` and `undefined`.
pub fn is_preview_notification_data(data: &Value) -> bool {
    matches!(data["preview"].as_str(), Some("ready" | "failed"))
        && ["serverId", "workspaceId", "scriptName"]
            .iter()
            .all(|key| data[*key].as_str().is_some_and(|s| !js_trim(s).is_empty()))
}

/// The argument of `buildPreviewNotificationPayload`.
#[derive(Debug, Clone, Default)]
pub struct PreviewNotification<'a> {
    pub server_id: &'a str,
    pub workspace_id: &'a str,
    pub script_name: &'a str,
    /// `ready` or `failed`.
    pub state: &'a str,
    pub port: Option<f64>,
    pub exit_code: Option<f64>,
}

/// `buildPreviewNotificationPayload`.
pub fn build_preview_notification_payload(input: &PreviewNotification) -> Value {
    let name = input.script_name;
    let is_default = name == "preview";
    let ready = input.state == "ready";
    let title = match (ready, is_default) {
        (true, true) => "Preview ready",
        (true, false) => "Service ready",
        (false, true) => "Preview failed",
        (false, false) => "Service failed",
    };
    let body = if ready {
        // A zero or NaN port is falsy.
        match input.port.filter(|p| *p != 0.0 && !p.is_nan()) {
            Some(port) if is_default => format!("Ready on port {}.", number_to_string(port)),
            Some(port) => format!("{name} is ready on port {}.", number_to_string(port)),
            None if is_default => "Ready to view.".to_owned(),
            None => format!("{name} is ready."),
        }
    } else {
        let detail = match input.exit_code {
            Some(code) => format!("exited with code {}", number_to_string(code)),
            None => "stopped unexpectedly".to_owned(),
        };
        if is_default {
            format!("{detail}.")
        } else {
            format!("{name} {detail}.")
        }
    };
    json!({
        "title": title,
        "body": body,
        "data": {
            "serverId": input.server_id,
            "workspaceId": input.workspace_id,
            "scriptName": name,
            "preview": input.state,
        },
    })
}

fn number(text: &str, length: usize) -> Option<i64> {
    (text.len() == length && text.bytes().all(|b| b.is_ascii_digit()))
        .then(|| text.parse().ok())
        .flatten()
}

/// `Date.parse` for the ISO 8601 form with an offset that `z.iso.datetime` admits, in
/// milliseconds since the epoch. Anything else is `None`, where JavaScript may give `NaN`.
pub fn parse_iso_millis(text: &str) -> Option<i64> {
    let (date, rest) = text.split_once('T')?;
    let (clock, offset_minutes) = if let Some(clock) = rest.strip_suffix('Z') {
        (clock, 0)
    } else {
        let at = rest.rfind(['+', '-'])?;
        let (hours, minutes) = rest[at + 1..].split_once(':')?;
        let total = number(hours, 2)? * 60 + number(minutes, 2)?;
        let sign = if rest.as_bytes()[at] == b'-' { -1 } else { 1 };
        (&rest[..at], sign * total)
    };
    let mut date = date.split('-');
    let year = number(date.next()?, 4)?;
    let month = number(date.next()?, 2)?;
    let day = number(date.next()?, 2)?;
    let (clock, fraction) = clock.split_once('.').unwrap_or((clock, ""));
    let mut clock = clock.split(':');
    let hour = number(clock.next()?, 2)?;
    let minute = number(clock.next()?, 2)?;
    let second = match clock.next() {
        Some(second) => number(second, 2)?,
        None => 0,
    };
    if !fraction.bytes().all(|b| b.is_ascii_digit()) || !(1..=12).contains(&month) {
        return None;
    }
    let millis: i64 = format!("{fraction:0<3}")[..3].parse().ok()?;
    // Days from the civil date (Howard Hinnant's algorithm), with years starting in March.
    let y = if month <= 2 { year - 1 } else { year };
    let era = y.div_euclid(400);
    let yoe = y - era * 400;
    let doy = (153 * ((month + 9) % 12) + 2) / 5 + day - 1;
    let days = era * 146_097 + yoe * 365 + yoe / 4 - yoe / 100 + doy - 719_468;
    let seconds = days * 86_400 + hour * 3_600 + (minute - offset_minutes) * 60 + second;
    Some(seconds * 1_000 + millis)
}

/// `isManagedVoiceDailyCurrent`, with `now` in milliseconds since the epoch.
pub fn is_managed_voice_daily_current(value: &Value, now: i64) -> bool {
    let at = |key: &str| value[key].as_str().and_then(parse_iso_millis);
    let (Some(expires), Some(reset)) = (at("expiresAt"), at("resetAt")) else {
        return false;
    };
    expires > now && expires <= now + 120_000 && reset > now && reset <= now + 86_400_000
}
