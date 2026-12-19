//! Hand-written hooks of `src/safety-reporting.ts`. Ids are listed in `hooks-manifest.json`.

use serde_json::Value;

use crate::logic::accounts::{is_parsable_date, js_trim};
use crate::Hook;

pub(crate) static HOOKS: &[Hook] = &[
    Hook::refine("safety_reporting.refine.02cfe0bb95", is_parsable_date),
    Hook::refine("safety_reporting.refine.0ce3d156c9", has_excerpt_or_comment),
    Hook::refine("safety_reporting.refine.0e6dbe860e", is_single_line),
    Hook::refine("safety_reporting.refine.4420177d79", is_named_single_line),
    Hook::refine("safety_reporting.refine.f1708c349f", is_readable),
];

fn has_excerpt_or_comment(value: &Value) -> bool {
    ["excerpt", "comment"].iter().any(|key| {
        value[*key]
            .as_str()
            .is_some_and(|text| !js_trim(text).is_empty())
    })
}

fn is_single_line(value: &Value) -> bool {
    value
        .as_str()
        .is_some_and(|text| !text.contains(['\t', '\n']))
}

fn is_named_single_line(value: &Value) -> bool {
    is_single_line(value) && value.as_str().is_some_and(|text| !js_trim(text).is_empty())
}

fn is_readable(value: &Value) -> bool {
    value.as_str().is_some_and(|text| {
        text.chars()
            .all(|c| matches!(c, '\t' | '\n') || (c >= ' ' && !('\u{7f}'..='\u{9f}').contains(&c)))
    })
}
