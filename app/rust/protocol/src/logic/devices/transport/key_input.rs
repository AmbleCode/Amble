//! `terminal-key-input.ts`: the bytes a key press sends to the terminal.

use super::input_mode::TerminalInputModeState;

/// `key` is a DOM `KeyboardEvent.key`.
#[derive(Debug, Clone, Copy, Default)]
pub struct TerminalKeyInput<'a> {
    pub key: &'a str,
    pub ctrl: bool,
    pub alt: bool,
    pub shift: bool,
    pub meta: bool,
}

const WIN32_LEFT_ALT_PRESSED: u32 = 0x0002;
const WIN32_LEFT_CTRL_PRESSED: u32 = 0x0008;
const WIN32_SHIFT_PRESSED: u32 = 0x0010;

fn modifier_param(input: &TerminalKeyInput<'_>) -> u32 {
    1 + u32::from(input.shift)
        + 2 * u32::from(input.alt)
        + 4 * u32::from(input.ctrl)
        + 8 * u32::from(input.meta)
}

fn win32_control_key_state(input: &TerminalKeyInput<'_>) -> u32 {
    WIN32_SHIFT_PRESSED * u32::from(input.shift)
        + WIN32_LEFT_CTRL_PRESSED * u32::from(input.ctrl)
        + WIN32_LEFT_ALT_PRESSED * u32::from(input.alt)
}

fn alt_prefix(sequence: &str, input: &TerminalKeyInput<'_>) -> String {
    if input.alt {
        format!("\x1b{sequence}")
    } else {
        sequence.to_owned()
    }
}

fn ctrl_symbol(text: &str) -> Option<&'static str> {
    Some(match text {
        " " | "@" | "2" => "\x00",
        "[" | "3" => "\x1b",
        "\\" | "4" => "\x1c",
        "]" | "5" => "\x1d",
        "^" | "6" => "\x1e",
        "_" | "/" | "7" => "\x1f",
        "8" | "?" => "\x7f",
        _ => return None,
    })
}

fn encode_ctrl(text: &str, input: &TerminalKeyInput<'_>) -> String {
    if let [upper @ b'A'..=b'Z'] = text.to_uppercase().as_bytes() {
        return alt_prefix(&char::from(upper - 64).to_string(), input);
    }
    if let Some(symbol) = ctrl_symbol(text) {
        return alt_prefix(symbol, input);
    }
    let units: Vec<u16> = text.encode_utf16().collect();
    if let [unit] = units[..] {
        return alt_prefix(&char::from((unit & 0x1f) as u8).to_string(), input);
    }
    alt_prefix(text, input)
}

fn encode_printable(input: &TerminalKeyInput<'_>) -> String {
    let text = if input.shift {
        input.key.to_uppercase()
    } else {
        input.key.to_owned()
    };
    if input.ctrl {
        encode_ctrl(&text, input)
    } else {
        alt_prefix(&text, input)
    }
}

fn csi_with_modifier(last: char, input: &TerminalKeyInput<'_>) -> String {
    match modifier_param(input) {
        1 => format!("\x1b[{last}"),
        modifier => format!("\x1b[1;{modifier}{last}"),
    }
}

fn ss3_with_modifier(last: char, input: &TerminalKeyInput<'_>) -> String {
    match modifier_param(input) {
        1 => format!("\x1bO{last}"),
        _ => csi_with_modifier(last, input),
    }
}

fn csi_tilde(base: u32, input: &TerminalKeyInput<'_>) -> String {
    match modifier_param(input) {
        1 => format!("\x1b[{base}~"),
        modifier => format!("\x1b[{base};{modifier}~"),
    }
}

fn encode_named(
    input: &TerminalKeyInput<'_>,
    input_mode: Option<&TerminalInputModeState>,
) -> String {
    let arrow = |last| {
        if input_mode.and_then(|mode| mode.application_cursor_keys) == Some(true) {
            ss3_with_modifier(last, input)
        } else {
            csi_with_modifier(last, input)
        }
    };
    match input.key {
        "ArrowUp" => arrow('A'),
        "ArrowDown" => arrow('B'),
        "ArrowRight" => arrow('C'),
        "ArrowLeft" => arrow('D'),
        "Home" => csi_with_modifier('H', input),
        "End" => csi_with_modifier('F', input),
        "Insert" => csi_tilde(2, input),
        "Delete" => csi_tilde(3, input),
        "PageUp" => csi_tilde(5, input),
        "PageDown" => csi_tilde(6, input),
        "F1" => ss3_with_modifier('P', input),
        "F2" => ss3_with_modifier('Q', input),
        "F3" => ss3_with_modifier('R', input),
        "F4" => ss3_with_modifier('S', input),
        "F5" => csi_tilde(15, input),
        "F6" => csi_tilde(17, input),
        "F7" => csi_tilde(18, input),
        "F8" => csi_tilde(19, input),
        "F9" => csi_tilde(20, input),
        "F10" => csi_tilde(21, input),
        "F11" => csi_tilde(23, input),
        "F12" => csi_tilde(24, input),
        _ => String::new(),
    }
}

pub fn encode_terminal_key_input(
    input: &TerminalKeyInput<'_>,
    input_mode: Option<&TerminalInputModeState>,
) -> String {
    match input.key {
        "" => String::new(),
        key if key.encode_utf16().count() == 1 => encode_printable(input),
        "Enter" => {
            let modifier = modifier_param(input);
            let win32 = input_mode.is_some_and(|mode| mode.win32_input_mode)
                && (input.shift || input.ctrl || input.alt);
            let kitty = input_mode.is_some_and(|mode| mode.kitty_keyboard_flags > 0.0)
                && (input.shift || input.ctrl || input.alt || input.meta);
            if modifier > 1 && win32 {
                // ConPTY Win32 input mode: CSI Vk;Sc;Uc;Kd;Cs;Rc _
                format!("\x1b[13;28;13;1;{};1_", win32_control_key_state(input))
            } else if modifier > 1 && kitty {
                format!("\x1b[13;{modifier}u")
            } else {
                "\r".to_owned()
            }
        }
        "Tab" => {
            if input.shift && !input.ctrl && !input.alt && !input.meta {
                "\x1b[Z".to_owned()
            } else {
                alt_prefix("\t", input)
            }
        }
        "Backspace" => alt_prefix("\x7f", input),
        "Escape" => "\x1b".to_owned(),
        _ => encode_named(input, input_mode),
    }
}
