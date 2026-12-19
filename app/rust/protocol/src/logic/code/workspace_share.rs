//! `src/workspace-share-names.ts` and `src/workspace-share-timeline.ts`.
//!
//! Ported by Amble from bendavid/paseo-collab bc58ca1bdd (shared/guest-name.ts and
//! shared/timeline-fold.ts). MIT License, Copyright (c) 2026 Josh Bendavid.

use std::collections::{HashMap, HashSet};

use serde_json::Value;

use super::js::{is_space, trim};

/// Longest guest name, in UTF-16 units.
pub const MAX_GUEST_NAME_LENGTH: usize = 40;

/// Labels the page gives prompts that are not another guest's.
const RESERVED_NAMES: [&str; 4] = ["host", "you", "owner", "agent"];

/// `slice(0, length)` in UTF-16 units, without splitting a character.
fn take_utf16(text: &str, length: usize) -> &str {
    let mut units = 0;
    let end = text.char_indices().find(|(_, c)| {
        units += c.len_utf16();
        units > length
    });
    end.map_or(text, |(at, _)| &text[..at])
}

/// Strips control characters and collapses whitespace. Empty keeps the current name.
pub fn normalize_guest_name(name: &str) -> String {
    let printable: String = name
        .chars()
        .filter(|c| !matches!(c, '\0'..='\u{1f}' | '\u{7f}'))
        .collect();
    let collapsed: Vec<_> = printable
        .split(is_space)
        .filter(|word| !word.is_empty())
        .collect();
    trim(take_utf16(&collapsed.join(" "), MAX_GUEST_NAME_LENGTH)).to_owned()
}

/// The requested name, or the first free numbered variant when it is taken.
pub fn unique_guest_name(requested: &str, taken: &[&str]) -> String {
    let used: HashSet<_> = taken.iter().map(|name| name.to_lowercase()).collect();
    let is_free = |name: &str| {
        let lower = name.to_lowercase();
        !used.contains(&lower) && !RESERVED_NAMES.contains(&lower.as_str())
    };
    if is_free(requested) {
        return requested.to_owned();
    }
    let mut suffix = 2_usize;
    loop {
        let number = suffix.to_string();
        let room = MAX_GUEST_NAME_LENGTH - number.len() - 1;
        let candidate = format!("{} {number}", take_utf16(requested, room));
        if is_free(&candidate) {
            return candidate;
        }
        suffix += 1;
    }
}

/// The map an item is replaced through: tool calls by `callId`, prompts by `messageId`.
fn identity(item: &Value) -> Option<(bool, &str)> {
    match item["type"].as_str()? {
        "tool" => Some((true, item["callId"].as_str()?)),
        "user_message" => {
            let id = item["messageId"].as_str().filter(|id| !id.is_empty())?;
            Some((false, id))
        }
        _ => None,
    }
}

/// Joins a streamed reply or reasoning chunk onto the previous one.
fn join_text(last: Option<&mut Value>, item: &Value) -> bool {
    let streamed = item["type"] == "assistant_message" || item["type"] == "reasoning";
    let Some(last) = last.filter(|last| streamed && last["type"] == item["type"]) else {
        return false;
    };
    let text = [&last["text"], &item["text"]]
        .map(|part| part.as_str().unwrap_or_default())
        .concat();
    last["text"] = text.into();
    true
}

/// Folds one live item into the guest's timeline.
pub fn apply_item(items: &[Value], item: &Value) -> Vec<Value> {
    let mut next = items.to_vec();
    if join_text(next.last_mut(), item) {
        return next;
    }
    let existing =
        identity(item).and_then(|id| next.iter().position(|row| identity(row) == Some(id)));
    match existing {
        Some(index) => next[index] = item.clone(),
        None => next.push(item.clone()),
    }
    next
}

/// Folds a whole list at once, for history read in pages.
pub fn fold_items(items: &[Value]) -> Vec<Value> {
    let mut folded: Vec<Value> = Vec::new();
    let mut index = HashMap::new();
    for item in items {
        if join_text(folded.last_mut(), item) {
            continue;
        }
        let id = identity(item);
        match id.and_then(|id| index.get(&id).copied()) {
            Some(at) => folded[at] = item.clone(),
            None => {
                if let Some(id) = id {
                    index.insert(id, folded.len());
                }
                folded.push(item.clone());
            }
        }
    }
    folded
}
