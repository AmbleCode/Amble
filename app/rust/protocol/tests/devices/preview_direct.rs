//! Counterpart of `preview_direct` tests.

use amble_protocol::logic::devices::connect::preview::{Frame, PreviewDirectFrames, Side};

fn frames(nonce: &str, side: Side) -> PreviewDirectFrames {
    PreviewDirectFrames::new(&nonce.repeat(32), side).expect("valid nonce")
}

#[test]
fn fresh_connection_direction_and_exact_sequence_are_authenticated_before_dispatch() {
    let mut client = frames("ab", Side::Client);
    let mut server = frames("ab", Side::Server);
    let text = |value: &str| Frame::Text(value.into());
    let first = Frame::Binary(client.encode(&text("request")).unwrap());
    assert_eq!(server.decode(&first), Ok(text("request")));
    assert!(server.decode(&first).is_err());
    assert!(frames("cd", Side::Server).decode(&first).is_err());
    let reply = Frame::Binary(server.encode(&text("response")).unwrap());
    assert_eq!(client.decode(&reply), Ok(text("response")));
    assert!(frames("ab", Side::Server).decode(&reply).is_err());
    let bytes = Frame::Binary(vec![1, 2, 3]);
    let sequence_two = Frame::Binary(client.encode(&bytes).unwrap());
    assert!(frames("ab", Side::Server).decode(&sequence_two).is_err());
    assert_eq!(server.decode(&sequence_two), Ok(bytes));
}

#[test]
fn unknown_or_malformed_framing_and_oversized_payloads_fail_closed() {
    let mut client = frames("ab", Side::Client);
    assert!(client.encode(&Frame::Binary(vec![0; 65537])).is_err());
    for data in [
        Frame::Text("plaintext".into()),
        Frame::Binary(Vec::new()),
        Frame::Binary(vec![0; 70000]),
    ] {
        assert!(client.decode(&data).is_err());
    }
    assert!(PreviewDirectFrames::new("bad", Side::Client).is_err());
}
