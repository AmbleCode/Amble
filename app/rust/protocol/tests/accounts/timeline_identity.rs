use amble_protocol::logic::accounts::timeline_item_identity;
use serde_json::json;

#[test]
fn uses_tool_call_ids_and_plugin_scoped_ids() {
    assert_eq!(
        timeline_item_identity(&json!({
            "type": "tool_call",
            "callId": "call-1",
            "name": "read",
            "detail": { "type": "unknown", "input": null, "output": null },
            "status": "running",
            "error": null,
        })),
        Some("call-1".to_owned())
    );
    assert_eq!(
        timeline_item_identity(&json!({
            "type": "plugin",
            "id": "row-1",
            "pluginId": "review",
            "kind": "review",
            "version": 1,
            "data": {},
        })),
        Some("review/row-1".to_owned())
    );
    assert_eq!(
        timeline_item_identity(&json!({ "type": "reasoning", "text": "hi" })),
        None
    );
}
