//! Hand-written hooks of `src/whole-desktop.ts`. Ids are listed in `hooks-manifest.json`.

use serde_json::Value;

use crate::logic::devices::js::json_units;
use crate::logic::devices::screen::is_valid_native_clipboard_text;
use crate::Hook;

fn number(value: &Value, key: &str) -> f64 {
    value.get(key).and_then(Value::as_f64).unwrap_or(f64::NAN)
}

fn has_ordered_sizes(value: &Value) -> bool {
    number(value, "minWidth") <= number(value, "maxWidth")
        && number(value, "minHeight") <= number(value, "maxHeight")
}

fn within_mode_area(mode: &Value) -> bool {
    number(mode, "width") * number(mode, "height") <= 16_777_216.0
}

fn is_clipboard_text(value: &Value) -> bool {
    value.as_str().is_some_and(is_valid_native_clipboard_text)
}

fn has_ordered_rates(value: &Value) -> bool {
    number(value, "minHz") <= number(value, "maxHz")
}

fn is_bounded_batch(batch: &Value) -> bool {
    json_units(batch) <= 65_536
}

pub(crate) static HOOKS: &[Hook] = &[
    Hook::refine("whole_desktop.refine.106a9d7f89", has_ordered_sizes),
    Hook::refine("whole_desktop.refine.2c1b141b16", within_mode_area),
    Hook::refine("whole_desktop.refine.49e2187efb", is_clipboard_text),
    Hook::refine("whole_desktop.refine.7503e53943", has_ordered_rates),
    Hook::refine("whole_desktop.refine.f6ecfacac9", is_bounded_batch),
];
