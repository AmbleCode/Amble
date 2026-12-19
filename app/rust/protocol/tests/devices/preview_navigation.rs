//! Counterpart of `preview_navigation` tests.

use amble_protocol::generated::preview_navigation::PREVIEW_NAVIGATION_PATH_SCHEMA as PATH;
use amble_protocol::generated::rendered_preview::RENDERED_PREVIEW_REQUEST_SCHEMA as REQUEST;
use amble_protocol::logic::devices::connect::preview::resolve_preview_navigation_url as resolve;
use serde_json::json;

use crate::client_preview::{parsed, rejects, with};

#[test]
fn preserves_the_page_query_and_fragment_under_the_admitted_origin() {
    assert_eq!(
        resolve(
            "http://private.localhost:4400",
            "/docs/a%20b.html?q=1#setup"
        )
        .as_deref(),
        Ok("http://private.localhost:4400/docs/a%20b.html?q=1#setup")
    );
}

#[test]
fn denies_a_path_that_could_escape_or_exceed_its_bound() {
    let long = format!("/{}", "a".repeat(4096));
    for path in [
        "https://example.com",
        "//example.com",
        "/\\example.com",
        "/\n/example.com",
        "docs/index.html",
        &long,
    ] {
        rejects(&PATH, &json!(path));
        assert_eq!(
            resolve("http://localhost:3000", path),
            Err("PREVIEW_ACCESS_DENIED")
        );
    }
}

#[test]
fn accepts_old_root_requests_and_the_optional_path_without_admitting_an_arbitrary_url() {
    let request = json!({
        "type": "lyre.preview.render.open",
        "credential": "credential",
        "token": "token",
        "width": 800,
        "height": 600,
    });
    parsed(&REQUEST, &request);
    parsed(
        &REQUEST,
        &with(&request, json!({ "initialPath": "/docs?q=1#top" })),
    );
    rejects(
        &REQUEST,
        &with(&request, json!({ "initialPath": "//localhost:9000/admin" })),
    );
    rejects(
        &REQUEST,
        &with(&request, json!({ "url": "http://localhost:9000" })),
    );
}
