use amble_protocol::generated::account_list_sync::*;
use amble_protocol::logic::accounts::{account_list_entry_key, ACCOUNT_LIST_SYNC_MAX_BYTES};
use serde_json::{json, Map, Value};

use crate::{accepts, is_accepted, rejects, with};

fn chat() -> Value {
    json!({
        "kind": "chat",
        "workspaceKey": "host:workspace",
        "agentId": "agent",
        "open": true,
        "hidden": false,
        "pinned": false,
    })
}

fn keyed(values: impl IntoIterator<Item = Value>) -> Value {
    Value::Object(
        values
            .into_iter()
            .map(|value| (account_list_entry_key(&value), value))
            .collect::<Map<_, _>>(),
    )
}

fn bytes(entries: &Value) -> usize {
    entries.to_string().len()
}

#[test]
fn accepts_bounded_presentation_state_with_canonical_identities() {
    accepts(
        &ACCOUNT_LIST_SYNC_REQUEST_SCHEMA,
        json!({
            "userId": "11111111-1111-4111-8111-111111111111",
            "changes": keyed([chat()]),
        }),
    );
}

#[test]
fn rejects_malformed_extra_content_and_oversized_records() {
    let key = account_list_entry_key(&chat());
    let too_many = keyed((0..2049).map(|i| with(&chat(), json!({ "agentId": i.to_string() }))));
    for entries in [
        json!({ "arbitrary": chat() }),
        json!({ (key.clone()): with(&chat(), json!({ "content": "private" })) }),
        json!({ (key): with(&chat(), json!({ "open": "true" })) }),
        too_many,
    ] {
        rejects(&ACCOUNT_LIST_ENTRIES_SCHEMA, entries);
    }
}

/// Shortest possible identifiers, so the 2,048-entry count bound binds before bytes.
fn closed_chats(count: usize, agent_id: impl Fn(usize) -> String) -> Value {
    keyed((0..count).map(|index| {
        with(
            &chat(),
            json!({
                "workspaceKey": "w",
                "agentId": agent_id(index),
                "open": false,
                "hidden": true,
                "pinned": false,
            }),
        )
    }))
}

fn short(index: usize) -> String {
    index.to_string()
}

/// The largest count of `agent_id` chats the schema accepts, found by bisection where the
/// TypeScript test counts up one at a time.
fn last_accepted(agent_id: impl Fn(usize) -> String + Copy) -> usize {
    let (mut low, mut high) = (1_usize, 2048_usize);
    while low < high {
        let middle = (low + high).div_ceil(2);
        if is_accepted(&ACCOUNT_LIST_ENTRIES_SCHEMA, closed_chats(middle, agent_id)) {
            low = middle;
        } else {
            high = middle - 1;
        }
    }
    low
}

#[test]
fn closed_chat_history_that_used_to_over_refuse_is_accepted_at_the_old_rejection_count() {
    let entries = closed_chats(1529, short);
    assert!(bytes(&entries) <= ACCOUNT_LIST_SYNC_MAX_BYTES);
    accepts(&ACCOUNT_LIST_ENTRIES_SCHEMA, entries);
}

#[test]
fn the_byte_budget_rejects_exactly_where_the_client_measure_crosses_it() {
    let wide = |index: usize| format!("{index:06}{}", "x".repeat(180));
    let accepted = last_accepted(wide);
    assert!(accepted < 2048);
    accepts(&ACCOUNT_LIST_ENTRIES_SCHEMA, closed_chats(accepted, wide));
    assert!(bytes(&closed_chats(accepted, wide)) <= ACCOUNT_LIST_SYNC_MAX_BYTES);
    rejects(
        &ACCOUNT_LIST_ENTRIES_SCHEMA,
        closed_chats(accepted + 1, wide),
    );
    assert!(bytes(&closed_chats(accepted + 1, wide)) > ACCOUNT_LIST_SYNC_MAX_BYTES);
}

#[test]
fn the_entry_count_bound_still_applies_independently_of_the_byte_budget() {
    accepts(&ACCOUNT_LIST_ENTRIES_SCHEMA, closed_chats(2048, short));
    rejects(&ACCOUNT_LIST_ENTRIES_SCHEMA, closed_chats(2049, short));
}

#[test]
fn multi_byte_identifiers_are_measured_in_utf_8_bytes_not_characters() {
    let unicode = |index: usize| format!("{index:04}{}", "🙂".repeat(40));
    let accepted = last_accepted(unicode);
    let fits = closed_chats(accepted, unicode);
    let over = closed_chats(accepted + 1, unicode);
    assert!(bytes(&fits) <= ACCOUNT_LIST_SYNC_MAX_BYTES);
    // `String(fits)` in TypeScript is "[object Object]", far below the budget; the character
    // count of the JSON is what the assertion is after.
    assert!(fits.to_string().chars().count() < ACCOUNT_LIST_SYNC_MAX_BYTES);
    assert!(bytes(&over) > ACCOUNT_LIST_SYNC_MAX_BYTES);
}

#[test]
fn identifiers_containing_quotes_and_backslashes_stay_valid() {
    let escaped = with(&chat(), json!({ "agentId": "a\"b\\c" }));
    accepts(&ACCOUNT_LIST_ENTRIES_SCHEMA, keyed([escaped]));
}
