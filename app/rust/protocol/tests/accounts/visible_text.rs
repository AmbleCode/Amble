use amble_protocol::logic::accounts::hide_product_codes;

#[test]
fn shows_each_coded_message_without_its_code() {
    for (input, expected) in [
        (
            "LYRE_ROUTING_SWITCH_FAILED: Could not switch.",
            "Could not switch.",
        ),
        (
            "LYRE_ROUTING_MOVED: Continuing on Key 3.",
            "Continuing on Key 3.",
        ),
        (
            "Error: LYRE_FILES_TOO_LARGE: Select a smaller file.",
            "Error: Select a smaller file.",
        ),
        (
            "[System Error] LYRE_PENDING_INPUT_RESPONSE_FAILED: Failed.",
            "[System Error] Failed.",
        ),
        ("LYRE_A: LYRE_B: Text.", "Text."),
        ("First line\nPASEO_X: second.", "First line\nsecond."),
        (
            "LYRE_ROUTING_STORAGE_INVALID",
            "Something went wrong. Try again.",
        ),
    ] {
        assert_eq!(hide_product_codes(input), expected, "{input}");
    }
}

#[test]
fn leaves_other_text_alone() {
    for text in [
        "Set LYRE_OWNER_LAN_PORT to a free port.",
        "AGENT_KEY_FAILOVER_NO_KEY: No key.",
        "Saved in /home/sam/Paseo/notes.",
    ] {
        assert_eq!(hide_product_codes(text), text);
    }
}
