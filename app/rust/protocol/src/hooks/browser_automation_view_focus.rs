//! Hand-written hooks of `src/browser-automation/view-focus.ts`. Ids are listed in `hooks-manifest.json`.

use serde_json::Value;
use url::Url;

use crate::Hook;

fn inside_the_view(region: &Value) -> bool {
    let number = |key| region.get(key).and_then(Value::as_f64).unwrap_or(f64::NAN);
    number("x") + number("width") <= 1.0 && number("y") + number("height") <= 1.0
}

fn at_most_one_target(args: &Value) -> bool {
    ["url", "ref", "region"]
        .iter()
        .filter(|key| args.get(**key).is_some())
        .count()
        <= 1
}

fn is_http_url(value: &Value) -> bool {
    value
        .as_str()
        .and_then(|text| Url::parse(text).ok())
        .is_some_and(|url| matches!(url.scheme(), "http" | "https"))
}

pub(crate) static HOOKS: &[Hook] = &[
    Hook::refine(
        "browser_automation_view_focus.refine.6dcbd03919",
        inside_the_view,
    ),
    Hook::refine(
        "browser_automation_view_focus.refine.a0ac3210e8",
        at_most_one_target,
    ),
    Hook::refine(
        "browser_automation_view_focus.refine.c5a33fde1d",
        is_http_url,
    ),
];
