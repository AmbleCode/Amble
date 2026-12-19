use amble_protocol::logic::accounts::is_timeline_turn_trigger;

#[test]
fn a_delivered_prompt_starts_a_turn() {
    for name in [
        "heartbeat",
        "agent_message",
        "agent_finished",
        "agent_errored",
        "agent_needs_permission",
        "agent_closed",
    ] {
        assert!(is_timeline_turn_trigger("tool_call", Some(name)), "{name}");
    }
}

#[test]
fn an_ordinary_tool_call_stays_inside_its_turn() {
    assert!(!is_timeline_turn_trigger("tool_call", Some("Bash")));
    assert!(is_timeline_turn_trigger("user_message", None));
}
