//! Counterpart of `binary-frames/plugin.test.ts`.

use amble_protocol::logic::devices::transport::frames::*;

#[test]
fn uses_the_reserved_plugin_opcode_range() {
    let terminal = TerminalStreamOpcode::ALL.map(|opcode| opcode as u8);
    for opcode in PLUGIN_FRAME_OPCODES {
        assert!(opcode >= 0x20);
        assert!(opcode <= 0x2f);
        assert!(!terminal.contains(&opcode));
        assert!(!FILE_TRANSFER_OPCODES.contains(&opcode));
    }
}

#[test]
fn frames_a_subscription_event_as_opcode_id_length_id_and_the_untouched_payload() {
    let payload = [9, 8, 7];
    let frame = encode_plugin_event_frame("sub-1", &payload).unwrap();
    let mut expected = vec![0x20, 5];
    expected.extend_from_slice(b"sub-1");
    expected.extend_from_slice(&[9, 8, 7]);
    assert_eq!(frame, expected);
    assert_eq!(
        decode_binary_frame(&frame),
        Ok(Some(BinaryFrame::Plugin(PluginFrame::Event {
            subscription_id: "sub-1".into(),
            payload: &payload,
        })))
    );
}

#[test]
fn decodes_payloads_as_views_into_the_received_buffer() {
    let frame = encode_plugin_output_frame("req-1", &[1, 2, 3, 4]).unwrap();
    let Some(PluginFrame::Output {
        request_id,
        payload,
    }) = decode_plugin_frame(&frame)
    else {
        panic!("Expected an output frame");
    };
    assert_eq!(request_id, "req-1");
    assert!(frame.as_ptr_range().contains(&payload.as_ptr()));
    assert_eq!(payload, [1, 2, 3, 4]);
}

#[test]
fn frames_an_rpc_input_with_the_plugin_and_method_in_its_header() {
    let frame = encode_plugin_input_frame("req-2", "uploads", "upload.store", &[5, 6]).unwrap();
    assert_eq!(
        decode_plugin_frame(&frame),
        Some(PluginFrame::Input {
            request_id: "req-2".into(),
            plugin_id: "uploads".into(),
            method: "upload.store".into(),
            payload: &[5, 6],
        })
    );
}

#[test]
fn rejects_truncated_frames() {
    assert_eq!(decode_plugin_frame(&[0x20]), None);
    assert_eq!(decode_plugin_frame(&[0x20, 9, 1]), None);
    assert_eq!(decode_plugin_frame(&[0x22, 1, 65, 0, 40]), None);
}

#[test]
fn accepts_json_values_and_a_top_level_uint8_array() {
    let value = PluginValue::Object(vec![(
        "a".into(),
        PluginValue::Array(vec![
            PluginValue::Number(1.0),
            PluginValue::Text("b".into()),
            PluginValue::Null,
        ]),
    )]);
    assert_eq!(assert_plugin_wire_value(&value, "event"), Ok(()));
    assert_eq!(
        assert_plugin_wire_value(&PluginValue::Bytes(&[0; 4]), "event"),
        Ok(())
    );
}

#[test]
fn rejects_bytes_that_would_not_fit_in_one_frame_with_the_largest_header() {
    let bytes = vec![0; MAX_PLUGIN_PAYLOAD_BYTES + 1];
    assert_eq!(
        assert_plugin_wire_value(&PluginValue::Bytes(&bytes[1..]), "event"),
        Ok(())
    );
    let error = assert_plugin_wire_value(&PluginValue::Bytes(&bytes), "event").unwrap_err();
    assert_eq!(
        error,
        PluginValueError::Range(format!(
            "event is {} bytes; one value carries at most {MAX_PLUGIN_PAYLOAD_BYTES} bytes",
            MAX_PLUGIN_PAYLOAD_BYTES + 1
        ))
    );
    let frame =
        encode_plugin_input_frame(&"r".repeat(255), "p", &"m".repeat(0xffff - 30), &bytes[1..])
            .unwrap();
    assert!(frame.len() <= MAX_ROUTED_PAYLOAD_BYTES);
}

#[test]
fn rejects_bytes_nested_in_a_value_and_names_the_rule_and_the_path() {
    let value = PluginValue::Object(vec![(
        "frames".into(),
        PluginValue::Array(vec![PluginValue::Object(vec![(
            "data".into(),
            PluginValue::Bytes(&[0]),
        )])]),
    )]);
    assert_eq!(
        assert_plugin_wire_value(&value, "event"),
        Err(PluginValueError::Type(
            "event.frames[0].data is a Uint8Array. Bytes cross the wire only as the whole value: send the Uint8Array itself, or encode it into the value.".into()
        ))
    );
}
