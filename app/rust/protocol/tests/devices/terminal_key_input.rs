//! Counterpart of `terminal-key-input.test.ts`.

use amble_protocol::logic::devices::transport::input_mode::TerminalInputModeState;
use amble_protocol::logic::devices::transport::key_input::{
    encode_terminal_key_input as encode, TerminalKeyInput as Key,
};

fn mode(flags: f64, win32: bool, cursor: Option<bool>) -> TerminalInputModeState {
    TerminalInputModeState {
        kitty_keyboard_flags: flags,
        win32_input_mode: win32,
        application_cursor_keys: cursor,
        bracketed_paste: None,
    }
}

fn key(name: &str) -> Key<'_> {
    Key {
        key: name,
        ..Key::default()
    }
}

fn shift(name: &str) -> Key<'_> {
    Key {
        shift: true,
        ..key(name)
    }
}

fn ctrl(name: &str) -> Key<'_> {
    Key {
        ctrl: true,
        ..key(name)
    }
}

fn alt(name: &str) -> Key<'_> {
    Key {
        alt: true,
        ..key(name)
    }
}

fn meta(name: &str) -> Key<'_> {
    Key {
        meta: true,
        ..key(name)
    }
}

/// Up, down, left, right.
fn arrows(options: &TerminalInputModeState) -> [String; 4] {
    ["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight"]
        .map(|name| encode(&key(name), Some(options)))
}

#[test]
fn encodes_plain_arrows_as_csi_when_application_cursor_mode_is_inactive() {
    assert_eq!(
        arrows(&mode(0.0, false, None)),
        ["\x1b[A", "\x1b[B", "\x1b[D", "\x1b[C"]
    );
}

#[test]
fn encodes_plain_arrows_as_ss3_when_application_cursor_mode_is_active() {
    assert_eq!(
        arrows(&mode(0.0, false, Some(true))),
        ["\x1bOA", "\x1bOB", "\x1bOD", "\x1bOC"]
    );
}

#[test]
fn keeps_modified_arrows_on_csi_modifier_sequences_in_application_cursor_mode() {
    let options = mode(0.0, false, Some(true));
    let encoded = [
        shift("ArrowLeft"),
        alt("ArrowDown"),
        ctrl("ArrowRight"),
        meta("ArrowUp"),
    ]
    .map(|input| encode(&input, Some(&options)));
    assert_eq!(
        encoded,
        ["\x1b[1;2D", "\x1b[1;3B", "\x1b[1;5C", "\x1b[1;9A"]
    );
}

#[test]
fn encodes_ctrl_b_for_tmux_prefix() {
    assert_eq!(encode(&ctrl("b"), None), "\x02");
}

#[test]
fn encodes_shifted_arrow_key_modifiers() {
    assert_eq!(encode(&shift("ArrowLeft"), None), "\x1b[1;2D");
}

#[test]
fn encodes_alt_modified_printable_keys() {
    assert_eq!(encode(&alt("x"), None), "\x1bx");
}

#[test]
fn encodes_enter_and_backspace() {
    assert_eq!(encode(&key("Enter"), None), "\r");
    assert_eq!(encode(&key("Backspace"), None), "\x7f");
}

#[test]
fn keeps_modified_enter_as_carriage_return_before_enhanced_input_mode_is_active() {
    assert_eq!(encode(&shift("Enter"), None), "\r");
}

#[test]
fn encodes_enter_with_modifiers_using_csi_u_after_kitty_keyboard_mode_is_active() {
    let options = mode(7.0, false, None);
    let options = Some(&options);
    assert_eq!(encode(&shift("Enter"), options), "\x1b[13;2u");
    assert_eq!(encode(&ctrl("Enter"), options), "\x1b[13;5u");
    assert_eq!(encode(&alt("Enter"), options), "\x1b[13;3u");
    assert_eq!(encode(&meta("Enter"), options), "\x1b[13;9u");
    let both = Key {
        ctrl: true,
        ..shift("Enter")
    };
    assert_eq!(encode(&both, options), "\x1b[13;6u");
}

#[test]
fn encodes_shift_enter_using_win32_input_mode_when_conpty_requests_it() {
    let options = mode(0.0, true, None);
    assert_eq!(
        encode(&shift("Enter"), Some(&options)),
        "\x1b[13;28;13;1;16;1_"
    );
}

#[test]
fn prefers_win32_input_mode_over_csi_u_when_both_modes_are_active() {
    let options = mode(7.0, true, None);
    assert_eq!(
        encode(&shift("Enter"), Some(&options)),
        "\x1b[13;28;13;1;16;1_"
    );
}

#[test]
fn returns_empty_string_for_unsupported_keys() {
    assert_eq!(encode(&key("UnidentifiedKey"), None), "");
}
