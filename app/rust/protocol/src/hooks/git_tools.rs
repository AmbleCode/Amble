//! Hand-written hooks of `src/git-tools.ts`. Ids are listed in `hooks-manifest.json`.

use std::collections::HashSet;

use serde_json::Value;
use url::Url;

use crate::generated::git_tools::GIT_TOOLS_FULL_REF_SCHEMA;
use crate::hooks_util::has_no_nul;
use crate::logic::code::js::{
    has_control, has_control_or_del, has_credentials, has_query_or_fragment, is_space, items, trim,
    truthy, unique, unique_by,
};
use crate::Hook;

pub(crate) static HOOKS: &[Hook] = &[
    Hook::refine("git_tools.refine.06740d2b47", remote_publication),
    Hook::refine("git_tools.refine.0838d553e0", |fact| {
        (fact["attribute"] == "lfs") == (fact["reported"] == "lfs")
    }),
    Hook::refine("git_tools.refine.0c5f1a4830", publication_result),
    Hook::refine("git_tools.refine.179c838559", |page| {
        counted_rows(page) && unique_by(&page["rows"], "workspaceId")
    }),
    Hook::refine("git_tools.refine.189fafb7f1", |list| {
        // `item.key[4]`, the priority digit of `ext-<n>-<name>`.
        let mut seen = HashSet::new();
        items(list)
            .iter()
            .all(|item| seen.insert(text(item, "key").chars().nth(4)))
    }),
    Hook::refine("git_tools.refine.24462e9459", has_no_nul),
    Hook::refine("git_tools.refine.257a0e2d10", lfs_working),
    Hook::refine("git_tools.refine.3002540b83", |row| {
        !truthy(row.get("missing")) || row["dirty"].is_null()
    }),
    Hook::refine("git_tools.refine.3249d4c156", lfs_rows),
    Hook::refine("git_tools.refine.32ee5765e8", |value| {
        starts_with(value, "refs/heads/")
    }),
    Hook::refine("git_tools.refine.36f12741db", |page| {
        !page["revision"].is_null() || items(&page["entries"]).is_empty()
    }),
    Hook::refine("git_tools.refine.3798d2a9f6", |page| {
        (page["status"] == "unknown") == page["revision"].is_null()
    }),
    Hook::refine("git_tools.refine.3bcc14e05a", |result| {
        result["ref"] != result["baseRef"]
    }),
    Hook::refine("git_tools.refine.3bde953022", history_page),
    Hook::refine("git_tools.refine.3d09597f70", branch_cleanup),
    Hook::refine("git_tools.refine.473f492c04", |value| {
        value.as_str().is_some_and(|text| !has_control(text))
    }),
    Hook::refine("git_tools.refine.4978241447", repository_path),
    Hook::refine("git_tools.refine.4984d4a94a", branch_protection),
    Hook::refine("git_tools.refine.516e7cd804", commit_diff),
    Hook::refine("git_tools.refine.538cbb6c8d", reflog_page),
    Hook::refine("git_tools.refine.589bfd7fe1", |value| {
        value
            .as_str()
            .is_some_and(|text| text.encode_utf16().count() < 19 || text <= "9223372036854775807")
    }),
    Hook::refine("git_tools.refine.5ae353caee", commit_subject),
    Hook::refine("git_tools.refine.65774b79d3", |value| {
        value.as_str().is_some_and(|text| {
            !text.contains(|c| is_space(c) || matches!(c, '<' | '>' | ':' | '/' | '\\'))
        })
    }),
    Hook::refine("git_tools.refine.70923d98b8", submodule_row),
    Hook::refine("git_tools.refine.730502f813", |value| {
        value.as_str().is_some() && !starts_with(value, "refs/tags/")
    }),
    Hook::refine("git_tools.refine.76de293276", |paths| unique(items(paths))),
    Hook::refine("git_tools.refine.772fc30011", |fact| {
        fact["kind"] != "blob" || lfs_pointer_fits_bytes(fact)
    }),
    Hook::refine("git_tools.refine.795b0887e1", submodule_page),
    Hook::refine("git_tools.refine.7e649b9b11", |value| {
        value.as_str().is_some_and(|text| {
            !trim(text).is_empty()
                && !text.contains(|c: char| c.is_control() || matches!(c, '\u{2028}' | '\u{2029}'))
        })
    }),
    Hook::refine("git_tools.refine.851bf937c8", |value| {
        value
            .as_str()
            .is_some_and(|text| !text.contains(['\r', '\n', '\0']) && !trim(text).is_empty())
    }),
    Hook::refine("git_tools.refine.98b3eb869f", |value| {
        value.as_str().is_some_and(|text| !text.is_empty())
    }),
    Hook::refine("git_tools.refine.9917a8b4e1", |value| {
        value
            .as_str()
            .is_some_and(|name| !looks_like_credential(name))
    }),
    Hook::refine("git_tools.refine.a76580ac29", comparison_page),
    Hook::refine("git_tools.refine.aef3241348", full_ref),
    Hook::refine("git_tools.refine.b2420a7ff5", short_ref),
    Hook::refine("git_tools.refine.b373d42c10", |value| {
        value.as_str().is_some_and(|text| !has_control(text))
    }),
    Hook::refine("git_tools.refine.b47571475b", lfs_content),
    Hook::refine("git_tools.refine.b95ef2bf04", |indices| {
        unique(items(indices))
    }),
    Hook::refine("git_tools.refine.cd776ad5a8", |value| {
        value.as_str().is_some_and(|branch| {
            GIT_TOOLS_FULL_REF_SCHEMA
                .validate(&Value::String(format!("refs/heads/{branch}")))
                .is_ok()
        })
    }),
    Hook::refine("git_tools.refine.cdbbbc13dc", |page| {
        !page["revision"].is_null()
    }),
    Hook::refine("git_tools.refine.d2382325c7", remote_url),
    Hook::refine("git_tools.refine.d459341727", |value| {
        starts_with(value, "refs/tags/")
    }),
    Hook::refine("git_tools.refine.d6ae3b1220", repository_settings),
    Hook::refine("git_tools.refine.ecfdfaa195", diff_basis),
    Hook::refine("git_tools.refine.f2af686408", |entries| {
        unique_by(entries, "ref")
    }),
    Hook::refine("git_tools.refine.f3fe447669", |result| {
        result["membership"]["kind"] != "absent"
    }),
    Hook::check("git_tools.super_refine.6642d19f07", |row| ref_row(row)),
    Hook::check("git_tools.super_refine.f587aaf214", |details| {
        stash_details(details)
    }),
];

fn starts_with(value: &Value, prefix: &str) -> bool {
    value.as_str().is_some_and(|text| text.starts_with(prefix))
}

fn text<'a>(value: &'a Value, key: &str) -> &'a str {
    value[key].as_str().unwrap_or_default()
}

/// `page.totalCount >= page.rows.length`.
fn counted_rows(page: &Value) -> bool {
    at_least(&page["totalCount"], items(&page["rows"]).len())
}

fn at_least(count: &Value, length: usize) -> bool {
    count.as_f64().is_some_and(|count| count >= length as f64)
}

fn remote_publication(value: &Value) -> bool {
    let action = text(value, "action");
    let eligibility = text(value, "eligibility");
    let (local, remote) = (&value["localOid"], &value["remoteOid"]);
    if action != "tagPublish" {
        let tag = action == "remoteTagDelete";
        let expected = match (remote.is_null(), tag) {
            (false, _) => "ready",
            (true, true) => "remote-tag-absent",
            (true, false) => "remote-branch-absent",
        };
        return text(value, "ref").starts_with(if tag { "refs/tags/" } else { "refs/heads/" })
            && local.is_null()
            && eligibility == expected;
    }
    if !text(value, "ref").starts_with("refs/tags/") || local.is_null() {
        return false;
    }
    if remote.is_null() {
        return eligibility == "ready";
    }
    eligibility
        == if remote == local {
            "already-published"
        } else {
            "remote-tag-exists"
        }
}

fn publication_result(value: &Value) -> bool {
    let (action, effect) = (text(value, "action"), text(value, "effect"));
    let (local, remote) = (&value["localOid"], &value["remoteOid"]);
    let selected = &value["selectedRemoteOid"];
    if effect == "deleted" {
        let tag = action == "remoteTagDelete";
        return (action == "remoteBranchDelete" || tag)
            && text(value, "ref").starts_with(if tag { "refs/tags/" } else { "refs/heads/" })
            && local.is_null()
            && !selected.is_null()
            && remote.is_null();
    }
    action == "tagPublish"
        && text(value, "ref").starts_with("refs/tags/")
        && !local.is_null()
        && remote == local
        && if effect == "published" {
            selected.is_null()
        } else {
            selected == local
        }
}

fn history_page(page: &Value) -> bool {
    let stopped = text(page, "stoppedBy");
    let coverage = if page["coverage"] == "complete" {
        stopped == "end" && page.get("nextCursor").is_none()
    } else {
        stopped != "end"
    };
    coverage
        && at_least(&page["scannedCount"], items(&page["entries"]).len())
        && unique_by(&page["entries"], "candidateId")
}

fn branch_cleanup(page: &Value) -> bool {
    (page["status"] == "unknown") == page["revision"].is_null()
        && (page["eligibility"] != "ready"
            || (!page["remoteOid"].is_null()
                && !page["baseOid"].is_null()
                && page["ref"] != page["baseRef"]
                && page["status"] == "unprotected"
                && !page["revision"].is_null()))
}

fn repository_path(value: &Value) -> bool {
    value.as_str().is_some_and(|path| {
        let bytes = path.as_bytes();
        let drive = bytes.len() > 1 && bytes[0].is_ascii_alphabetic() && bytes[1] == b':';
        !path.starts_with('/')
            && !drive
            && !has_control(path)
            && !path.contains('\\')
            && !path
                .split('/')
                .any(|s| s == ".." || s == "." || s.to_lowercase() == ".git" || s.is_empty())
    })
}

fn short_ref(value: &Value) -> bool {
    value.as_str().is_some_and(|name| {
        !name.contains("..")
            && !name.contains("//")
            && !name.ends_with('/')
            && !name.ends_with('.')
            && !name
                .split('/')
                .any(|part| part.starts_with('.') || part.ends_with(".lock"))
    })
}

/// The characters and namespaces of a full ref, on top of [`short_ref`]'s shape.
fn full_ref(value: &Value) -> bool {
    short_ref(value)
        && value.as_str().is_some_and(|name| {
            ["refs/heads/", "refs/remotes/", "refs/tags/"]
                .iter()
                .any(|prefix| name.starts_with(prefix))
                && !name.chars().any(|c| {
                    c <= ' ' || matches!(c, '\u{7f}' | '~' | '^' | ':' | '?' | '*' | '[' | '\\')
                })
                && !name.contains("@{")
        })
}

fn remote_url(value: &Value) -> bool {
    let Some(address) = value.as_str() else {
        return false;
    };
    match Url::parse(address) {
        Ok(url) => {
            matches!(url.scheme(), "https" | "ssh")
                && url.password().is_none_or(str::is_empty)
                && (url.scheme() != "https" || url.username().is_empty())
                && !has_query_or_fragment(&url)
        }
        Err(_) => is_scp_address(address) && !address.contains(".."),
    }
}

/// `^[A-Za-z0-9._-]+@[A-Za-z0-9.-]+:[A-Za-z0-9._/-]+$`.
fn is_scp_address(address: &str) -> bool {
    let only = |part: &str, extra: &str| {
        !part.is_empty()
            && part
                .chars()
                .all(|c| c.is_ascii_alphanumeric() || extra.contains(c))
    };
    address.split_once('@').is_some_and(|(user, rest)| {
        rest.split_once(':')
            .is_some_and(|(host, path)| only(user, "._-") && only(host, ".-") && only(path, "._/-"))
    })
}

/// `/[<>]|:\/\/|[^\s:]+:[^\s@]+@/`.
fn looks_like_credential(name: &str) -> bool {
    if name.contains(['<', '>']) || name.contains("://") {
        return true;
    }
    name.split(is_space).any(|word| {
        let chars: Vec<_> = word.chars().collect();
        // A colon with something other than a colon before it, then a run up to an `@`.
        (1..chars.len()).any(|colon| {
            chars[colon] == ':'
                && chars[colon - 1] != ':'
                && chars[colon + 1..]
                    .iter()
                    .position(|c| *c == '@')
                    .is_some_and(|at| at > 0)
        })
    })
}

/// Refuses control characters, and URLs inside the subject that carry anything secret-shaped.
fn commit_subject(value: &Value) -> bool {
    let Some(subject) = value.as_str() else {
        return false;
    };
    !has_control_or_del(subject)
        && subject.split(is_space).all(|word| {
            embedded_url(word).is_none_or(|address| {
                Url::parse(address)
                    .is_ok_and(|url| !has_credentials(&url) && !has_query_or_fragment(&url))
            })
        })
}

/// The leftmost match of `[a-z][a-z0-9+.-]*://[^\s]+` in a word without spaces.
fn embedded_url(word: &str) -> Option<&str> {
    word.match_indices("://").find_map(|(marker, _)| {
        if word.len() == marker + 3 {
            return None;
        }
        let head = &word[..marker];
        let run = head
            .char_indices()
            .rev()
            .take_while(|(_, c)| c.is_ascii_alphanumeric() || matches!(c, '+' | '.' | '-'))
            .last()?
            .0;
        let start = run + head[run..].find(|c: char| c.is_ascii_alphabetic())?;
        Some(&word[start..])
    })
}

fn diff_basis(basis: &Value) -> bool {
    if basis["comparison"] == "root" {
        basis["fromOid"].is_null()
    } else {
        !basis["fromOid"].is_null() && !basis["toOid"].is_null()
    }
}

fn branch_protection(protection: &Value) -> bool {
    let (source, revision) = (&protection["source"], &protection["revision"]);
    if protection["status"] == "unknown" {
        source.is_null() && revision.is_null()
    } else {
        !source.is_null() && !revision.is_null()
    }
}

fn commit_diff(diff: &Value) -> bool {
    let basis = &diff["basis"];
    let side = text(diff, "side");
    let file = &diff["file"];
    !basis["toOid"].is_null()
        && (side != "working" || basis["toOid"] == diff["oid"])
        && basis["comparison"]
            == if side == "untracked" {
                "root"
            } else {
                "parent"
            }
        && (!truthy(diff.get("file"))
            || (file["path"] == diff["path"]
                && file
                    .get("oldPath")
                    .is_none_or(|old| Some(old) == diff.get("originalPath"))))
}

fn reflog_page(page: &Value) -> bool {
    let entries = items(&page["entries"]);
    let prefix = format!("{}@{{", text(page, "ref"));
    at_least(&page["totalObserved"], entries.len())
        && unique_by(&page["entries"], "entryId")
        && unique_by(&page["entries"], "selector")
        && entries.iter().all(|entry| {
            text(entry, "selector")
                .strip_prefix(&prefix)
                .and_then(|rest| rest.strip_suffix('}'))
                .is_some_and(|index| !index.is_empty() && index.bytes().all(|b| b.is_ascii_digit()))
        })
}

fn submodule_row(row: &Value) -> bool {
    let index = items(&row["index"]);
    let staged = |entry: &&Value| entry["stage"].as_f64() != Some(0.0);
    unique(index.iter().map(|entry| &entry["stage"]))
        && (index.iter().all(|entry| staged(&entry)) || index.len() == 1)
        && (!row["name"].is_null()
            || (row["configuredBranch"].is_null() && row["updateMode"].is_null()))
        && row["indexConflicted"] == Value::Bool(index.iter().any(|entry| staged(&entry)))
        && if row["checkout"] == "present" {
            !row["dirty"].is_null()
        } else {
            row["dirty"].is_null() && row["currentOid"].is_null()
        }
}

fn submodule_page(page: &Value) -> bool {
    counted_rows(page) && unique_by(&page["rows"], "moduleId") && unique_by(&page["rows"], "path")
}

fn comparison_page(page: &Value) -> bool {
    counted_rows(page)
        && unique_by(&page["rows"], "ref")
        && (!page["base"]["oid"].is_null()
            || items(&page["rows"])
                .iter()
                .all(|row| row["comparison"].is_null()))
}

fn repository_settings(page: &Value) -> bool {
    let rows = items(&page["rows"]);
    let keys: HashSet<_> = rows.iter().map(|row| text(row, "key")).collect();
    let includes = &page["worktreeIncludes"];
    keys.len() == 5
        && if page["worktreeStatus"] == "enabled" {
            !includes.is_null() && rows.iter().all(|row| !row["worktree"].is_null())
        } else {
            includes.is_null() && rows.iter().all(|row| row["worktree"].is_null())
        }
}

const EMPTY_LFS_SHA256: &str = "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855";

/// `Number(fact.byteLength)`; the schema admits decimal digits only.
fn byte_length(fact: &Value) -> f64 {
    text(fact, "byteLength").parse().unwrap_or(f64::NAN)
}

fn lfs_pointer_fits_bytes(fact: &Value) -> bool {
    match text(&fact["pointer"], "kind") {
        "empty" => fact["byteLength"] == "0",
        "pointer" => byte_length(fact) > 0.0 && byte_length(fact) < 1024.0,
        _ => true,
    }
}

fn lfs_working(fact: &Value) -> bool {
    if fact["kind"] != "file" {
        return true;
    }
    let complete = &fact["completeSha256"];
    lfs_pointer_fits_bytes(fact)
        && if fact["hashStatus"] == "complete" {
            !complete.is_null()
                && byte_length(fact) <= f64::from(32 * 1024 * 1024)
                && (fact["byteLength"] != "0"
                    || (complete == EMPTY_LFS_SHA256 && fact["pointer"]["kind"] == "empty"))
        } else {
            complete.is_null()
        }
}

fn lfs_rows(page: &Value) -> bool {
    let total: f64 = items(&page["rows"])
        .iter()
        .map(|row| &row["working"])
        .filter(|working| working["kind"] == "file" && working["hashStatus"] == "complete")
        .map(byte_length)
        .sum();
    unique_by(&page["rows"], "path") && total <= f64::from(64 * 1024 * 1024)
}

fn lfs_hydration(row: &Value) -> bool {
    let (index, working) = (&row["index"], &row["working"]);
    if row["attributes"]["index"]["attribute"] != "lfs"
        || index["kind"] != "blob"
        || working["kind"] != "file"
        || working["hashStatus"] != "complete"
    {
        return false;
    }
    let pointer = &index["pointer"];
    if pointer["kind"] == "empty" {
        return working["byteLength"] == "0"
            && working["pointer"]["kind"] == "empty"
            && working["completeSha256"] == EMPTY_LFS_SHA256;
    }
    pointer["kind"] == "pointer"
        && items(&pointer["extensions"]).is_empty()
        && working["byteLength"] == pointer["size"]
        && working["completeSha256"] == pointer["oid"]
}

fn lfs_pointers_match(index: &Value, working: &Value) -> bool {
    let (ours, theirs) = (items(&index["extensions"]), items(&working["extensions"]));
    index["kind"] == "pointer"
        && working["kind"] == "pointer"
        && index["oid"] == working["oid"]
        && index["size"] == working["size"]
        && ours.len() == theirs.len()
        && ours.iter().all(|item| {
            theirs
                .iter()
                .any(|other| item["key"] == other["key"] && item["oid"] == other["oid"])
        })
}

fn lfs_modified(row: &Value) -> bool {
    let (index, working) = (&row["index"], &row["working"]);
    if index["kind"] != "blob" || working["kind"] != "file" {
        return false;
    }
    let pointer = &index["pointer"];
    if pointer["kind"] == "empty" {
        return working["byteLength"] != "0" || working["pointer"]["kind"] != "empty";
    }
    pointer["kind"] == "pointer"
        && items(&pointer["extensions"]).is_empty()
        && working["pointer"]["kind"] != "pointer"
        && (working["byteLength"] != pointer["size"]
            || (working["hashStatus"] == "complete" && working["completeSha256"] != pointer["oid"]))
}

fn lfs_content(row: &Value) -> bool {
    let (index, working) = (&row["index"], &row["working"]);
    let attribute = &row["attributes"]["index"]["attribute"];
    let content = text(row, "content");
    match content {
        "unverified" => return true,
        "hydrated" => return lfs_hydration(row),
        "missing" => return attribute == "lfs" && working["kind"] == "absent",
        _ => {}
    }
    let has_pointer = (index["kind"] == "blob" && index["pointer"]["kind"] == "pointer")
        || (working["kind"] == "file" && working["pointer"]["kind"] == "pointer");
    if content == "ordinary" || content == "pointer-like" {
        return attribute == "other" && has_pointer == (content == "pointer-like");
    }
    if attribute != "lfs" || index["kind"] != "blob" || working["kind"] != "file" {
        return false;
    }
    if content == "pointer" {
        return lfs_pointers_match(&index["pointer"], &working["pointer"]);
    }
    lfs_modified(row)
}

fn ref_row(row: &Value) -> bool {
    let prefix = match text(row, "kind") {
        "local" => "refs/heads/",
        "remote" => "refs/remotes/",
        _ => "refs/tags/",
    };
    let (object_type, commit) = (text(row, "objectType"), &row["commitOid"]);
    let upstream = &row["upstream"];
    let facts = ["oid", "ahead", "behind"];
    text(row, "ref").starts_with(prefix)
        && !(object_type == "commit" && *commit != row["oid"])
        && !(matches!(object_type, "tree" | "blob") && !commit.is_null())
        && !((commit.is_null() && !row["comparison"].is_null())
            || (row["kind"] != "local" && !upstream.is_null()))
        && (!truthy(row.get("upstream"))
            || if upstream["status"] == "missing" {
                facts.iter().all(|key| upstream[*key].is_null())
            } else {
                facts.iter().all(|key| !upstream[*key].is_null())
            })
}

fn stash_details(details: &Value) -> bool {
    let parents = &details["parents"];
    let components = items(&details["components"]);
    let sides: HashSet<_> = components.iter().map(|c| text(c, "side")).collect();
    parents["workingOid"] == details["oid"]
        && sides.len() == 3
        && components.iter().all(|component| {
            let side = text(component, "side");
            let untracked = side == "untracked";
            let (from, to) = match side {
                "untracked" => (&Value::Null, &parents["untrackedOid"]),
                "index" => (&parents["baseOid"], &parents["indexOid"]),
                _ => (&parents["indexOid"], &parents["workingOid"]),
            };
            let absent = untracked && parents["untrackedOid"].is_null();
            let basis = &component["basis"];
            basis["fromOid"] == *from
                && basis["toOid"] == *to
                && basis["comparison"] == if untracked { "root" } else { "parent" }
                && component["presence"] == if absent { "absent" } else { "present" }
                && !(absent && !items(&component["files"]).is_empty())
        })
}
