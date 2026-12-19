//! Counterpart of `tunnels.test.ts`.

use amble_protocol::generated::messages::{
    SERVER_INFO_STATUS_PAYLOAD_SCHEMA, SESSION_INBOUND_MESSAGE_SCHEMA,
    SESSION_OUTBOUND_MESSAGE_SCHEMA, WORKSPACE_SCRIPT_PAYLOAD_SCHEMA,
};
use serde_json::{json, Value};

fn inbound_type(input: Value) -> Value {
    SESSION_INBOUND_MESSAGE_SCHEMA.validate(&input).unwrap()["type"].clone()
}

fn outbound_type(input: Value) -> Value {
    SESSION_OUTBOUND_MESSAGE_SCHEMA.validate(&input).unwrap()["type"].clone()
}

#[test]
fn accepts_tunnel_inbound_requests_and_outbound_responses_events() {
    assert_eq!(
        inbound_type(json!({ "type": "tunnel.providers.list.request", "requestId": "req-1" })),
        "tunnel.providers.list.request"
    );
    assert_eq!(
        inbound_type(json!({
            "type": "tunnel.exposure.open.request",
            "requestId": "req-2",
            "providerId": "cloudflared",
            "host": "127.0.0.1",
            "port": 4321,
            "label": "External MCP",
            "slug": "mcp",
        })),
        "tunnel.exposure.open.request"
    );
    assert_eq!(
        inbound_type(json!({
            "type": "tunnel.exposure.close.request",
            "requestId": "req-3",
            "exposureId": "tun_1",
        })),
        "tunnel.exposure.close.request"
    );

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

    assert_eq!(
        outbound_type(json!({
            "type": "tunnel.exposures.list.response",
            "payload": {
                "requestId": "req-4",
                "exposures": [exposure],
                "subscriptionId": "sub-1",
            },
        })),
        "tunnel.exposures.list.response"
    );
    assert_eq!(
        outbound_type(json!({
            "type": "tunnel.exposure.changed",
            "payload": { "subscriptionId": "sub-1", "exposure": exposure },
        })),
        "tunnel.exposure.changed"
    );
    assert_eq!(
        outbound_type(json!({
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
        })),
        "tunnel.providers.list.response"
    );
}

#[test]
#[ignore = "needs the server_info transforms of the messages domain (messages.ts hooks)"]
fn exposes_optional_server_info_tunnel_providers_while_remaining_backward_compatible() {
    let providers = |features: Value| {
        SERVER_INFO_STATUS_PAYLOAD_SCHEMA
            .validate(&json!({
                "status": "server_info",
                "serverId": "srv_1",
                "hostname": "devbox",
                "version": "0.17.6",
                "features": features,
            }))
            .unwrap()["features"]
            .get("tunnelProviders")
            .cloned()
    };
    assert_eq!(
        providers(json!({ "tunnelProviders": true })),
        Some(json!(true))
    );
    assert_eq!(providers(json!({})), None);
}

#[test]
fn parses_workspace_script_payload_with_optional_tunnel_state_and_remains_wire_compatible() {
    let parse = |input: Value| WORKSPACE_SCRIPT_PAYLOAD_SCHEMA.validate(&input).unwrap();
    let legacy = parse(json!({
        "scriptName": "web",
        "hostname": "web",
        "port": 3000,
        "lifecycle": "running",
        "health": "healthy",
    }));
    assert_eq!(legacy.get("tunnel"), None);

    let tunnel = json!({
        "exposureId": "service:wks_1:web",
        "providerId": "cloudflared",
        "state": "ready",
        "url": "https://demo.trycloudflare.com",
        "stability": "ephemeral",
        "detail": null,
        "error": null,
    });
    let with_tunnel = parse(json!({
        "scriptName": "web",
        "type": "service",
        "hostname": "web",
        "port": 3000,
        "localProxyUrl": null,
        "publicProxyUrl": "https://demo.trycloudflare.com",
        "proxyUrl": "https://demo.trycloudflare.com",
        "tunnel": tunnel,
        "lifecycle": "running",
        "health": "healthy",
        "exitCode": null,
        "terminalId": "term-1",
    }));
    assert_eq!(with_tunnel["tunnel"], tunnel);

    let with_null_tunnel = parse(json!({
        "scriptName": "web",
        "hostname": "web",
        "port": 3000,
        "tunnel": null,
        "lifecycle": "running",
        "health": null,
    }));
    assert_eq!(with_null_tunnel.get("tunnel"), Some(&Value::Null));
}
