//! Counterpart of `network-tunnel/codec.test.ts`.

use amble_protocol::logic::devices::transport::tunnel::{
    decode_network_tunnel_frame as decode, encode_network_tunnel_frame as encode,
    NetworkTunnelCloseReason as Reason, NetworkTunnelFrame as Frame,
    NetworkTunnelFrameType as Type, *,
};

#[test]
fn exposes_expected_protocol_constants() {
    assert_eq!(NETWORK_TUNNEL_PROTOCOL_VERSION, 1);
    assert_eq!(NETWORK_TUNNEL_HEADER_BYTES, 16);
    assert_eq!(NETWORK_TUNNEL_MAX_DATA_PAYLOAD_BYTES, 64 * 1024);
    assert_eq!(
        NETWORK_TUNNEL_DEFAULT_INITIAL_STREAM_WINDOW_BYTES,
        512 * 1024
    );
    assert_eq!(
        NETWORK_TUNNEL_DEFAULT_INITIAL_CONNECTION_WINDOW_BYTES,
        4 * 1024 * 1024
    );
    assert_eq!(NETWORK_TUNNEL_MAX_CONCURRENT_STREAMS, 256);
}

fn open(stream_id: i64, host: &str, port: i64) -> Frame {
    Frame::Open {
        stream_id,
        host: host.into(),
        port,
        flags: None,
    }
}

fn data(stream_id: i64, data: Vec<u8>) -> Frame {
    Frame::Data {
        stream_id,
        data,
        flags: None,
    }
}

fn window_update(stream_id: i64, credit_bytes: i64) -> Frame {
    Frame::WindowUpdate {
        stream_id,
        credit_bytes,
        flags: None,
    }
}

fn half_close(stream_id: i64) -> Frame {
    Frame::HalfClose {
        stream_id,
        flags: None,
    }
}

fn close(stream_id: i64, reason: Reason, message: Option<&str>) -> Frame {
    Frame::Close {
        stream_id,
        reason: reason as i64,
        message: message.map(str::to_owned),
        flags: None,
    }
}

fn ping(payload: Option<Vec<u8>>) -> Frame {
    Frame::Ping {
        payload,
        flags: None,
    }
}

/// What decoding gives back: flags filled in, and an empty ping or pong payload.
fn normalised(mut frame: Frame) -> Frame {
    match &mut frame {
        Frame::Open { flags, .. }
        | Frame::Opened { flags, .. }
        | Frame::Data { flags, .. }
        | Frame::WindowUpdate { flags, .. }
        | Frame::HalfClose { flags, .. }
        | Frame::Close { flags, .. } => *flags = Some(flags.unwrap_or(0)),
        Frame::Ping { payload, flags } | Frame::Pong { payload, flags } => {
            *flags = Some(flags.unwrap_or(0));
            payload.get_or_insert_with(Vec::new);
        }
    }
    frame
}

fn word(bytes: &[u8], at: usize) -> u32 {
    u32::from_be_bytes(bytes[at..at + 4].try_into().unwrap())
}

#[test]
fn round_trips_every_frame_with_fixed_16_byte_header() {
    let rows = [
        (
            "Open with hostname and port",
            open(1, "localhost", 5173),
            Type::Open,
        ),
        ("Open with IPv6 literal", open(42, "::1", 80), Type::Open),
        (
            "Opened with initial window",
            Frame::Opened {
                stream_id: 7,
                initial_window_bytes: 512 * 1024,
                flags: None,
            },
            Type::Opened,
        ),
        (
            "Data with binary bytes",
            data(9, vec![0, 1, 2, 254, 255]),
            Type::Data,
        ),
        (
            "Data at exact 64 KiB max payload",
            data(10, vec![0xab; 64 * 1024]),
            Type::Data,
        ),
        ("Data with empty payload", data(11, vec![]), Type::Data),
        (
            "Stream WindowUpdate",
            window_update(3, 65536),
            Type::WindowUpdate,
        ),
        (
            "Connection WindowUpdate (streamId 0)",
            window_update(0, 1024 * 1024),
            Type::WindowUpdate,
        ),
        ("HalfClose", half_close(5), Type::HalfClose),
        (
            "Close without message",
            close(12, Reason::Normal, None),
            Type::Close,
        ),
        (
            "Close with UTF-8 message",
            close(
                13,
                Reason::PolicyDenied,
                Some("Destination blocked: metadata endpoint 🚫"),
            ),
            Type::Close,
        ),
        ("Ping without payload", ping(None), Type::Ping),
        (
            "Ping with nonce payload",
            ping(Some(vec![1, 2, 3, 4, 5, 6, 7, 8])),
            Type::Ping,
        ),
        (
            "Pong with nonce payload",
            Frame::Pong {
                payload: Some(vec![8, 7, 6, 5, 4, 3, 2, 1]),
                flags: None,
            },
            Type::Pong,
        ),
    ];
    for (name, frame, expected_type) in rows {
        let encoded = encode(&frame).unwrap();
        assert!(encoded.len() >= NETWORK_TUNNEL_HEADER_BYTES, "{name}");
        assert_eq!(encoded[0], NETWORK_TUNNEL_PROTOCOL_VERSION, "{name}");
        assert_eq!(encoded[1], expected_type as u8, "{name}");
        assert_eq!(
            i64::from(u16::from_be_bytes([encoded[2], encoded[3]])),
            frame.flags().unwrap_or(0),
            "{name}"
        );
        assert_eq!(
            word(&encoded, 8) as usize,
            encoded.len() - NETWORK_TUNNEL_HEADER_BYTES,
            "{name}"
        );
        assert_eq!(word(&encoded, 12), 0, "{name}");
        assert_eq!(decode(&encoded), Ok(normalised(frame)), "{name}");
    }
}

#[test]
fn decodes_cleanly_from_a_non_zero_byte_offset_subarray() {
    let encoded = encode(&open(99, "service.localhost", 3000)).unwrap();
    let mut padded = vec![0; encoded.len() + 10];
    padded[5..5 + encoded.len()].copy_from_slice(&encoded);
    assert_eq!(
        decode(&padded[5..5 + encoded.len()]),
        Ok(normalised(open(99, "service.localhost", 3000)))
    );
}

#[test]
fn rejects_truncated_mismatched_unknown_and_oversized_frames() {
    assert!(decode(&[0; 15]).is_err());

    let valid = encode(&half_close(1)).unwrap();

    // Unsupported version
    let mut bad_version = valid.clone();
    bad_version[0] = 2;
    assert!(decode(&bad_version).is_err());

    // Unknown frame type
    let mut bad_type = valid.clone();
    bad_type[1] = 99;
    assert!(decode(&bad_type).is_err());

    // Payload length header mismatch
    let mut bad_length = valid.clone();
    bad_length[8..12].copy_from_slice(&4_u32.to_be_bytes());
    assert!(decode(&bad_length).is_err());

    // Data payload over 64 KiB on encode
    assert!(encode(&data(1, vec![0; 64 * 1024 + 1])).is_err());

    // Data payload over 64 KiB on decode
    let mut huge = vec![0; NETWORK_TUNNEL_HEADER_BYTES + 64 * 1024 + 1];
    huge[0] = NETWORK_TUNNEL_PROTOCOL_VERSION;
    huge[1] = Type::Data as u8;
    huge[4..8].copy_from_slice(&1_u32.to_be_bytes());
    huge[8..12].copy_from_slice(&(64 * 1024 + 1_u32).to_be_bytes());
    assert!(decode(&huge).is_err());

    // Invalid streamId 0 for stream-scoped frames
    assert!(encode(&open(0, "localhost", 80)).is_err());
    assert!(encode(&data(0, vec![1])).is_err());
    assert!(encode(&half_close(0)).is_err());

    // Non-zero streamId on Ping on wire
    let mut bad_ping = encode(&ping(None)).unwrap();
    bad_ping[4..8].copy_from_slice(&5_u32.to_be_bytes());
    assert!(decode(&bad_ping).is_err());

    // Zero credit on WindowUpdate
    assert!(encode(&window_update(1, 0)).is_err());

    // Invalid port / empty host on Open
    assert!(encode(&open(1, "", 80)).is_err());
    assert!(encode(&open(1, "localhost", 0)).is_err());
    assert!(encode(&open(1, "localhost", 65536)).is_err());

    // Invalid UTF-8 in Close message
    let mut bad_close = vec![0; NETWORK_TUNNEL_HEADER_BYTES + 4];
    bad_close[0] = NETWORK_TUNNEL_PROTOCOL_VERSION;
    bad_close[1] = Type::Close as u8;
    bad_close[4..8].copy_from_slice(&1_u32.to_be_bytes());
    bad_close[8..12].copy_from_slice(&4_u32.to_be_bytes());
    bad_close[16..18].copy_from_slice(&(Reason::InternalError as u16).to_be_bytes());
    bad_close[18] = 0xff;
    bad_close[19] = 0xfe;
    assert_eq!(
        decode(&bad_close).unwrap_err().code,
        NetworkTunnelCodecErrorCode::InvalidUtf8
    );

    // Non-zero reserved bytes
    let mut bad_reserved = valid;
    bad_reserved[12..16].copy_from_slice(&1_u32.to_be_bytes());
    assert!(decode(&bad_reserved).is_err());
}

#[test]
fn handles_deterministic_malformed_fuzz_inputs_without_crashing() {
    let mut seed: u32 = 0x1234_5678;
    let mut next_byte = || {
        seed = seed.wrapping_mul(1_664_525).wrapping_add(1_013_904_223);
        (seed & 0xff) as u8
    };
    for index in 0..200 {
        let bytes: Vec<u8> = (0..index % 40).map(|_| next_byte()).collect();
        // The error type is the codec's own; only a panic could fail here.
        let _: Result<Frame, NetworkTunnelCodecError> = decode(&bytes);
    }
}
