//! Hand-written hooks of `src/project-memory.ts`. Ids are listed in `hooks-manifest.json`.

use serde_json::Value;

use crate::logic::code::js::{has_control_or_del, items, unique, unique_by};
use crate::Hook;

pub(crate) static HOOKS: &[Hook] = &[
    Hook::refine("project_memory.refine.dec0ed2862", |value| {
        value.as_str().is_some_and(is_knowledge_path)
    }),
    Hook::check(
        "project_memory.super_refine.abd6f34468",
        |brief: &mut Value| {
            unique_by(&brief["decisions"], "id") && unique(items(&brief["documents"]))
        },
    ),
];

fn is_knowledge_path(path: &str) -> bool {
    let lower = path.to_ascii_lowercase();
    (1..=500).contains(&path.encode_utf16().count())
        && !path.contains(['\\', ':'])
        && !has_control_or_del(path)
        && path.split('/').all(is_knowledge_part)
        && [".md", ".mdx", ".txt", ".json", ".yaml", ".yml", ".toml"]
            .iter()
            .any(|extension| lower.ends_with(extension))
}

fn is_knowledge_part(part: &str) -> bool {
    let lower = part.to_ascii_lowercase();
    !part.is_empty()
        && !part.starts_with('.')
        && !["node_modules", "dist", "build", "coverage"].contains(&part.to_lowercase().as_str())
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
