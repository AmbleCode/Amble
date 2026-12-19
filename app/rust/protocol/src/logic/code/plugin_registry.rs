//! The helpers of `src/plugin-registry.ts`.
//!
//! Listings are their wire JSON (`PluginListingSchema` and its detail form), as validated.

use std::cmp::Reverse;
use std::collections::HashSet;

use serde_json::{json, Map, Value};
use url::Url;

use super::git_remote::{is_github_host, parse_git_remote_location, parse_github_remote_identity};
use super::js::{items, trim, truthy};
use crate::generated::plugin_registry::PLUGIN_REGISTRY_ID_SCHEMA;

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum PluginMediaKind {
    Image,
    Video,
}

/// Video or image, from the path extension. `None` where `new URL` throws.
pub fn plugin_media_kind(url: &str) -> Option<PluginMediaKind> {
    let url = Url::parse(url).ok()?;
    let extension = url.path().rsplit('.').next().unwrap_or("").to_lowercase();
    Some(if extension == "mp4" || extension == "webm" {
        PluginMediaKind::Video
    } else {
        PluginMediaKind::Image
    })
}

fn translation_base_tag(locale: &str) -> &str {
    locale.split('-').next().unwrap_or(locale)
}

/// Exact tag, then base tag; English always means the default fields.
fn translation_field<'a>(plugin: &'a Value, locale: &str, field: &str) -> Option<&'a Value> {
    let base = translation_base_tag(locale);
    if base.to_lowercase() == "en" {
        return None;
    }
    let translations = plugin.get("translations")?;
    [locale, base]
        .into_iter()
        .find_map(|tag| translations.get(tag)?.get(field))
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct LocalizedText {
    pub name: String,
    pub description: String,
}

pub fn plugin_localized_text(plugin: &Value, locale: &str) -> LocalizedText {
    let field = |key: &str| {
        translation_field(plugin, locale, key)
            .unwrap_or(&plugin[key])
            .as_str()
            .unwrap_or_default()
            .to_owned()
    };
    LocalizedText {
        name: field("name"),
        description: field("description"),
    }
}

/// The localized list, or `None` when the default `media` applies.
fn localized_media<'a>(plugin: &'a Value, locale: &str) -> Option<&'a [Value]> {
    translation_field(plugin, locale, "media")
        .map(items)
        .filter(|media| !media.is_empty())
}

pub fn plugin_localized_media<'a>(plugin: &'a Value, locale: &str) -> Vec<&'a str> {
    localized_media(plugin, locale)
        .unwrap_or_else(|| items(&plugin["media"]))
        .iter()
        .filter_map(Value::as_str)
        .collect()
}

/// The first allowed image in `locale`, else the first of the default media.
pub fn plugin_first_media_image<'a>(
    plugin: &'a Value,
    locale: &str,
    is_allowed_url: Option<&dyn Fn(&str) -> bool>,
) -> Option<&'a str> {
    let image = |media: &'a [Value]| {
        media.iter().filter_map(Value::as_str).find(|url| {
            is_allowed_url.is_none_or(|allowed| allowed(url))
                && plugin_media_kind(url) == Some(PluginMediaKind::Image)
        })
    };
    localized_media(plugin, locale)
        .and_then(image)
        .or_else(|| image(items(&plugin["media"])))
}

pub fn plugin_has_media_url(plugin: &Value, url: &str) -> bool {
    let holds = |media: &Value| items(media).iter().any(|item| item.as_str() == Some(url));
    holds(&plugin["media"])
        || plugin["translations"]
            .as_object()
            .is_some_and(|translations| translations.values().any(|entry| holds(&entry["media"])))
}

pub fn plugin_health_score(grade: &str) -> u8 {
    match grade {
        "excellent" => 4,
        "good" => 3,
        "low" => 1,
        _ => 2,
    }
}

pub fn plugin_health_tone(grade: &str) -> &'static str {
    match grade {
        "excellent" | "good" => "success",
        "low" => "danger",
        _ => "warning",
    }
}

pub fn plugin_review_tone(status: &str) -> &'static str {
    match status {
        "passed" => "success",
        "passed_with_notes" => "warning",
        _ => "danger",
    }
}

fn present(value: &Value) -> Option<&Value> {
    Some(value).filter(|value| !value.is_null())
}

/// The Health and Review meters; a meter is absent without scorecard data.
pub fn plugin_scorecard_glance(listing: &Value, detail: Option<&Value>) -> Value {
    let summary = &listing["scorecardSummary"];
    let detail = detail.unwrap_or(&Value::Null);
    let grade = present(&detail["health"]["grade"])
        .or_else(|| present(&summary["health"]["grade"]))
        .and_then(Value::as_str)
        .filter(|grade| !grade.is_empty());
    let review = present(&detail["review"]).or_else(|| present(&summary["review"]));
    let mut glance = Map::new();
    if let Some(grade) = grade {
        glance.insert(
            "health".to_owned(),
            json!({
                "grade": grade,
                "score": plugin_health_score(grade),
                "tone": plugin_health_tone(grade),
            }),
        );
    }
    if let Some(review) = review {
        glance.insert(
            "review".to_owned(),
            json!({
                "status": review["status"],
                "score": review["score"],
                "tone": plugin_review_tone(review["status"].as_str().unwrap_or_default()),
            }),
        );
    }
    Value::Object(glance)
}

/// Review notes affecting the listing, preferring the full detail when loaded.
pub fn plugin_review_note_count(listing: &Value, detail: Option<&Value>) -> u64 {
    match detail.and_then(|detail| present(&detail["review"])) {
        Some(review) => items(&review["notes"]).len() as u64,
        None => listing["scorecardSummary"]["review"]["noteCount"]
            .as_u64()
            .unwrap_or(0),
    }
}

/// Only `https:` URLs, serialized as `URL.toString` does.
pub fn plugin_safe_https_url(value: &str) -> Option<String> {
    Url::parse(value)
        .ok()
        .filter(|url| url.scheme() == "https")
        .map(String::from)
}

pub fn plugin_safe_links(plugin: &Value) -> Vec<Value> {
    items(&plugin["links"])
        .iter()
        .filter_map(|entry| {
            let url = plugin_safe_https_url(entry["url"].as_str()?)?;
            let mut link = json!({ "label": entry["label"], "url": url });
            if let Some(icon) = entry.get("icon") {
                link["icon"] = icon.clone();
            }
            Some(link)
        })
        .collect()
}

fn funding_platform_alias(key: &str) -> Option<&'static str> {
    Some(match key {
        "github" | "githubsponsors" | "gh" | "ghsponsors" => "github",
        "kofi" => "kofi",
        "buymeacoffee" | "bmc" => "buymeacoffee",
        "opencollective" | "oc" => "opencollective",
        "patreon" => "patreon",
        "polar" | "polarsh" => "polar",
        "liberapay" => "liberapay",
        "paypal" | "paypalme" => "paypal",
        _ => return None,
    })
}

const CASE_INSENSITIVE_FUNDING_HOSTS: [&str; 10] = [
    "github.com",
    "ko-fi.com",
    "buymeacoffee.com",
    "buymeacoff.ee",
    "opencollective.com",
    "patreon.com",
    "polar.sh",
    "liberapay.com",
    "paypal.me",
    "paypal.com",
];

fn bare_host(url: &Url) -> String {
    let host = url.host_str().unwrap_or_default();
    host.strip_prefix("www.").unwrap_or(host).to_lowercase()
}

fn funding_platform_from_url(url: &str) -> Option<&'static str> {
    let url = Url::parse(url).ok()?;
    let path = url.path().to_lowercase();
    Some(match bare_host(&url).as_str() {
        "github.com" => {
            let mut segments = path.split('/').filter(|segment| !segment.is_empty());
            return (segments.next() == Some("sponsors") && segments.next().is_some())
                .then_some("github");
        }
        "ko-fi.com" => "kofi",
        "buymeacoffee.com" | "buymeacoff.ee" => "buymeacoffee",
        "opencollective.com" => "opencollective",
        "patreon.com" => "patreon",
        "polar.sh" => "polar",
        "liberapay.com" => "liberapay",
        "paypal.me" => "paypal",
        "paypal.com"
            if ["/paypalme/", "/donate", "/cgi-bin/webscr"]
                .iter()
                .any(|prefix| path.starts_with(prefix)) =>
        {
            "paypal"
        }
        _ => return None,
    })
}

/// A known platform key from the platform string, else from the URL.
pub fn normalize_plugin_funding_platform(
    platform: Option<&str>,
    url: Option<&str>,
) -> Option<&'static str> {
    let key: String = platform
        .map(|platform| trim(platform).to_lowercase())
        .unwrap_or_default()
        .chars()
        .filter(|c| c.is_ascii_lowercase() || c.is_ascii_digit())
        .collect();
    funding_platform_alias(&key).or_else(|| url.and_then(funding_platform_from_url))
}

fn canonical_funding_url_key(url: &str) -> Option<String> {
    let url = Url::parse(url).ok()?;
    let hostname = bare_host(&url);
    let trimmed = url.path().trim_end_matches('/');
    let path = if CASE_INSENSITIVE_FUNDING_HOSTS.contains(&hostname.as_str()) {
        trimmed.to_lowercase()
    } else {
        trimmed.to_owned()
    };
    let port = url
        .port()
        .map_or_else(String::new, |port| format!(":{port}"));
    let search = url
        .query()
        .filter(|query| !query.is_empty())
        .map_or_else(String::new, |query| format!("?{query}"));
    let hash = url
        .fragment()
        .filter(|fragment| !fragment.is_empty())
        .map_or_else(String::new, |fragment| format!("#{fragment}"));
    Some(format!("{hostname}{port}{path}{search}{hash}"))
}

/// Every `https:` funding link, deduplicated by canonical URL in first-seen order.
pub fn plugin_funding_links(plugin: &Value) -> Vec<Value> {
    let mut seen = HashSet::new();
    items(&plugin["funding"])
        .iter()
        .filter_map(|entry| {
            let url = plugin_safe_https_url(entry["url"].as_str()?)?;
            if !seen.insert(canonical_funding_url_key(&url)?) {
                return None;
            }
            let platform =
                normalize_plugin_funding_platform(entry["platform"].as_str(), Some(&url));
            let label = entry["label"].as_str().map(trim).filter(|l| !l.is_empty());
            let mut link = json!({ "url": url });
            if let Some(platform) = platform {
                link["platform"] = platform.into();
            }
            if let Some(label) = label {
                link["label"] = label.into();
            }
            Some(link)
        })
        .collect()
}

fn github_repo_slug(repository_url: &str) -> Option<String> {
    let location = parse_git_remote_location(repository_url)?;
    if !is_github_host(&location.host) {
        return None;
    }
    // A monorepo source points at the plugin's folder.
    let root: Vec<_> = location.path.split('/').take(2).collect();
    Some(parse_github_remote_identity(&root.join("/"))?.repo)
}

pub fn plugin_report_bug_url(repository_url: &str) -> Option<String> {
    github_repo_slug(repository_url).map(|repo| format!("https://github.com/{repo}/issues/new"))
}

pub fn plugin_releases_url(repository_url: &str) -> Option<String> {
    github_repo_slug(repository_url).map(|repo| format!("https://github.com/{repo}/releases"))
}

pub fn plugin_revision_destination_kind(revision: &Value) -> &'static str {
    if revision["kind"] == "npm" {
        "npm"
    } else if truthy(revision.get("tag")) {
        "release"
    } else if truthy(revision.get("commit")) {
        "commit"
    } else {
        "source"
    }
}

/// The badge of a revision row: its kind, plus the short commit of a tagged git revision.
pub fn plugin_revision_badge(revision: &Value) -> String {
    let kind = revision["kind"].as_str().unwrap_or_default();
    match revision["commit"].as_str() {
        Some(commit) if kind == "git" && truthy(revision.get("tag")) && !commit.is_empty() => {
            format!("git · {}", short_commit(commit))
        }
        _ => kind.to_owned(),
    }
}

fn short_commit(commit: &str) -> String {
    commit.chars().take(7).collect()
}

fn owner_of(plugin: &Value) -> &str {
    plugin["id"]
        .as_str()
        .unwrap_or_default()
        .split('/')
        .next()
        .unwrap_or_default()
}

/// Plugins in the directory under `owner`, at least one.
pub fn plugin_author_count(plugins: &[Value], owner: &str) -> usize {
    plugins
        .iter()
        .filter(|plugin| owner_of(plugin) == owner)
        .count()
        .max(1)
}

/// Related plugins: shared categories first, then same author, then installs.
pub fn select_related_plugins<'a>(
    plugins: &'a [Value],
    current: &Value,
    limit: usize,
    installs_by_id: Option<&Value>,
) -> Vec<&'a Value> {
    let categories: HashSet<_> = items(&current["categories"])
        .iter()
        .filter_map(Value::as_str)
        .collect();
    let mut scored: Vec<_> = plugins
        .iter()
        .filter(|candidate| candidate["id"] != current["id"])
        .map(|candidate| {
            let shared = items(&candidate["categories"])
                .iter()
                .filter_map(Value::as_str)
                .filter(|category| categories.contains(category))
                .count();
            let same_owner = usize::from(owner_of(candidate) == owner_of(current));
            let installs = installs_by_id
                .zip(candidate["id"].as_str())
                .and_then(|(all, id)| present(&all[id]))
                .unwrap_or(&candidate["installs"])
                .as_f64()
                .unwrap_or(0.0);
            (shared * 4 + same_owner * 2, installs, candidate)
        })
        .collect();
    // A stable sort keeps directory order among equals.
    scored.sort_by(|left, right| {
        Reverse(left.0)
            .cmp(&Reverse(right.0))
            .then_with(|| right.1.total_cmp(&left.1))
    });
    scored
        .into_iter()
        .take(limit)
        .map(|(_, _, candidate)| candidate)
        .collect()
}

/// Sets `key` unless the value is missing, as an `undefined` property is.
fn set(target: &mut Value, key: &str, value: Option<Value>) {
    if let Some(value) = value {
        target[key] = value;
    }
}

/// The published revisions, newest first, or the current pin when there is no history.
pub fn plugin_revisions(plugin: &Value) -> Vec<Value> {
    let history = items(&plugin["history"]);
    if !history.is_empty() {
        return history.to_vec();
    }
    let artifact = &plugin["artifact"];
    let repository = &plugin["repository"];
    let repository_url = repository["url"]
        .as_str()
        .unwrap_or_default()
        .trim_end_matches('/');
    let kind = artifact["kind"].as_str().unwrap_or_default();
    let version = artifact["version"].as_str().filter(|v| !v.is_empty());
    let package = artifact["package"].as_str().filter(|p| !p.is_empty());
    let published = plugin["updatedAt"].clone();
    match (kind, version) {
        ("npm", Some(version)) if package.is_some() => {
            let package = package.unwrap_or_default();
            let mut revision = json!({
                "label": version,
                "kind": "npm",
                "version": version,
                "publishedAt": published,
                "url": format!("https://www.npmjs.com/package/{package}/v/{version}"),
            });
            set(&mut revision, "commit", repository.get("commit").cloned());
            vec![revision]
        }
        ("release", Some(version)) => {
            let mut revision = json!({
                "label": version,
                "kind": "release",
                "version": version,
                "publishedAt": published,
            });
            set(&mut revision, "tag", artifact.get("tag").cloned());
            set(&mut revision, "commit", repository.get("commit").cloned());
            let url = repository["url"].as_str().and_then(plugin_safe_https_url);
            set(&mut revision, "url", url.map(Value::from));
            vec![revision]
        }
        _ => {
            let commit = present(&artifact["commit"])
                .or_else(|| present(&repository["commit"]))
                .and_then(Value::as_str);
            let pinned = commit.filter(|commit| !commit.is_empty());
            let label = pinned.map_or_else(
                || artifact["version"].as_str().unwrap_or(kind).to_owned(),
                short_commit,
            );
            let mut revision = json!({
                "label": label,
                "kind": kind,
                "publishedAt": published,
            });
            set(&mut revision, "commit", commit.map(Value::from));
            let url = match (pinned, github_repo_slug(repository_url)) {
                (Some(commit), Some(repo)) => {
                    Some(format!("https://github.com/{repo}/commit/{commit}"))
                }
                _ => plugin_safe_https_url(repository_url),
            };
            set(&mut revision, "url", url.map(Value::from));
            vec![revision]
        }
    }
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct PluginRegistryIdentity {
    pub url: String,
    pub id: String,
}

fn is_registry_id(id: &str) -> bool {
    PLUGIN_REGISTRY_ID_SCHEMA.validate(&Value::from(id)).is_ok()
}

/// `owner/name` against the configured registry, or a full `host/owner/name`.
/// `Err` where `new URL` throws on the host.
pub fn parse_plugin_registry_reference(
    source: &str,
    default_url: Option<&str>,
) -> Result<Option<PluginRegistryIdentity>, String> {
    let segments: Vec<_> = source.split('/').collect();
    if segments.len() == 2 && is_registry_id(source) {
        let configured = default_url.map(trim).filter(|url| !url.is_empty());
        return Ok(configured.map(|url| PluginRegistryIdentity {
            url: url.trim_end_matches('/').to_owned(),
            id: source.to_owned(),
        }));
    }
    let &[host, owner, name] = segments.as_slice() else {
        return Ok(None);
    };
    if !host.contains(['.', ':']) || host.contains(['@', '?', '#', '\\']) {
        return Ok(None);
    }
    let id = format!("{owner}/{name}");
    if !is_registry_id(&id) {
        return Ok(None);
    }
    let url = Url::parse(&format!("https://{host}")).map_err(|error| error.to_string())?;
    Ok(Some(PluginRegistryIdentity {
        url: url.origin().ascii_serialization(),
        id,
    }))
}
