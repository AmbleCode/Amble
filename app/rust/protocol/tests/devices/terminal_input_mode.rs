//! Counterpart of `terminal-input-mode.test.ts`.

use amble_protocol::logic::devices::transport::input_mode::{
    TerminalInputModeState, TerminalInputModeTracker,
};

fn state(flags: f64, win32: bool, cursor: bool, paste: bool) -> TerminalInputModeState {
    TerminalInputModeState {
        kitty_keyboard_flags: flags,
        win32_input_mode: win32,
        application_cursor_keys: Some(cursor),
        bracketed_paste: Some(paste),
    }
}

#[test]
fn activates_from_a_pushed_kitty_keyboard_mode_and_builds_a_replay_preamble() {
    let mut tracker = TerminalInputModeTracker::new();
    assert!(tracker.feed("\x1b[>7u").changed);
    assert!(tracker.supports_modified_enter());
    assert_eq!(tracker.kitty_keyboard_flags(), 7.0);
    assert_eq!(tracker.preamble(), "\x1b[=7;1u");
}

#[test]
fn tracks_split_terminal_output_chunks() {
    let mut tracker = TerminalInputModeTracker::new();
    tracker.feed("\x1b[>");
    let result = tracker.feed("1u");
    assert!(result.changed);
    assert_eq!(tracker.kitty_keyboard_flags(), 1.0);
}

#[test]
fn restores_pushed_kitty_keyboard_modes_when_the_foreground_program_pops_them() {
    let mut tracker = TerminalInputModeTracker::new();
    tracker.feed("\x1b[>1u");
    tracker.feed("\x1b[>7u");
    assert_eq!(tracker.kitty_keyboard_flags(), 7.0);

    assert!(tracker.feed("\x1b[<u").changed);
    assert_eq!(tracker.kitty_keyboard_flags(), 1.0);

    assert!(tracker.feed("\x1b[<u").changed);
    assert!(!tracker.supports_modified_enter());
}

#[test]
fn answers_kitty_keyboard_mode_queries_with_the_current_flags() {
    let mut tracker = TerminalInputModeTracker::new();
    tracker.feed("\x1b[=3;1u");
    assert_eq!(tracker.feed("\x1b[?u").responses, ["\x1b[?3u"]);
}

#[test]
fn tracks_conpty_win32_input_mode_and_replays_it_after_snapshots() {
    let mut tracker = TerminalInputModeTracker::new();
    assert!(tracker.feed("\x1b[?9001h").changed);
    assert_eq!(tracker.state(), state(0.0, true, false, false));
    assert!(tracker.supports_modified_enter());
    assert_eq!(tracker.preamble(), "\x1b[?9001h");

    assert!(tracker.feed("\x1b[?9001l").changed);
    assert!(!tracker.supports_modified_enter());
}

#[test]
fn keeps_kitty_and_win32_input_modes_independent() {
    let mut tracker = TerminalInputModeTracker::new();
    tracker.feed("\x1b[>7u\x1b[?9001h");
    assert_eq!(tracker.state(), state(7.0, true, false, false));
    assert_eq!(tracker.preamble(), "\x1b[=7;1u\x1b[?9001h");
}

#[test]
fn tracks_application_cursor_keys_mode_independently() {
    let mut tracker = TerminalInputModeTracker::new();
    assert!(tracker.feed("\x1b[?1h").changed);
    assert_eq!(tracker.state(), state(0.0, false, true, false));
    assert_eq!(tracker.preamble(), "\x1b[?1h");

    assert!(tracker.feed("\x1b[?1l").changed);
    assert_eq!(tracker.state(), state(0.0, false, false, false));
}

#[test]
fn tracks_bracketed_paste_mode_independently() {
    let mut tracker = TerminalInputModeTracker::new();
    assert!(tracker.feed("\x1b[?2004h").changed);
    assert_eq!(tracker.state(), state(0.0, false, false, true));
    assert_eq!(tracker.preamble(), "\x1b[?2004h");

    assert!(tracker.feed("\x1b[?2004l").changed);
    assert_eq!(tracker.state(), state(0.0, false, false, false));
    assert_eq!(tracker.preamble(), "");
}

#[test]
fn ignores_encoded_key_input_sequences() {
    let mut tracker = TerminalInputModeTracker::new();
    tracker.feed("\x1b[13;2u");
    assert!(!tracker.supports_modified_enter());
}
