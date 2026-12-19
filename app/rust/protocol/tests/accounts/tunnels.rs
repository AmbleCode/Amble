use amble_protocol::generated::messages::{
    SERVER_INFO_STATUS_PAYLOAD_SCHEMA, SESSION_INBOUND_MESSAGE_SCHEMA,
    SESSION_OUTBOUND_MESSAGE_SCHEMA, WORKSPACE_SCRIPT_PAYLOAD_SCHEMA,
};
use serde_json::{json, Value};

use crate::{accepts, with};

#[test]
fn accepts_tunnel_inbound_requests_and_outbound_responses_events() {
    for request in [
        json!({ "type": "tunnel.providers.list.request", "requestId": "req-1" }),
        json!({
            "type": "tunnel.exposure.open.request",
            "requestId": "req-2",
            "providerId": "cloudflared",
            "host": "127.0.0.1",
            "port": 4321,
            "label": "External MCP",
            "slug": "mcp",
        }),
        json!({ "type": "tunnel.exposure.close.request", "requestId": "req-3", "exposureId": "tun_1" }),
    ] {
        let parsed = accepts(&SESSION_INBOUND_MESSAGE_SCHEMA, request.clone());
        assert_eq!(parsed["type"], request["type"]);
    }
    let exposure = json!({
        "id": "tun_1",
        "providerId": "cloudflared",
        "target": { "host": "127.0.0.1", "port": 4321, "label": "External MCP", "slug": "mcp" },
        "state": "ready",
        "url": "https://demo.trycloudflare.com",
        "stability": "ephemeral",
        "detail": null,
        "error": null,
        "createdAt": "2026-11-27T10:00:00.000Z",
        "updatedAt": "2026-11-27T10:00:01.000Z",
    });
    for response in [
        json!({
            "type": "tunnel.exposures.list.response",
            "payload": { "requestId": "req-4", "exposures": [exposure], "subscriptionId": "sub-1" },
        }),
        json!({
            "type": "tunnel.exposure.changed",
            "payload": { "subscriptionId": "sub-1", "exposure": exposure },
        }),
        json!({
            "type": "tunnel.providers.list.response",
            "payload": {
                "requestId": "req-1",
                "providers": [
                    {
                        "id": "cloudflared",
                        "pluginId": "cloudflared-tunnel",
                        "label": "Cloudflare Tunnel",
                        "availability": { "status": "available", "detail": "cloudflared 2026.1.0" },
                    },
                    {
                        "id": "tailscale-funnel",
                        "pluginId": "tailscale-funnel",
                        "label": "Tailscale Funnel",
                        "availability": {
                            "status": "unavailable",
                            "reason": "tailscale CLI is not installed",
                            "installUrl": "https://tailscale.com/download",
                        },
                    },
                ],
            },
        }),
    ] {
        let parsed = accepts(&SESSION_OUTBOUND_MESSAGE_SCHEMA, response.clone());
        assert_eq!(parsed["type"], response["type"]);
    }
}

#[test]
#[ignore = "needs the messages hooks, ported by another domain"]
fn exposes_optional_server_info_features_tunnel_providers_while_remaining_backward_compatible() {
    let parse = |features: Value| {
        accepts(
            &SERVER_INFO_STATUS_PAYLOAD_SCHEMA,
            json!({
                "status": "server_info",
                "serverId": "srv_1",
                "hostname": "devbox",
                "version": "0.17.6",
                "features": features,
            }),
        )
    };
    let on = parse(json!({ "tunnelProviders": true }));
    assert_eq!(on["features"]["tunnelProviders"], true);
    assert!(parse(json!({}))["features"]
        .get("tunnelProviders")
        .is_none());
}

#[test]
fn parses_workspace_script_payload_with_optional_tunnel_state_and_remains_wire_compatible() {
    let base = json!({
        "scriptName": "web",
        "hostname": "web",
        "port": 3000,
        "lifecycle": "running",
        "health": "healthy",
    });
    let legacy = accepts(&WORKSPACE_SCRIPT_PAYLOAD_SCHEMA, base.clone());
    assert!(legacy.get("tunnel").is_none());
    let tunnel = json!({
        "exposureId": "service:wks_1:web",
        "providerId": "cloudflared",
        "state": "ready",
        "url": "https://demo.trycloudflare.com",
        "stability": "ephemeral",
        "detail": null,
        "error": null,
    });
    let with_tunnel = accepts(
        &WORKSPACE_SCRIPT_PAYLOAD_SCHEMA,
        with(
            &base,
            json!({
                "type": "service",
                "localProxyUrl": null,
                "publicProxyUrl": "https://demo.trycloudflare.com",
                "proxyUrl": "https://demo.trycloudflare.com",
                "tunnel": tunnel,
                "exitCode": null,
                "terminalId": "term-1",
            }),
        ),
    );
    assert_eq!(with_tunnel["tunnel"], tunnel);
    let with_null = accepts(
        &WORKSPACE_SCRIPT_PAYLOAD_SCHEMA,
        with(&base, json!({ "tunnel": null, "health": null })),
    );
    assert_eq!(with_null.get("tunnel"), Some(&Value::Null));
}
