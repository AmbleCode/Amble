//! Hand-written hooks of `src/project-review.ts`. Ids are listed in `hooks-manifest.json`.

use serde_json::Value;

use crate::logic::code::js::{has_control_or_del, items, unique, unique_by};
use crate::Hook;

pub(crate) static HOOKS: &[Hook] = &[
    Hook::refine("project_review.refine.32c6c503d2", |value| {
        value.as_str().is_some_and(is_review_path)
    }),
    Hook::check(
        "project_review.super_refine.8dd600014e",
        |doc: &mut Value| unique_by(&doc["presets"], "id"),
    ),
    Hook::check(
        "project_review.super_refine.f5f6ff9872",
        |preset: &mut Value| {
            ["instructionFiles", "documents", "decisions"]
                .iter()
                .all(|key| unique(items(&preset[*key])))
                && unique_by(&preset["checks"], "kind")
        },
    ),
];

fn is_review_path(path: &str) -> bool {
    let lower = path.to_ascii_lowercase();
    !path.is_empty()
        && !path.contains(['\\', ':'])
        && !has_control_or_del(path)
        && path.split('/').all(is_review_part)
        && [".md", ".mdx", ".txt", ".json", ".yaml", ".yml", ".toml"]
            .iter()
            .any(|extension| lower.ends_with(extension))
}

fn is_review_part(part: &str) -> bool {
    let lower = part.to_ascii_lowercase();
    !part.is_empty()
        && !part.starts_with('.')
        && ![
            "node_modules",
            "dist",
            "build",
            "coverage",
            "output",
            "vendor",
        ]
        .contains(&lower.as_str())
        && ![
            "secret",
            "credential",
            "password",
            "privatekey",
            "private-key",
            "private_key",
            "private.key",
        ]
        .iter()
        .any(|word| lower.contains(word))
}
