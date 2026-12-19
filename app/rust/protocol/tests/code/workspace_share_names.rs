//! `src/workspace-share-names.test.ts`.
// Copied from bendavid/paseo-collab bc58ca1bdd, test/guest-name.test.ts.
// MIT License, Copyright (c) 2026 Josh Bendavid.
// Modified for Amble: ported to Rust.

use amble_protocol::logic::code::workspace_share::{normalize_guest_name, unique_guest_name};

/// TS: strips control characters, collapses whitespace, and caps the length
#[test]
fn normalizes_guest_names() {
    assert_eq!(
        normalize_guest_name("  Ada\u{7}   Lovelace\n "),
        "Ada Lovelace"
    );
    assert_eq!(normalize_guest_name(" \t "), "");
    assert_eq!(normalize_guest_name(&"x".repeat(100)).chars().count(), 40);
}

/// TS: numbers a name another guest holds, and never hands out a label the app uses
#[test]
fn numbers_a_held_name() {
    let long = "y".repeat(40);
    for (requested, taken, expected) in [
        ("Alice", vec!["Bob"], "Alice"),
        ("alice", vec!["Alice"], "alice 2"),
        ("Alice", vec!["Alice", "alice 2"], "Alice 3"),
        ("Host", vec![], "Host 2"),
        ("YOU", vec![], "YOU 2"),
        ("Owner", vec![], "Owner 2"),
        ("agent", vec![], "agent 2"),
    ] {
        assert_eq!(unique_guest_name(requested, &taken), expected);
    }
    assert_eq!(unique_guest_name(&long, &[&long]).chars().count(), 40);
}
