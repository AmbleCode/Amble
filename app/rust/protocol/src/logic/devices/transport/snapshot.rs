//! `terminal-snapshot.ts`: replays a captured screen as ANSI.

use crate::generated::literals::LitBlockUnderlineBar as CursorStyle;
use crate::generated::messages::{TerminalCell, TerminalCursor, TerminalState};
use crate::logic::devices::js::number_to_string;

#[derive(Clone, Copy, Default, PartialEq)]
struct Style {
    fg: Option<f64>,
    bg: Option<f64>,
    fg_mode: Option<f64>,
    bg_mode: Option<f64>,
    bold: bool,
    italic: bool,
    underline: bool,
    dim: bool,
    inverse: bool,
    strikethrough: bool,
}

impl Style {
    fn of(cell: &TerminalCell) -> Self {
        Self {
            fg: cell.fg,
            bg: cell.bg,
            fg_mode: cell.fg_mode,
            bg_mode: cell.bg_mode,
            bold: cell.bold == Some(true),
            italic: cell.italic == Some(true),
            underline: cell.underline == Some(true),
            dim: cell.dim == Some(true),
            inverse: cell.inverse == Some(true),
            strikethrough: cell.strikethrough == Some(true),
        }
    }

    fn to_ansi(self) -> String {
        let mut codes = vec!["0".to_owned()];
        for (on, code) in [
            (self.bold, "1"),
            (self.dim, "2"),
            (self.italic, "3"),
            (self.underline, "4"),
            (self.inverse, "7"),
            (self.strikethrough, "9"),
        ] {
            if on {
                codes.push(code.to_owned());
            }
        }
        if let (Some(value), Some(mode)) = (self.fg, self.fg_mode) {
            color(&mut codes, mode, value, false);
        }
        if let (Some(value), Some(mode)) = (self.bg, self.bg_mode) {
            color(&mut codes, mode, value, true);
        }
        format!("\x1b[{}m", codes.join(";"))
    }
}

/// ECMAScript `ToInt32`.
fn to_int32(value: f64) -> i32 {
    if value.is_finite() {
        value.trunc().rem_euclid(4_294_967_296.0) as u32 as i32
    } else {
        0
    }
}

fn color(codes: &mut Vec<String>, mode: f64, value: f64, background: bool) {
    let extended = if background { "48" } else { "38" };
    if mode == 1.0 {
        let code = if value >= 8.0 {
            (if background { 100.0 } else { 90.0 }) + (value - 8.0)
        } else {
            (if background { 40.0 } else { 30.0 }) + value
        };
        codes.push(number_to_string(code));
    } else if mode == 2.0 {
        codes.extend([extended.to_owned(), "5".to_owned(), number_to_string(value)]);
    } else if mode == 3.0 {
        let rgb = to_int32(value);
        codes.extend([extended.to_owned(), "2".to_owned()]);
        codes.extend([16, 8, 0].map(|shift| ((rgb >> shift) & 0xff).to_string()));
    }
}

/// A blank cell with no styling does not extend the row.
fn row_length(row: &[TerminalCell]) -> usize {
    row.iter()
        .rposition(|cell| {
            cell.char != " "
                || cell.fg.is_some()
                || cell.bg.is_some()
                || cell.fg_mode.is_some()
                || cell.bg_mode.is_some()
                || Style::of(cell) != Style::default()
        })
        .map_or(0, |index| index + 1)
}

fn render_row(out: &mut String, row: &[TerminalCell], pad_to_cols: Option<f64>) {
    let content = row_length(row);
    let length = pad_to_cols.map_or(content as f64, |cols| (content as f64).max(cols));
    let mut previous = Style::default();
    let mut index = 0;
    while (index as f64) < length {
        let cell = row.get(index);
        index += 1;
        // An empty char continues the wide glyph before it.
        if cell.is_some_and(|cell| cell.char.is_empty()) {
            continue;
        }
        let style = cell.map_or_else(Style::default, Style::of);
        if style != previous {
            out.push_str(&style.to_ansi());
            previous = style;
        }
        out.push_str(cell.map_or(" ", |cell| &cell.char));
    }
    if previous != Style::default() {
        out.push_str("\x1b[0m");
    }
}

fn cursor_presentation(cursor: &TerminalCursor) -> Option<String> {
    let steady = cursor.blink == Some(false);
    let code = match cursor.style? {
        CursorStyle::Block => 1,
        CursorStyle::Underline => 3,
        CursorStyle::Bar => 5,
    } + u8::from(steady);
    Some(format!("\x1b[{code} q"))
}

/// `renderTerminalSnapshotToAnsi`.
pub fn render_terminal_snapshot_to_ansi(state: &TerminalState) -> String {
    let rows: Vec<_> = state.scrollback.iter().chain(&state.grid).collect();
    let wrap_flags: Vec<bool> = [&state.scrollback_wrapped, &state.grid_wrapped]
        .into_iter()
        .flatten()
        .flatten()
        .copied()
        .collect();
    // With a flag per row, a soft-wrapped line is replayed unbroken so the terminal can
    // reflow it. Without, autowrap is off and every row ends in a hard newline.
    let has_wrap_info = wrap_flags.len() == rows.len();
    let mut out = String::new();
    if !has_wrap_info {
        out.push_str("\x1b[?7l");
    }
    for (index, row) in rows.iter().enumerate() {
        let continues = has_wrap_info && wrap_flags[index];
        render_row(&mut out, row, continues.then_some(state.cols));
        if index + 1 < rows.len() && !continues {
            out.push_str("\r\n");
        }
    }
    out.push_str("\x1b[0m");
    if let Some(presentation) = cursor_presentation(&state.cursor) {
        out.push_str(&presentation);
    }
    out.push_str(&format!(
        "\x1b[{};{}H",
        number_to_string(state.cursor.row + 1.0),
        number_to_string(state.cursor.col + 1.0)
    ));
    out.push_str(if state.cursor.hidden == Some(true) {
        "\x1b[?25l"
    } else {
        "\x1b[?25h"
    });
    if !has_wrap_info {
        out.push_str("\x1b[?7h");
    }
    out
}
