use amble_protocol::generated::messages::SERVER_INFO_STATUS_PAYLOAD_SCHEMA;
use serde_json::{json, Value};

use crate::{accepts, rejects};

fn base(cloud: Option<Value>) -> Value {
    let mut value = json!({ "status": "server_info", "serverId": "srv-1" });
    if let Some(cloud) = cloud {
        value["cloudComputer"] = cloud;
    }
    value
}

#[test]
#[ignore = "needs the messages hooks, ported by another domain"]
fn round_trips_without_cloud_computer() {
    let parsed = accepts(&SERVER_INFO_STATUS_PAYLOAD_SCHEMA, base(None));
    assert!(parsed.get("cloudComputer").is_none());
}

#[test]
#[ignore = "needs the messages hooks, ported by another domain"]
fn round_trips_with_cloud_computer() {
    let cloud = json!({ "id": "cloud-1", "name": "Dev box" });
    let parsed = accepts(
        &SERVER_INFO_STATUS_PAYLOAD_SCHEMA,
        base(Some(cloud.clone())),
    );
    assert_eq!(parsed["cloudComputer"], cloud);
}

#[test]
fn rejects_malformed_or_extra_cloud_computer_fields() {
    for cloud in [
        json!({ "id": "", "name": "x" }),
        json!({ "id": "c1", "name": "x", "token": "t" }),
    ] {
        rejects(&SERVER_INFO_STATUS_PAYLOAD_SCHEMA, base(Some(cloud)));
    }
}
