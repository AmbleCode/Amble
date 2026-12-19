//! Counterpart of `preview_idle` tests.

use amble_protocol::generated::preview_idle::PREVIEW_IDLE_SETTINGS_SCHEMA as SETTINGS;
use amble_protocol::logic::devices::connect::preview::{
    preview_idle_timeout_ms, PreviewIdleSettings, DEFAULT_PREVIEW_IDLE_SETTINGS,
    PREVIEW_IDLE_MINUTES,
};
use serde_json::json;

use crate::client_preview::{parsed, rejects};

#[test]
fn matches_the_requested_duration_menu_and_preserves_route_defaults() {
    assert_eq!(
        PREVIEW_IDLE_MINUTES,
        [5, 10, 15, 20, 25, 30, 45, 60, 120, 180, 240, 300, 0]
    );
    assert_eq!(
        DEFAULT_PREVIEW_IDLE_SETTINGS,
        PreviewIdleSettings {
            local_minutes: 120,
            relay_minutes: 30
        }
    );
    let timeout = |route| preview_idle_timeout_ms(route, DEFAULT_PREVIEW_IDLE_SETTINGS);
    assert_eq!(timeout(Some("local")), Some(7_200_000));
    assert_eq!(timeout(Some("relay")), Some(1_800_000));
    assert_eq!(timeout(None), Some(7_200_000));
}

#[test]
fn accepts_every_menu_duration_for_either_route() {
    for minutes in PREVIEW_IDLE_MINUTES {
        let value = parsed(
            &SETTINGS,
            &json!({ "localMinutes": minutes, "relayMinutes": minutes }),
        );
        let settings = PreviewIdleSettings {
            local_minutes: value["localMinutes"].as_u64().unwrap(),
            relay_minutes: value["relayMinutes"].as_u64().unwrap(),
        };
        let expected = (minutes != 0).then(|| minutes * 60_000);
        assert_eq!(preview_idle_timeout_ms(Some("local"), settings), expected);
        assert_eq!(preview_idle_timeout_ms(Some("relay"), settings), expected);
    }
}

#[test]
fn rejects_unsupported_duration() {
    // JSON cannot carry Infinity: `json!` turns that row into null, which the table has anyway.
    for minutes in [
        json!(-1),
        json!(1),
        json!(35),
        json!(301),
        json!(1.5),
        json!(f64::INFINITY),
        json!("120"),
        json!(null),
    ] {
        rejects(
            &SETTINGS,
            &json!({ "localMinutes": minutes, "relayMinutes": 30 }),
        );
    }
}
