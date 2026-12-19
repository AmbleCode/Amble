use amble_protocol::generated::host_apps::*;
use amble_protocol::generated::messages::SERVER_INFO_STATUS_PAYLOAD_SCHEMA;
use amble_protocol::logic::accounts::{HOST_APPS_FEATURE, HOST_APPS_MAX, HOST_APP_ICON_MAX_CHARS};
use serde_json::{json, Value};

use crate::{accepts, rejects, with};

fn app(input: Value) -> Value {
    with(
        &json!({
            "id": "app-1",
            "name": "Unity",
            "target": "C:\\Program Files\\Unity\\Hub\\Editor\\Unity.exe",
        }),
        input,
    )
}

#[test]
fn keeps_the_feature_name_stable() {
    assert_eq!(HOST_APPS_FEATURE, "hostApps");
}

#[test]
fn accepts_an_app_with_and_without_an_icon() {
    accepts(&HOST_APP_SCHEMA, app(json!({})));
    accepts(
        &HOST_APP_SCHEMA,
        app(json!({ "iconDataUrl": "data:image/png;base64,iVBORw0KGgo=" })),
    );
}

#[test]
fn bounds_names_targets_and_icon_data() {
    rejects(&HOST_APP_SCHEMA, app(json!({ "name": "" })));
    rejects(&HOST_APP_SCHEMA, app(json!({ "name": "x".repeat(201) })));
    rejects(&HOST_APP_SCHEMA, app(json!({ "target": "x".repeat(501) })));
    let icon = format!(
        "data:image/png;base64,{}",
        "A".repeat(HOST_APP_ICON_MAX_CHARS)
    );
    rejects(&HOST_APP_SCHEMA, app(json!({ "iconDataUrl": icon })));
}

#[test]
fn bounds_the_catalog_size() {
    let too_many: Vec<Value> = (0..=HOST_APPS_MAX)
        .map(|index| app(json!({ "id": format!("app-{index}") })))
        .collect();
    rejects(
        &HOST_APPS_LIST_RESPONSE_SCHEMA,
        json!({
            "type": "host.apps.list.response",
            "payload": { "requestId": "req-1", "supported": true, "apps": too_many },
        }),
    );
}

#[test]
#[ignore = "needs the messages hooks, ported by another domain"]
fn parses_server_info_with_and_without_the_feature_flag() {
    let legacy = accepts(
        &SERVER_INFO_STATUS_PAYLOAD_SCHEMA,
        json!({ "status": "server_info", "serverId": "old-host" }),
    );
    assert!(legacy["features"].get("hostApps").is_none());
    let current = accepts(
        &SERVER_INFO_STATUS_PAYLOAD_SCHEMA,
        json!({ "status": "server_info", "serverId": "new-host", "features": { "hostApps": true } }),
    );
    assert_eq!(current["features"]["hostApps"], true);
}
