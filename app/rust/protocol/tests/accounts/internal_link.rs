use amble_protocol::logic::accounts::{
    build_internal_link, build_internal_link_route, is_internal_link_target, parse_internal_link,
    InternalLinkTarget,
};
use serde_json::{json, Value};

fn agent(server_id: &str, agent_id: &str) -> InternalLinkTarget {
    InternalLinkTarget::Agent {
        server_id: server_id.into(),
        agent_id: agent_id.into(),
    }
}

fn route(route: &str) -> InternalLinkTarget {
    InternalLinkTarget::Route {
        route: route.into(),
    }
}

/// The untyped form of a target, as TypeScript passes it around.
fn wire(target: &InternalLinkTarget) -> Value {
    match target {
        InternalLinkTarget::Agent {
            server_id,
            agent_id,
        } => json!({ "kind": "agent", "serverId": server_id, "agentId": agent_id }),
        InternalLinkTarget::Workspace {
            server_id,
            workspace_id,
        } => json!({ "kind": "workspace", "serverId": server_id, "workspaceId": workspace_id }),
        InternalLinkTarget::Route { route } => json!({ "kind": "route", "route": route }),
    }
}

#[test]
fn round_trips_agent_workspace_and_static_top_level_targets() {
    let mut cases = vec![
        (
            agent("server/main", "agent 123"),
            "lyre://h/server%2Fmain/agent/agent%20123".to_owned(),
            "/h/server%2Fmain/agent/agent%20123".to_owned(),
        ),
        (
            InternalLinkTarget::Workspace {
                server_id: "srv-1".into(),
                workspace_id: "ws-42".into(),
            },
            "lyre://h/srv-1/workspace/ws-42".to_owned(),
            "/h/srv-1/workspace/ws-42".to_owned(),
        ),
    ];
    for path in [
        "/settings",
        "/settings/general",
        "/settings/notifications",
        "/sessions",
        "/schedules",
        "/open-project",
        "/new",
    ] {
        cases.push((route(path), format!("lyre:/{path}"), path.to_owned()));
    }
    for (target, link, path) in cases {
        assert_eq!(build_internal_link(&target), Ok(link.clone()));
        assert_eq!(build_internal_link_route(&target), Ok(path));
        assert_eq!(parse_internal_link(&link), Some(target.clone()));
        assert!(is_internal_link_target(&wire(&target)), "{link}");
    }
}

#[test]
fn accepts_every_scheme_the_app_has_used_and_builds_lyre_links() {
    for scheme in [
        "lyre",
        "amble",
        "amble-foundation",
        "lyre-foundation",
        "paseo",
    ] {
        assert_eq!(
            parse_internal_link(&format!("{scheme}://h/srv-1/agent/a-1")),
            Some(agent("srv-1", "a-1")),
            "{scheme}"
        );
    }
    assert_eq!(
        build_internal_link(&route("/settings/shared-chats")),
        Ok("lyre://settings/shared-chats".to_owned())
    );
}

#[test]
fn leaves_the_pairing_invitation_and_account_links_to_their_own_handlers() {
    for candidate in [
        "lyre://pair#offer=abc",
        "lyre://preview#invite=abc",
        "lyre://owner-lan#invite=abc",
        "lyre://account#signed-in",
        "lyre://account/callback?state=a&code=b",
        "lyre://new?text=hi",
    ] {
        assert_eq!(parse_internal_link(candidate), None, "{candidate}");
    }
}

#[test]
fn normalizes_uppercase_scheme_host_trailing_slashes_and_settings_section_casing() {
    for (link, target) in [
        ("PASEO://SETTINGS/GENERAL/", route("/settings/general")),
        ("PASEO://SESSIONS/", route("/sessions")),
        ("PASEO://H/srv-1/agent/a-1", agent("srv-1", "a-1")),
    ] {
        assert_eq!(parse_internal_link(link), Some(target), "{link}");
    }
}

#[test]
fn rejects_bundle_origin_pairing_links_query_hash_mutations_and_unknown_routes() {
    for candidate in [
        "paseo://app/",
        "paseo://app/h/srv/agent/a1",
        "paseo://app/settings",
        "paseo://pair#offer=abc",
        "paseo://pair#connect=abc",
        "paseo://pair",
        "paseo://h/srv/agent/a1?message=hello",
        "paseo://h/srv/agent/a1#frag",
        "paseo://h/srv/agent/a1/extra",
        "paseo://h/srv/workspace/ws1?open=terminal:t1",
        "paseo://h/srv/unknown/id",
        "paseo://h/srv",
        "paseo://settings/unknown-section",
        "paseo://settings/general/extra",
        "paseo://new?dir=/tmp",
        "paseo://sessions/extra",
        "paseo://unknown",
        "paseo://user@settings",
        "paseo://settings:8080",
        "https://h/srv/agent/a1",
        "paseo://h/%E0%A4%A/agent/a1",
        "not-a-url",
    ] {
        assert_eq!(parse_internal_link(candidate), None, "{candidate}");
    }
}

#[test]
fn validates_runtime_target_payloads() {
    for value in [
        json!(null),
        json!({}),
        json!({ "kind": "agent", "serverId": "", "agentId": "a" }),
        json!({ "kind": "workspace", "serverId": "s", "workspaceId": " " }),
        json!({ "kind": "route", "route": "/pair" }),
        json!({ "kind": "route", "route": "/settings/evil" }),
    ] {
        assert!(!is_internal_link_target(&value), "{value}");
    }
}
