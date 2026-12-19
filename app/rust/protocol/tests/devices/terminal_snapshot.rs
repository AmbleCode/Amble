//! Counterpart of `terminal-snapshot.test.ts`.

use amble_protocol::generated::messages::TERMINAL_STATE_SCHEMA;
use amble_protocol::logic::devices::transport::snapshot::render_terminal_snapshot_to_ansi;
use serde_json::{json, Value};

fn render(state: Value) -> String {
    render_terminal_snapshot_to_ansi(&TERMINAL_STATE_SCHEMA.parse(&state).unwrap())
}

fn cells(text: &str) -> Value {
    text.chars()
        .map(|c| json!({ "char": c.to_string() }))
        .collect()
}

#[test]
fn renders_soft_wrapped_rows_as_one_contiguous_logical_line_when_wrap_flags_are_present() {
    let ansi = render(json!({
        "rows": 2,
        "cols": 10,
        "scrollback": [],
        "scrollbackWrapped": [],
        "grid": [cells("ABCDEFGHIJ"), cells("KLMNOP")],
        "gridWrapped": [true, false],
        "cursor": { "row": 1, "col": 6 },
    }));
    assert!(ansi.contains("ABCDEFGHIJKLMNOP"));
    assert!(!ansi.contains("[?7l"));
}

#[test]
fn falls_back_to_verbatim_per_row_replay_when_wrap_flags_are_absent() {
    let ansi = render(json!({
        "rows": 2,
        "cols": 10,
        "scrollback": [],
        "grid": [cells("ABCDEFGHIJ"), cells("KLMNOP")],
        "cursor": { "row": 1, "col": 6 },
    }));
    assert!(ansi.contains("[?7l"));
    assert!(ansi.contains("ABCDEFGHIJ\r\nKLMNOP"));
}

#[test]
fn skips_wide_char_continuation_cells_so_the_glyph_keeps_its_two_columns() {
    let ansi = render(json!({
        "rows": 1,
        "cols": 10,
        "scrollback": [],
        "grid": [[
            { "char": "통" }, { "char": "" }, { "char": "합" }, { "char": "" }, { "char": "!" }
        ]],
        "cursor": { "row": 0, "col": 5 },
    }));
    assert!(ansi.contains("통합!"));
}

#[test]
fn replays_snapshots_from_an_old_daemon_verbatim_including_its_continuation_spaces() {
    let ansi = render(json!({
        "rows": 1,
        "cols": 10,
        "scrollback": [],
        "grid": [cells("통 합 !")],
        "cursor": { "row": 0, "col": 6 },
    }));
    assert!(ansi.contains("통 합 !"));
}
