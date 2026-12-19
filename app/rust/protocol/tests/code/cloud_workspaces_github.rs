//! `src/cloud-workspaces.github.test.ts`.

use amble_protocol::generated::cloud_workspaces::{
    CLOUD_GITHUB_INSTALLATION_LIST_SCHEMA as LIST, CLOUD_GITHUB_INSTALL_INTENT_SCHEMA as INTENT,
    CLOUD_GITHUB_REMOVE_SCHEMA as REMOVE, CLOUD_WORKSPACE_BRIDGE_REQUEST_SCHEMA as BRIDGE,
};
use amble_protocol::logic::code::cloud_workspaces::{
    cloud_workspace_request_route as route, cloud_workspace_response as respond,
};
use serde_json::{json, Value};

use crate::support::*;

const EXPIRES: &str = "2026-11-16T05:10:00Z";

/// TS: accepts only a GitHub App install page
#[test]
fn accepts_only_an_install_page() {
    let intent = |url: &str| json!({ "url": url, "expiresAt": EXPIRES });
    let ok = "https://github.com/apps/amble-cloud/installations/new?state=gh1.abc.def";
    assert_eq!(parsed(&INTENT, &intent(ok))["url"], ok);
    for url in [
        "http://github.com/apps/amble-cloud/installations/new",
        "https://evil.example/apps/amble-cloud/installations/new",
        "https://github.com.evil.example/apps/amble-cloud/installations/new",
        "https://user:pass@github.com/apps/amble-cloud/installations/new",
        "https://github.com/login/oauth/authorize?client_id=x",
        "https://github.com/apps/amble-cloud",
        "https://github.com/apps/a/b/installations/new",
        "https://github.com/apps/amble-cloud/installations/new/extra",
        "javascript:alert(1)",
        "https://github.com@evil.example/apps/amble-cloud/installations/new",
    ] {
        assert_rejects(&INTENT, &intent(url));
    }
}

/// TS: rejects extra fields
#[test]
fn rejects_extra_fields() {
    assert_rejects(
        &INTENT,
        &json!({
            "url": "https://github.com/apps/amble-cloud/installations/new",
            "expiresAt": EXPIRES, "token": "x",
        }),
    );
}

/// TS: maps to the control routes and validates their replies
#[test]
fn maps_to_control_routes() {
    assert_eq!(
        route(&json!({ "action": "github" })),
        json!({ "method": "GET", "path": "/v1/cloud-workspaces/github" })
    );
    let install = route(&json!({ "action": "github-install", "requestId": "r1" }));
    assert_eq!(install["method"], "POST");
    assert_eq!(
        install["path"],
        "/v1/cloud-workspaces/github/install-intent"
    );
    assert_eq!(install["requestId"], "r1");
    let remove = route(&json!({
        "action": "github-remove", "requestId": "r2", "input": { "installationId": 42 },
    }));
    assert_eq!(remove["method"], "POST");
    assert_eq!(remove["path"], "/v1/cloud-workspaces/github/remove");
    assert_eq!(remove["body"], json!({ "installationId": 42 }));
    let installations = json!({ "installations": [
        { "installationId": 42, "login": "acme", "connectedAt": EXPIRES },
    ] });
    assert!(respond(&json!({ "action": "github" }), &installations).is_ok());
    let request = json!({
        "action": "github-remove", "requestId": "r", "input": { "installationId": 1 },
    });
    assert!(respond(&request, &json!({ "removed": false })).is_err());
}

/// TS: accepts the three requests and refuses malformed ones
#[test]
fn accepts_three_requests_and_refuses_malformed_ones() {
    let remove =
        |input: Value| json!({ "action": "github-remove", "requestId": "r2", "input": input });
    for request in [
        json!({ "action": "github" }),
        json!({ "action": "github-install", "requestId": "r1" }),
        remove(json!({ "installationId": 42 })),
    ] {
        assert_accepts(&BRIDGE, &request);
    }
    for request in [
        remove(json!({ "installationId": -1 })),
        remove(json!({ "installationId": 1, "extra": true })),
        json!({ "action": "github-remove", "input": { "installationId": 1 } }),
    ] {
        assert_rejects(&BRIDGE, &request);
    }
    assert_rejects(&REMOVE, &json!({ "installationId": 1.5 }));
}

/// TS: bounds the installation list
#[test]
fn bounds_the_installation_list() {
    let item = json!({ "installationId": 1, "login": "a", "connectedAt": EXPIRES });
    assert_accepts(&LIST, &json!({ "installations": vec![item.clone(); 20] }));
    assert_rejects(&LIST, &json!({ "installations": vec![item; 21] }));
}
