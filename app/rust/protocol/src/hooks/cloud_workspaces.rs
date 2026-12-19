//! Hand-written hooks of `src/cloud-workspaces.ts`. Ids are listed in `hooks-manifest.json`.

use std::collections::HashSet;

use serde_json::Value;
use url::Url;

use crate::hooks_util::has_no_nul;
use crate::logic::code::js::{has_control_or_del, has_credentials, items, plain_https};
use crate::Hook;

pub(crate) static HOOKS: &[Hook] = &[
    Hook::refine("cloud_workspaces.refine.26e9c3d01f", |list| {
        let mut seen = HashSet::new();
        items(list).iter().all(|item| {
            item["directory"]
                .as_str()
                .is_some_and(|directory| seen.insert(directory.to_lowercase()))
        })
    }),
    Hook::refine("cloud_workspaces.refine.7c296b1eb1", relative_path),
    Hook::refine("cloud_workspaces.refine.7d62286e60", |value| {
        value.as_str().and_then(plain_https).is_some_and(|url| {
            matches!(
                url.host_str(),
                Some("github.com" | "gitlab.com" | "bitbucket.org")
            )
        })
    }),
    Hook::refine("cloud_workspaces.refine.85ed8d6051", |list| {
        items(list)
            .iter()
            .all(|item| item["directory"] != "." && item["directory"] != "..")
    }),
    Hook::refine("cloud_workspaces.refine.8b4efda3b1", |value| {
        !matches!(
            value.as_str(),
            Some("__proto__" | "constructor" | "prototype")
        )
    }),
    Hook::refine("cloud_workspaces.refine.9cda540f75", |value| {
        value.as_str().is_some_and(|text| !has_control_or_del(text))
    }),
    Hook::refine("cloud_workspaces.refine.a54bb60366", |value| {
        value
            .as_str()
            .and_then(|text| Url::parse(text).ok())
            .is_some_and(|url| is_github_app_installation(&url))
    }),
    Hook::refine("cloud_workspaces.refine.c529546887", |value| {
        value.as_object().is_some_and(|entries| entries.len() <= 50)
    }),
    Hook::refine("cloud_workspaces.refine.d0886b2e5a", has_no_nul),
    Hook::refine("cloud_workspaces.refine.f8593fbf6f", |value| {
        value.as_str().and_then(plain_https).is_some()
    }),
];

/// `/apps/<name>/installations/new` on github.com.
fn is_github_app_installation(url: &Url) -> bool {
    url.scheme() == "https"
        && url.host_str() == Some("github.com")
        && !has_credentials(url)
        && url
            .path()
            .strip_prefix("/apps/")
            .and_then(|rest| rest.strip_suffix("/installations/new"))
            .is_some_and(|name| {
                (1..=100).contains(&name.len())
                    && name.bytes().all(|b| b.is_ascii_alphanumeric() || b == b'-')
            })
}

fn relative_path(value: &Value) -> bool {
    value.as_str().is_some_and(|path| {
        !path.starts_with('/')
            && !path.contains(['\\', ':'])
            && !has_control_or_del(path)
            && path
                .split('/')
                .all(|part| !part.is_empty() && part != "." && part != "..")
    })
}
