//! Counterpart of `stream-engine.owner-desktop.test.ts`.

use amble_protocol::generated::stream_engine as schemas;
use serde_json::json;

use crate::direct_input::support::*;

#[test]
fn owner_secure_desktop_is_an_optional_host_to_engine_authority_field() {
    let schema = &schemas::STREAM_ENGINE_OPEN_REQUEST_SCHEMA;
    let legacy = json!({
        "type": "stream.engine.open.request",
        "requestId": "one",
        "sessionId": "one",
        "sourceId": "screen-1",
        "grant": "view",
    });
    assert_eq!(parsed(schema, &legacy).get("allowSecureDesktop"), None);
    let allowed = with(&legacy, json!({ "allowSecureDesktop": true }));
    assert_eq!(parsed(schema, &allowed)["allowSecureDesktop"], true);
    let owner = json!({ "allowSecureDesktop": "owner" });
    rejects(schema, &with(&legacy, owner));
}
