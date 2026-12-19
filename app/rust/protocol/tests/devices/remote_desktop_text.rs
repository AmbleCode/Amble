//! Counterpart of `remote_desktop_text` tests.

use amble_protocol::generated::remote_desktop::{
    STREAM_HOST_CAPABILITIES_SCHEMA as CAPABILITIES, STREAM_INPUT_EVENT_SCHEMA as EVENT,
};
use amble_protocol::logic::devices::connect::remote::{
    normalize_stream_text as normalize, normalize_stream_text_units as normalize_units,
};
use serde_json::json;

use crate::client_preview::{parsed, rejects};

#[test]
fn preserves_complete_unicode_and_canonicalizes_only_newlines() {
    let unicode = "A!?中한😀e\u{301}👨\u{200d}👩\u{200d}👧\u{200d}👦";
    assert_eq!(normalize(&json!(unicode)).as_deref(), Some(unicode));
    assert_eq!(
        normalize(&json!("x\r\ny\rz\n")).as_deref(),
        Some("x\ny\nz\n")
    );
}

#[test]
fn validates_the_entire_bounded_text_before_it_can_be_injected() {
    let units = |text: &str| text.encode_utf16().collect::<Vec<u16>>();
    // Lone surrogates only exist as UTF-16 units.
    for invalid in [
        units(""),
        units("x\0y"),
        units("x\ty"),
        vec![0xd800],
        vec![0xdc00],
        vec![u16::from(b'x'), 0xd800, u16::from(b'y')],
        units(&"x".repeat(257)),
        units(&"😀".repeat(129)),
    ] {
        assert_eq!(normalize_units(&invalid), None, "{invalid:?}");
    }
    let longest = "😀".repeat(128);
    assert_eq!(normalize(&json!(longest)), Some(longest.clone()));
    rejects(
        &EVENT,
        &json!({ "kind": "text", "text": "valid", "down": true }),
    );
}

#[test]
fn legacy_key_events_and_capabilities_remain_valid_and_missing_text_support_stays_absent() {
    let event = json!({ "kind": "key", "key": "a", "down": true });
    assert_eq!(parsed(&EVENT, &event), event);
    let capabilities = parsed(&CAPABILITIES, &json!({ "encoders": ["software"] }));
    assert!(capabilities.get("textInput").is_none());
}
