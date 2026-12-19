//! `src/file-media.test.ts`.

use amble_protocol::generated::file_download::FILE_DOWNLOAD_COMMAND_SCHEMA as COMMAND;
use amble_protocol::logic::code::file_media::file_media_response;
use serde_json::{json, Value};

use crate::file_download::DOWNLOAD_CHUNK_BYTES;
use crate::support::*;

/// TS: media range commands remain bounded and legacy download commands keep their shape
#[test]
fn media_range_commands_stay_bounded() {
    let open = json!({ "action": "open", "token": "token" });
    assert_unchanged(&COMMAND, &open);
    assert_eq!(
        parsed(&COMMAND, &with(&open, json!({ "media": true })))["action"],
        "open"
    );
    // JSON has no Infinity; the next case stands for it with a number past any finite length.
    for length in [
        json!(-1),
        json!(0.5),
        json!(DOWNLOAD_CHUNK_BYTES + 1),
        Value::from(f64::MAX),
    ] {
        assert_rejects(
            &COMMAND,
            &json!({ "action": "read", "transferId": "id", "offset": 0, "length": length }),
        );
    }
}

/// TS: answers %s
#[test]
fn answers_ranges() {
    for (range, status, start, length, content_range) in [
        (None, 200, 0, 100, None),
        (Some("bytes=10-19"), 206, 10, 10, Some("bytes 10-19/100")),
        (Some("bytes=90-"), 206, 90, 10, Some("bytes 90-99/100")),
        (Some("bytes=90-200"), 206, 90, 10, Some("bytes 90-99/100")),
        (Some("bytes=-10"), 206, 90, 10, Some("bytes 90-99/100")),
        (Some("bytes=-200"), 206, 0, 100, Some("bytes 0-99/100")),
    ] {
        let response = file_media_response(100, range).unwrap();
        assert_eq!(
            (
                response.status,
                response.start,
                response.length,
                response.content_range.as_deref(),
            ),
            (status, start, length, content_range),
            "{range:?}"
        );
    }
}

/// TS: rejects %s
#[test]
fn rejects_ranges() {
    for range in [
        "bytes=-0",
        "bytes=100-",
        "bytes=5-3",
        "bytes=-",
        "bytes=0-1,4-5",
        "bytes=1.5-",
        "bytes=9007199254740992-",
        "bad",
    ] {
        let response = file_media_response(100, Some(range)).unwrap();
        assert_eq!(
            (
                response.status,
                response.length,
                response.content_range.as_deref()
            ),
            (416, 0, Some("bytes */100")),
            "{range}"
        );
    }
}

/// TS: empty files answer no range and reject a requested range
#[test]
fn empty_files_reject_a_requested_range() {
    let response = file_media_response(0, None).unwrap();
    assert_eq!((response.status, response.length), (200, 0));
    assert_eq!(
        file_media_response(0, Some("bytes=0-")).unwrap().status,
        416
    );
}
