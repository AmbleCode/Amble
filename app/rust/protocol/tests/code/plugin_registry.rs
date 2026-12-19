//! `src/plugin-registry.test.ts`.

use amble_protocol::generated::plugin_registry::{
    PLUGIN_LISTING_DETAIL_SCHEMA as LISTING_DETAIL, PLUGIN_LISTING_INDEX_SCHEMA as LISTING_INDEX,
    PLUGIN_REGISTRY_INDEX_SCHEMA as REGISTRY_INDEX, PUBLISHED_PLUGIN_DETAIL_SCHEMA as DETAIL,
};
use amble_protocol::logic::code::plugin_registry::*;
use serde_json::{json, Value};

use crate::support::*;

fn oid() -> String {
    "a".repeat(40)
}

fn legacy_plugin() -> Value {
    json!({
        "id": "acme/theme", "name": "Acme theme", "description": "A dark theme.",
        "categories": ["themes"], "author": { "github": "acme" },
        "repository": { "url": "https://github.com/acme/theme" },
        "artifact": { "kind": "git", "remote": "https://github.com/acme/theme", "commit": oid() },
        "media": [],
        "submittedAt": "2026-01-01T00:00:00.000Z", "reviewedAt": "2026-01-02T00:00:00.000Z",
        "updatedAt": "2026-01-02T00:00:00.000Z", "publishedAt": "2026-01-02T00:00:00.000Z",
    })
}

fn legacy_index() -> Value {
    json!({
        "schemaVersion": 1,
        "registry": { "name": "Paseo", "url": "https://plugins.paseo.sh" },
        "categories": [{ "slug": "themes", "label": "Themes" }],
        "plugins": [legacy_plugin()],
        "featured": [],
        "generatedAt": "2026-01-02T00:00:00.000Z",
    })
}

fn index_of(plugin: Value) -> Value {
    with(&legacy_index(), json!({ "plugins": [plugin] }))
}

/// TS: reads %s as %s from its path extension
#[test]
fn reads_the_media_kind_from_the_path() {
    use PluginMediaKind::{Image, Video};
    for (url, kind) in [
        ("https://cdn.example.com/a/preview.png", Image),
        ("https://cdn.example.com/a/preview.JPG", Image),
        ("https://cdn.example.com/a/preview.jpeg", Image),
        ("https://cdn.example.com/a/preview.webp", Image),
        ("https://cdn.example.com/a/preview.gif", Image),
        ("https://cdn.example.com/a/demo.mp4", Video),
        ("https://cdn.example.com/a/demo.WebM", Video),
        ("https://cdn.example.com/a/demo.mp4?raw=true#t=2", Video),
        ("https://cdn.example.com/mp4/preview.png?format=mp4", Image),
    ] {
        assert_eq!(plugin_media_kind(url), Some(kind), "{url}");
    }
}

/// TS: parses an index published before translations existed
#[test]
fn parses_an_index_without_translations() {
    let index = parsed(&REGISTRY_INDEX, &legacy_index());
    assert!(index["plugins"][0].get("translations").is_none());
}

/// TS: keeps per-language name and description, each optional
#[test]
fn keeps_optional_translated_text() {
    let translations =
        json!({ "zh-CN": { "description": "\u{6df1}\u{8272}\u{4e3b}\u{9898}\u{3002}" } });
    let plugin = with(&legacy_plugin(), json!({ "translations": translations }));
    let index = parsed(&REGISTRY_INDEX, &index_of(plugin));
    assert_eq!(index["plugins"][0]["translations"], translations);
}

/// TS: keeps optional per-language media arrays while older readers ignore them
#[test]
fn keeps_translated_media() {
    let translations = json!({ "zh-CN": {
        "description": "\u{6df1}\u{8272}\u{4e3b}\u{9898}\u{3002}",
        "media": ["https://cdn.example.com/zh-preview.png", "https://cdn.example.com/zh-demo.mp4"],
    } });
    let plugin = with(&legacy_plugin(), json!({ "translations": translations }));
    let index = parsed(&REGISTRY_INDEX, &index_of(plugin));
    assert_eq!(index["plugins"][0]["translations"], translations);
}

/// TS: keeps translated overviews on the detail document beside the English readme
#[test]
fn keeps_translated_overviews() {
    let overviews = json!({ "zh-CN": "# Acme \u{4e3b}\u{9898}" });
    let detail = parsed(
        &DETAIL,
        &with(
            &legacy_plugin(),
            json!({ "readme": "# Acme theme", "overviewTranslations": overviews }),
        ),
    );
    assert_eq!(detail["readme"], "# Acme theme");
    assert_eq!(detail["overviewTranslations"], overviews);
    let plain = parsed(&DETAIL, &with(&legacy_plugin(), json!({ "readme": "" })));
    assert!(plain.get("overviewTranslations").is_none());
}

/// TS: still requires the English name and description
#[test]
fn still_requires_english_text() {
    let translations = json!({ "zh-CN": { "name": "Acme \u{4e3b}\u{9898}" } });
    let nameless = with(
        &legacy_plugin(),
        json!({ "name": UNDEFINED, "translations": translations }),
    );
    assert_rejects(&REGISTRY_INDEX, &index_of(nameless));
}

/// TS: keep a listing whose artifact kind or index version the app does not know
#[test]
fn keeps_unknown_artifact_kinds_and_index_versions() {
    let future = with(
        &legacy_plugin(),
        json!({ "id": "acme/future", "artifact": { "kind": "oci", "image": "x" } }),
    );
    let index = parsed(
        &LISTING_INDEX,
        &with(
            &legacy_index(),
            json!({ "schemaVersion": 2, "plugins": [legacy_plugin(), future] }),
        ),
    );
    let kinds: Vec<_> = index["plugins"]
        .as_array()
        .unwrap()
        .iter()
        .map(|plugin| plugin["artifact"]["kind"].clone())
        .collect();
    assert_eq!(kinds, ["git", "oci"]);
}

/// TS: parses scorecard, history, author enrichment, links, funding, and requirements optionally
#[test]
fn parses_the_enriched_detail() {
    let signal = |id: &str, summary: &str| json!({ "id": id, "summary": summary });
    let detail = parsed(
        &LISTING_DETAIL,
        &with(
            &legacy_plugin(),
            json!({
                "requirements": { "paseo": ">=0.8.0" },
                "author": {
                    "github": "acme", "name": "Acme", "bio": "Builds developer plugins.",
                    "website": "https://acme.dev",
                },
                "links": [{ "label": "Docs", "url": "https://acme.dev/docs", "icon": "book" }],
                "funding": [{ "platform": "github", "url": "https://github.com/sponsors/acme" }],
                "scorecardSummary": {
                    "health": { "grade": "excellent" },
                    "review": { "status": "passed", "score": 4, "noteCount": 0 },
                },
                "readme": "# Acme theme",
                "health": {
                    "grade": "excellent",
                    "summary": "Actively maintained.",
                    "signals": [
                        signal("hygiene", "Overview, icon, and license present."),
                        signal("maintenance", "Updated 4 days ago."),
                        signal("responsiveness", "90% of issues closed."),
                        signal("adoption", "1.4k installs."),
                        {
                            "id": "custom-check", "label": "Custom signal",
                            "summary": "Falls through cleanly.",
                        },
                    ],
                },
                "review": {
                    "status": "passed", "score": 4,
                    "reviewedAt": "2026-11-27T00:00:00.000Z",
                    "reviewUrl": "https://github.com/getpaseo/plugins/pull/100",
                    "policyUrl": "https://example.com/review-policy",
                    "platforms": ["desktop", "web", "ios", "android"],
                    "notes": [],
                    "passed": [{ "id": "integrity", "summary": "Pinned artifact verified." }],
                    "capabilities": [{
                        "id": "cap.multi-host", "label": "Multi-host access",
                        "summary": "Reads workspaces across connected hosts.",
                        "details": "Calls getPaseoClient(serverId) in src/client/store.ts.",
                    }],
                },
                "history": [{
                    "label": "v1.0.0", "kind": "git", "commit": oid(), "tag": "v1.0.0",
                    "publishedAt": "2026-11-27T00:00:00.000Z",
                    "url": "https://github.com/acme/theme/releases/tag/v1.0.0",
                    "reviewUrl": "https://github.com/getpaseo/plugins/pull/100",
                }],
            }),
        ),
    );
    let length = |value: &Value| value.as_array().unwrap().len();
    assert_eq!(detail["health"]["grade"], "excellent");
    assert_eq!(length(&detail["health"]["signals"]), 5);
    assert_eq!(length(&detail["review"]["capabilities"]), 1);
    assert_eq!(length(&detail["history"]), 1);
    assert_eq!(detail["links"][0]["label"], "Docs");
    assert_eq!(detail["funding"][0]["platform"], "github");
}

/// TS: keeps listings parseable when the registry introduces a new health grade or review status
#[test]
fn keeps_new_health_grades_and_review_statuses() {
    let summary = json!({
        "health": { "grade": "stale" },
        "review": { "status": "flagged", "score": 1, "noteCount": 2 },
    });
    let plugin = with(&legacy_plugin(), json!({ "scorecardSummary": summary }));
    let index = parsed(&REGISTRY_INDEX, &index_of(plugin));
    let summary = &index["plugins"][0]["scorecardSummary"];
    assert_eq!(summary["health"]["grade"], "stale");
    assert_eq!(summary["review"]["status"], "flagged");
}

/// TS: allows only https URLs for safe links
#[test]
fn allows_only_https_links() {
    assert_eq!(
        plugin_safe_https_url("https://example.com/docs").as_deref(),
        Some("https://example.com/docs")
    );
    assert_eq!(plugin_safe_https_url("http://example.com"), None);
    assert_eq!(plugin_safe_https_url("javascript:alert(1)"), None);
    // TypeScript's `undefined` case has no `&str` form; the signature already excludes it.
}

/// TS: keeps all valid https action links and funding links without arbitrary caps
#[test]
fn keeps_every_valid_link() {
    let mut links: Vec<_> = (1..=7)
        .map(|i| json!({ "label": format!("Link {i}"), "url": format!("https://example.com/{i}") }))
        .collect();
    links.push(json!({ "label": "Bad", "url": "javascript:alert(1)" }));
    assert_eq!(plugin_safe_links(&json!({ "links": links })).len(), 7);
    let funding = json!({ "funding": [
        { "platform": "github", "url": "https://github.com/sponsors/acme" },
        { "platform": "opencollective", "url": "https://opencollective.com/acme", "label": "OC" },
        { "platform": "bad", "url": "http://insecure.example.com" },
    ] });
    assert_eq!(plugin_funding_links(&funding).len(), 2);
}

/// TS: normalizes funding platforms across aliases and URLs and deduplicates links
#[test]
fn normalizes_funding_platforms_and_deduplicates() {
    for (platform, url, expected) in [
        (
            Some("GITHUB"),
            Some("https://github.com/sponsors/acme"),
            Some("github"),
        ),
        (Some("KO_FI"), None, Some("kofi")),
        (Some("BUY_ME_A_COFFEE"), None, Some("buymeacoffee")),
        (Some("bmc"), None, Some("buymeacoffee")),
        (Some("OPEN_COLLECTIVE"), None, Some("opencollective")),
        (Some("patreon"), None, Some("patreon")),
        (Some("polar.sh"), None, Some("polar")),
        (Some("liberapay"), None, Some("liberapay")),
        (
            Some("CUSTOM"),
            Some("https://www.paypal.com/paypalme/acme"),
            Some("paypal"),
        ),
        (None, Some("https://paypal.me/acme"), Some("paypal")),
        (
            Some("individual"),
            Some("https://ko-fi.com/acme"),
            Some("kofi"),
        ),
        (Some("CUSTOM"), Some("https://ifdian.net/a/xrsec"), None),
        (None, Some("https://example.com/sponsor"), None),
        (
            Some("constructor"),
            Some("https://example.com/sponsor"),
            None,
        ),
        (
            Some("toString"),
            Some("https://ko-fi.com/acme"),
            Some("kofi"),
        ),
    ] {
        assert_eq!(
            normalize_plugin_funding_platform(platform, url),
            expected,
            "{platform:?} {url:?}"
        );
    }
    let funding = json!({ "funding": [
        { "platform": "GITHUB", "url": "https://github.com/sponsors/Acme/", "label": "  Sponsor  " },
        { "platform": "github", "url": "https://www.github.com/sponsors/acme" },
        { "platform": "CUSTOM", "url": "https://www.paypal.com/paypalme/acme" },
        { "platform": "CUSTOM", "url": "https://ifdian.net/a/xrsec" },
        { "url": "https://buymeacoff.ee/acme", "label": "   " },
        { "url": "https://example.com/#/donate/alice" },
        { "url": "https://example.com/#/donate/bob" },
        { "url": "https://example.com:8443/donate" },
        { "url": "https://example.com/donate" },
    ] });
    assert_eq!(
        Value::from(plugin_funding_links(&funding)),
        json!([
            { "url": "https://github.com/sponsors/Acme/", "platform": "github", "label": "Sponsor" },
            { "url": "https://www.paypal.com/paypalme/acme", "platform": "paypal" },
            { "url": "https://ifdian.net/a/xrsec" },
            { "url": "https://buymeacoff.ee/acme", "platform": "buymeacoffee" },
            { "url": "https://example.com/#/donate/alice" },
            { "url": "https://example.com/#/donate/bob" },
            { "url": "https://example.com:8443/donate" },
            { "url": "https://example.com/donate" },
        ])
    );
}

/// TS: never fabricates a passing review when scorecard data is absent
#[test]
fn never_fabricates_a_passing_review() {
    let empty = json!({});
    assert_eq!(plugin_scorecard_glance(&empty, None), json!({}));
    assert_eq!(plugin_review_note_count(&empty, None), 0);

    let detail = json!({ "review": {
        "status": "passed_with_notes", "score": 3,
        "notes": [{ "id": "n1", "summary": "Caveat" }], "passed": [], "capabilities": [],
    } });
    let good = json!({ "scorecardSummary": { "health": { "grade": "good" } } });
    assert_eq!(
        plugin_scorecard_glance(&good, Some(&detail)),
        json!({
            "health": { "grade": "good", "score": 3, "tone": "success" },
            "review": { "status": "passed_with_notes", "score": 3, "tone": "warning" },
        })
    );
    let passed = json!({ "scorecardSummary": {
        "review": { "status": "passed", "score": 4, "noteCount": 0 },
    } });
    assert_eq!(plugin_review_note_count(&passed, Some(&detail)), 1);
    assert_eq!(plugin_health_score("low"), 1);
    assert_eq!(plugin_health_tone("fair"), "warning");
    assert_eq!(plugin_review_tone("unreviewed"), "danger");
}

/// TS: derives GitHub issue and release URLs and classifies revisions from fields
#[test]
fn derives_github_urls_and_classifies_revisions() {
    let tree = "https://github.com/acme/monorepo/tree/HEAD/packages/theme";
    assert_eq!(
        plugin_report_bug_url(tree).as_deref(),
        Some("https://github.com/acme/monorepo/issues/new")
    );
    assert_eq!(
        plugin_releases_url(tree).as_deref(),
        Some("https://github.com/acme/monorepo/releases")
    );
    assert_eq!(plugin_report_bug_url("https://gitlab.com/acme/theme"), None);
    assert_eq!(plugin_releases_url("https://gitlab.com/acme/theme"), None);

    for (revision, kind) in [
        (json!({ "kind": "npm" }), "npm"),
        (
            json!({ "kind": "git", "tag": "v1.0.0", "commit": oid() }),
            "release",
        ),
        (json!({ "kind": "git", "commit": oid() }), "commit"),
        (json!({ "kind": "oci" }), "source"),
    ] {
        assert_eq!(plugin_revision_destination_kind(&revision), kind);
    }
    let tagged = json!({ "kind": "git", "tag": "v1.0.0", "commit": "1234567890" });
    assert_eq!(plugin_revision_badge(&tagged), "git \u{b7} 1234567");
    assert_eq!(plugin_revision_badge(&json!({ "kind": "npm" })), "npm");
    let authors = [
        json!({ "id": "alice/a" }),
        json!({ "id": "alice/b" }),
        json!({ "id": "bob/c" }),
    ];
    assert_eq!(plugin_author_count(&authors, "alice"), 2);
}

/// TS: ranks related plugins by shared categories, then author, then installs
#[test]
fn ranks_related_plugins() {
    let plugin = |id: &str, categories: &[&str], installs: u32| json!({ "id": id, "categories": categories, "installs": installs });
    let current = plugin("alice/radar", &["git", "sidebar"], 500);
    let candidates = [
        current.clone(),
        plugin("bob/theme", &["themes"], 5000),
        plugin("alice/other", &["themes"], 10),
        plugin("carol/git-ui", &["git", "sidebar"], 200),
        plugin("dave/git-only", &["git"], 900),
    ];
    let ids: Vec<_> = select_related_plugins(&candidates, &current, 3, None)
        .iter()
        .map(|plugin| plugin["id"].clone())
        .collect();
    assert_eq!(ids, ["carol/git-ui", "dave/git-only", "alice/other"]);
}

/// TS: falls back to current artifact pin when revision history is omitted
#[test]
fn falls_back_to_the_current_pin() {
    let commit = "0123456789abcdef0123456789abcdef01234567";
    let plugin = json!({
        "artifact": { "kind": "git", "commit": commit },
        "repository": { "url": "https://github.com/acme/theme" },
        "updatedAt": "2026-11-27T00:00:00.000Z",
    });
    assert_eq!(
        Value::from(plugin_revisions(&plugin)),
        json!([{
            "label": "0123456", "kind": "git", "commit": commit,
            "publishedAt": "2026-11-27T00:00:00.000Z",
            "url": format!("https://github.com/acme/theme/commit/{commit}"),
        }])
    );
}

/// TS: resolves localized listing text and media with exact -> base tag -> default fallback and keeps English default
#[test]
fn resolves_localized_text_and_media() {
    let en_img = "https://cdn.example.com/en-1.png";
    let en_vid = "https://cdn.example.com/en-demo.mp4";
    let zh_cn_img = "https://cdn.example.com/zh-cn.png";
    let fr_img = "https://cdn.example.com/fr.png";
    let fr_ca_vid = "https://cdn.example.com/fr-ca.mp4";
    let translated = with(
        &legacy_plugin(),
        json!({
            "media": [en_vid, en_img],
            "translations": {
                "en": {
                    "name": "Ignored English", "description": "Ignored description",
                    "media": ["https://cdn.example.com/should-not-win.png"],
                },
                "zh-CN": { "name": "\u{7b80}\u{4f53}\u{540d}\u{79f0}", "media": [zh_cn_img] },
                "fr": { "name": "Fran\u{e7}ais", "media": [fr_img] },
                "fr-CA": { "media": [fr_ca_vid] },
                "ja": { "description": "\u{65e5}\u{672c}\u{8a9e}", "media": [] },
            },
        }),
    );
    for (locale, name) in [
        ("en", "Acme theme"),
        ("en-US", "Acme theme"),
        ("fr-CA", "Fran\u{e7}ais"),
    ] {
        let text = plugin_localized_text(&translated, locale);
        assert_eq!(
            (text.name.as_ref(), text.description.as_ref()),
            (name, "A dark theme."),
            "{locale}"
        );
    }
    let english = vec![en_vid, en_img];
    for (locale, media) in [
        ("en", english.clone()),
        ("en-US", english.clone()),
        ("zh-CN", vec![zh_cn_img]),
        ("fr-BE", vec![fr_img]),
        ("ja", english.clone()),
        ("ko", english.clone()),
    ] {
        assert_eq!(
            plugin_localized_media(&translated, locale),
            media,
            "{locale}"
        );
    }
    let media_plugin = |translations: Value| {
        with(
            &legacy_plugin(),
            json!({ "media": [en_img], "translations": translations }),
        )
    };
    let empty_exact =
        media_plugin(json!({ "zh-CN": { "media": [] }, "zh": { "media": [zh_cn_img] } }));
    assert_eq!(plugin_localized_media(&empty_exact, "zh-CN"), [en_img]);

    for (locale, image) in [("en", en_img), ("zh-CN", zh_cn_img), ("fr-CA", en_img)] {
        assert_eq!(
            plugin_first_media_image(&translated, locale, None),
            Some(image),
            "{locale}"
        );
    }
    let https = |url: &str| url.starts_with("https://");
    let with_data =
        media_plugin(json!({ "zh-CN": { "media": ["data:image/png;base64,AAAA", zh_cn_img] } }));
    assert_eq!(
        plugin_first_media_image(&with_data, "zh-CN", Some(&https)),
        Some(zh_cn_img)
    );
    let relative = media_plugin(json!({ "zh-CN": { "media": ["./relative.png"] } }));
    assert_eq!(
        plugin_first_media_image(&relative, "zh-CN", Some(&https)),
        Some(en_img)
    );

    for url in [en_img, zh_cn_img, fr_ca_vid] {
        assert!(plugin_has_media_url(&translated, url), "{url}");
    }
    assert!(!plugin_has_media_url(
        &translated,
        "https://cdn.example.com/other.png"
    ));
}
