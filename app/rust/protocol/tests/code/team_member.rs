//! `src/team-member.test.ts`.

use amble_protocol::logic::code::team_member::{
    decode_team_computer_link as decode, encode_team_computer_link as encode,
};
use serde_json::json;

use crate::support::*;

/// `Buffer.alloc(32, fill).toString("base64")` for the two fills the test uses.
const KEY_ONE: &str = "AQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQE=";
const KEY_TWO: &str = "AgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgI=";

/// TS: a computer link names exactly one computer
#[test]
#[ignore = "needs owner_route.refine.a211bb3140, ported with the devices domain"]
fn a_computer_link_names_one_computer() {
    let relay = json!({
        "serverId": "host-1", "daemonPublicKeyB64": KEY_ONE,
        "relayEndpoint": "relay.example.test:443", "relayUseTls": true,
    });
    let lan = json!({
        "kind": "lyre-owner-lan-v1", "serverId": "host-1", "daemonPublicKeyB64": KEY_ONE,
        "endpoint": { "address": "192.168.1.20", "port": 6000 },
    });
    let link = encode(&json!({ "label": "Desk", "lan": lan }));
    assert_eq!(decode(&link).unwrap()["label"], "Desk");
    for other in [
        json!({ "serverId": "mallory" }),
        json!({ "daemonPublicKeyB64": KEY_TWO }),
    ] {
        let link = encode(&json!({ "label": "Desk", "relay": relay, "lan": with(&lan, other) }));
        assert_eq!(decode(&link), Err("TEAM_COMPUTER_LINK_INVALID"));
    }
}
