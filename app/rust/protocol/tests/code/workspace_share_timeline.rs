//! `src/workspace-share-timeline.test.ts`.
// Copied from bendavid/paseo-collab bc58ca1bdd, test/timeline.test.ts and test/history.test.ts.
// MIT License, Copyright (c) 2026 Josh Bendavid.
// Modified for Amble: only the folding tests, ported to Rust.

use amble_protocol::logic::code::workspace_share::{apply_item, fold_items};
use serde_json::{json, Value};

fn tool(status: &str) -> Value {
    json!({
        "type": "tool", "callId": "c1", "name": "Bash", "status": status, "summary": "npm test",
        "detail": { "kind": "shell", "command": "npm test" },
    })
}

fn user(text: &str) -> Value {
    json!({ "type": "user_message", "text": text })
}

fn assistant(text: &str) -> Value {
    json!({ "type": "assistant_message", "text": text })
}

/// TS: joins streamed assistant text and replaces a tool call's earlier state
#[test]
fn joins_streamed_text_and_replaces_tool_state() {
    let items = [
        user("Fix it"),
        assistant("Look"),
        assistant("ing"),
        tool("running"),
        assistant("Done"),
        tool("completed"),
    ]
    .iter()
    .fold(Vec::new(), |items, item| apply_item(&items, item));
    assert_eq!(
        items,
        [
            user("Fix it"),
            assistant("Looking"),
            tool("completed"),
            assistant("Done"),
        ]
    );
}

/// TS: joins a reply or tool call that a page boundary split
#[test]
fn joins_what_a_page_boundary_split() {
    let reasoning = json!({ "type": "reasoning", "text": "a" });
    assert_eq!(
        fold_items(&[
            user("go"),
            assistant("Work"),
            assistant("ing"),
            tool("running"),
            reasoning.clone(),
            tool("completed"),
        ]),
        [
            user("go"),
            assistant("Working"),
            tool("completed"),
            reasoning
        ]
    );
}
