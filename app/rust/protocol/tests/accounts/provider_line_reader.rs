use std::collections::VecDeque;
use std::io::{Error, Read};

use amble_protocol::logic::accounts::{
    parse_oversized_json_rpc_response_id, BoundedNdJsonReader, NdJsonError,
};
use serde_json::{json, Value};

/// Delivers one written chunk per read, as a process pipe does.
struct Chunks(VecDeque<Vec<u8>>);

impl Read for Chunks {
    fn read(&mut self, buffer: &mut [u8]) -> std::io::Result<usize> {
        let Some(chunk) = self.0.pop_front() else {
            return Ok(0);
        };
        buffer[..chunk.len()].copy_from_slice(&chunk);
        Ok(chunk.len())
    }
}

struct Broken;

impl Read for Broken {
    fn read(&mut self, _: &mut [u8]) -> std::io::Result<usize> {
        Err(Error::other("Premature close"))
    }
}

#[test]
fn extracts_numeric_and_string_request_ids_from_response_heads() {
    for (head, id) in [
        (r#"{"jsonrpc":"2.0","id":7,"result":"#, json!(7)),
        (r#"{"jsonrpc":"2.0","id":"req-1","error":"#, json!("req-1")),
        (r#"{"id":42,"result":"#, json!(42)),
        (r#"{"id":42,"jsonrpc":"2.0","result":"#, json!(42)),
    ] {
        assert_eq!(
            parse_oversized_json_rpc_response_id(head),
            Some(id),
            "{head}"
        );
    }
}

#[test]
fn returns_nothing_for_notifications_server_requests_and_null_ids() {
    for head in [
        r#"{"jsonrpc":"2.0","method":"session/update""#,
        r#"{"jsonrpc":"2.0","id":1,"method":"fs/read_text_file""#,
        r#"{"jsonrpc":"2.0","id":null,"error":"#,
    ] {
        assert_eq!(parse_oversized_json_rpc_response_id(head), None, "{head}");
    }
}

fn next(reader: &mut impl Iterator<Item = Result<Value, NdJsonError>>) -> Value {
    reader.next().expect("a message").expect("no error")
}

#[test]
fn decodes_split_utf8_chunks_crlf_and_a_trailing_line_without_newline() {
    let first = "{\"text\":\"é🙂\"}\r\n".as_bytes();
    let split = "{\"text\":\"é".len() + 1;
    let mut reader = BoundedNdJsonReader::new(Chunks(VecDeque::from([
        first[..split].to_vec(),
        first[split..].to_vec(),
        br#"{"tail":true}"#.to_vec(),
    ])));
    assert_eq!(next(&mut reader), json!({ "text": "é🙂" }));
    assert_eq!(next(&mut reader), json!({ "tail": true }));
    assert!(reader.next().is_none());
}

#[test]
fn synthesizes_an_error_response_for_oversized_response_lines_and_continues() {
    let long = format!(
        "{{\"jsonrpc\":\"2.0\",\"id\":3,\"result\":\"{}\"}}\n",
        "x".repeat(256)
    );
    let input = Chunks(VecDeque::from([
        long.into_bytes(),
        b"{\"jsonrpc\":\"2.0\",\"id\":4,\"result\":{\"ok\":true}}\n".to_vec(),
    ]));
    let mut reader = BoundedNdJsonReader::with_limit(input, 128);
    let failed = next(&mut reader);
    let message = failed["error"]["message"].as_str().expect("message");
    assert!(message.contains("Start a new thread or reduce the provider response size"));
    assert_eq!(
        failed,
        json!({ "jsonrpc": "2.0", "id": 3, "error": { "code": -32603, "message": message } })
    );
    assert_eq!(
        next(&mut reader),
        json!({ "jsonrpc": "2.0", "id": 4, "result": { "ok": true } })
    );
}

#[test]
fn errors_the_stream_on_oversized_non_response_lines() {
    let long = format!(
        "{{\"jsonrpc\":\"2.0\",\"method\":\"session/update\",\"params\":\"{}\"}}\n",
        "x".repeat(256)
    );
    let input = Chunks(VecDeque::from([long.into_bytes()]));
    let mut reader = BoundedNdJsonReader::with_limit(input, 128);
    assert!(matches!(reader.next(), Some(Err(NdJsonError::Limit(_)))));
    // The limit is reported once.
    assert!(reader.next().is_none());
}

#[test]
fn closes_cleanly_on_read_errors_when_closing_on_stream_limits() {
    let mut reader = BoundedNdJsonReader::new(Broken).close_on_stream_limit();
    assert!(reader.next().is_none());
    // Without the option the same failure is reported.
    assert!(matches!(
        BoundedNdJsonReader::new(Broken).next(),
        Some(Err(NdJsonError::Read(_)))
    ));
}
