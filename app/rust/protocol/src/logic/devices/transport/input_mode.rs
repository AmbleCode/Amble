//! `terminal-input-mode.ts`: tracks the keyboard modes a terminal program asks for.

use crate::logic::devices::js::number_to_string;

#[derive(Debug, Clone, Copy, Default, PartialEq)]
pub struct TerminalInputModeState {
    pub kitty_keyboard_flags: f64,
    pub win32_input_mode: bool,
    pub application_cursor_keys: Option<bool>,
    pub bracketed_paste: Option<bool>,
}

pub const DEFAULT_TERMINAL_INPUT_MODE_STATE: TerminalInputModeState = TerminalInputModeState {
    kitty_keyboard_flags: 0.0,
    win32_input_mode: false,
    application_cursor_keys: Some(false),
    bracketed_paste: Some(false),
};

#[derive(Debug, Clone, Default, PartialEq, Eq)]
pub struct TerminalInputModeFeedResult {
    pub changed: bool,
    pub responses: Vec<String>,
}

const APPLICATION_CURSOR_KEYS_MODE: f64 = 1.0;
const WIN32_INPUT_MODE: f64 = 9001.0;
const BRACKETED_PASTE_MODE: f64 = 2004.0;
const CSI: &str = "\x1b[";

/// `/^\d+$/` then `Number`.
fn parse_param(param: &str) -> Option<f64> {
    if param.is_empty() || !param.bytes().all(|b| b.is_ascii_digit()) {
        return None;
    }
    param.parse().ok()
}

fn nth_param(params: &str, index: usize) -> Option<f64> {
    params.split(';').nth(index).and_then(parse_param)
}

pub fn terminal_input_mode_supports_modified_enter(state: &TerminalInputModeState) -> bool {
    state.kitty_keyboard_flags > 0.0 || state.win32_input_mode
}

pub fn terminal_input_mode_states_equal(
    left: &TerminalInputModeState,
    right: &TerminalInputModeState,
) -> bool {
    left.kitty_keyboard_flags == right.kitty_keyboard_flags
        && left.win32_input_mode == right.win32_input_mode
        && left.application_cursor_keys.unwrap_or(false)
            == right.application_cursor_keys.unwrap_or(false)
        && left.bracketed_paste.unwrap_or(false) == right.bracketed_paste.unwrap_or(false)
}

enum Sequence<'a> {
    Kitty { prefix: Option<u8>, params: &'a str },
    PrivateMode { params: &'a str, set: bool },
}

/// The length of the `[0-9;]*` run at the start of `bytes`.
fn params_length(bytes: &[u8]) -> usize {
    bytes
        .iter()
        .take_while(|b| b.is_ascii_digit() || **b == b';')
        .count()
}

/// Matches `CSI [<>=?]? [0-9;]* u` or `CSI ? [0-9;]* [hl]` at the start of `text`.
fn sequence_at(text: &str) -> Option<(Sequence<'_>, usize)> {
    let bytes = text.as_bytes();
    if !text.starts_with(CSI) {
        return None;
    }
    let prefix = bytes
        .get(CSI.len())
        .copied()
        .filter(|b| b"<>=?".contains(b));
    let start = CSI.len() + usize::from(prefix.is_some());
    let end = start + params_length(&bytes[start..]);
    let params = &text[start..end];
    let sequence = match (bytes.get(end)?, prefix) {
        (b'u', _) => Sequence::Kitty { prefix, params },
        (last @ (b'h' | b'l'), Some(b'?')) => Sequence::PrivateMode {
            params,
            set: *last == b'h',
        },
        _ => return None,
    };
    Some((sequence, end + 1))
}

/// `CSI [<>=?]? [0-9;]*` running to the end of `text`.
fn is_incomplete_sequence(text: &str) -> bool {
    let Some(rest) = text.strip_prefix(CSI) else {
        return false;
    };
    let rest = rest.strip_prefix(['<', '>', '=', '?']).unwrap_or(rest);
    params_length(rest.as_bytes()) == rest.len()
}

#[derive(Debug, Default)]
pub struct TerminalInputModeTracker {
    kitty_keyboard_flags: f64,
    win32_input_mode: bool,
    application_cursor_keys: bool,
    bracketed_paste: bool,
    kitty_keyboard_stack: Vec<f64>,
    pending: String,
}

impl TerminalInputModeTracker {
    pub fn new() -> Self {
        Self::default()
    }

    pub fn feed(&mut self, data: &str) -> TerminalInputModeFeedResult {
        let mut result = TerminalInputModeFeedResult::default();
        if data.is_empty() {
            return result;
        }
        let mut text = std::mem::take(&mut self.pending);
        text.push_str(data);

        let mut consumed_until = 0;
        let mut from = 0;
        while let Some(found) = text[from..].find(CSI) {
            let start = from + found;
            let Some((sequence, length)) = sequence_at(&text[start..]) else {
                from = start + 1;
                continue;
            };
            from = start + length;
            consumed_until = from;
            match sequence {
                Sequence::PrivateMode { params, set } => {
                    result.changed |= self.apply_private_mode(params, set);
                }
                Sequence::Kitty { prefix, params } => self.apply_kitty(prefix, params, &mut result),
            }
        }

        let tail = &text[consumed_until..];
        if let Some(start) = tail.rfind(CSI) {
            if is_incomplete_sequence(&tail[start..]) {
                self.pending = tail[start..].to_owned();
            }
        }
        result
    }

    pub fn reset(&mut self) {
        *self = Self::default();
    }

    pub fn state(&self) -> TerminalInputModeState {
        TerminalInputModeState {
            kitty_keyboard_flags: self.kitty_keyboard_flags,
            win32_input_mode: self.win32_input_mode,
            application_cursor_keys: Some(self.application_cursor_keys),
            bracketed_paste: Some(self.bracketed_paste),
        }
    }

    pub fn kitty_keyboard_flags(&self) -> f64 {
        self.kitty_keyboard_flags
    }

    pub fn supports_modified_enter(&self) -> bool {
        terminal_input_mode_supports_modified_enter(&self.state())
    }

    /// Replayed before a snapshot so the new terminal is in the same modes.
    pub fn preamble(&self) -> String {
        let mut out = String::new();
        if self.kitty_keyboard_flags > 0.0 {
            out.push_str(&format!(
                "\x1b[={};1u",
                number_to_string(self.kitty_keyboard_flags)
            ));
        }
        if self.win32_input_mode {
            out.push_str("\x1b[?9001h");
        }
        if self.application_cursor_keys {
            out.push_str("\x1b[?1h");
        }
        if self.bracketed_paste {
            out.push_str("\x1b[?2004h");
        }
        out
    }

    fn apply_kitty(
        &mut self,
        prefix: Option<u8>,
        params: &str,
        result: &mut TerminalInputModeFeedResult,
    ) {
        let previous = self.kitty_keyboard_flags;
        match prefix {
            Some(b'>') => {
                self.kitty_keyboard_stack.push(previous);
                self.kitty_keyboard_flags = nth_param(params, 0).unwrap_or(1.0);
            }
            Some(b'=') => {
                let mode = nth_param(params, 1).unwrap_or(1.0);
                self.kitty_keyboard_flags = if mode == 0.0 {
                    0.0
                } else {
                    nth_param(params, 0).unwrap_or(0.0)
                };
            }
            Some(b'<') => {
                let count = nth_param(params, 0).unwrap_or(1.0).max(1.0);
                // Popping past the bottom leaves zero, so the rest of the count changes nothing.
                let pops = count.min(self.kitty_keyboard_stack.len() as f64 + 1.0) as usize;
                for _ in 0..pops {
                    self.kitty_keyboard_flags = self.kitty_keyboard_stack.pop().unwrap_or(0.0);
                }
            }
            Some(b'?') => {
                result
                    .responses
                    .push(format!("\x1b[?{}u", number_to_string(previous)));
                return;
            }
            _ => return,
        }
        result.changed |= self.kitty_keyboard_flags != previous;
    }

    fn apply_private_mode(&mut self, params: &str, set: bool) -> bool {
        let modes: Vec<f64> = params.split(';').filter_map(parse_param).collect();
        let mut changed = false;
        for (mode, field) in [
            (WIN32_INPUT_MODE, &mut self.win32_input_mode),
            (
                APPLICATION_CURSOR_KEYS_MODE,
                &mut self.application_cursor_keys,
            ),
            (BRACKETED_PASTE_MODE, &mut self.bracketed_paste),
        ] {
            if modes.contains(&mode) {
                changed |= *field != set;
                *field = set;
            }
        }
        changed
    }
}
