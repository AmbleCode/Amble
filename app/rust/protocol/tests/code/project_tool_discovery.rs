//! `src/project-tool-discovery.test.ts`.

use amble_protocol::generated::messages::{
    SERVER_INFO_STATUS_PAYLOAD_SCHEMA as SERVER_INFO, SESSION_INBOUND_MESSAGE_SCHEMA as INBOUND,
    SESSION_OUTBOUND_MESSAGE_SCHEMA as OUTBOUND,
};
use amble_protocol::generated::project_tool_discovery::{
    PROJECT_TOOL_REGISTER_REQUEST_SCHEMA as REQUEST,
    PROJECT_TOOL_REGISTER_RESPONSE_SCHEMA as RESPONSE,
};
use amble_protocol::logic::code::project_tool_discovery::{
    is_installed_application_target, match_installed_project_tool,
};
use serde_json::json;

use crate::support::*;

/// TS: matches installed %s at %s with the explicit built-in profile
#[test]
fn matches_installed_tools() {
    for (name, target, tool, kind) in [
        (
            "Unity",
            "C:/Program Files/Unity/Editor/Unity.exe",
            "unity",
            "project",
        ),
        ("Unity", "/Applications/Unity/Unity.app", "unity", "project"),
        (
            "Adobe Photoshop",
            "C:\\Program Files\\Adobe\\Photoshop.exe",
            "photoshop",
            "file",
        ),
        (
            "Adobe Photoshop 2026",
            "/Applications/Adobe Photoshop 2026/Adobe Photoshop 2026.app",
            "photoshop",
            "file",
        ),
        ("Blender 4.4", "C:/Apps/blender.exe", "blender", "file"),
        ("Blender", "/Applications/Blender.app", "blender", "file"),
    ] {
        let found = match_installed_project_tool(name, target).expect(target);
        assert_eq!(found["projectTool"], tool);
        let launch = &found["projectLaunch"];
        assert_eq!(launch["target"], kind);
        match tool {
            "unity" => assert_eq!(launch["arguments"], json!(["-projectPath", "{project}"])),
            "photoshop" => assert_eq!(launch["extensions"], json!([".psd", ".psb"])),
            _ => assert_eq!(launch["arguments"], json!(["--disable-autoexec", "{file}"])),
        }
    }
}

/// TS: ignores relative commands, Linux binaries, launchers, installers, variants and display-name guesses
#[test]
fn ignores_everything_else() {
    for (name, target) in [
        ("Unity Hub", "C:/Apps/Unity Hub.exe"),
        ("Unity Hub", "/Applications/Unity Hub.app"),
        ("Photoshop Elements", "C:/Apps/Photoshop.exe"),
        (
            "Adobe Photoshop Elements",
            "/Applications/Adobe Photoshop Elements.app",
        ),
        ("Blender Installer", "C:/Apps/blender.exe"),
        ("Blender", "blender"),
        ("Blender", "/usr/bin/blender"),
        ("Blender", "C:/Apps/blender.exe --background"),
        ("Blender", "C:/Apps/blender.exe\0"),
        ("Blender", "C:/Apps/blender.lnk"),
        ("Unity", "C:/Apps/other.exe"),
        ("Photoshop", "/Applications/Other.app"),
        ("Blender", "C:/Apps/Blender.app"),
    ] {
        assert_eq!(match_installed_project_tool(name, target), None, "{target}");
    }
    let blender = || match_installed_project_tool("Blender", "/Applications/Blender.app").unwrap();
    let mut first = blender();
    first["projectLaunch"]["arguments"]
        .as_array_mut()
        .unwrap()
        .push(json!("changed"));
    assert_eq!(
        blender()["projectLaunch"]["arguments"],
        json!(["--disable-autoexec", "{file}"])
    );
}

/// TS: registration strictly accepts identities and returns only a saved opaque source
#[test]
fn registration_returns_only_an_opaque_source() {
    let request = json!({
        "type": "project.tools.register.request", "requestId": "register", "appId": "catalog-id",
        "projectId": "project",
    });
    assert_unchanged(&INBOUND, &request);
    assert_unchanged(
        &INBOUND,
        &with(&request, json!({ "applicationOnly": true })),
    );
    for extra in [
        json!({ "target": "C:/arbitrary.exe" }),
        json!({ "projectLaunch": {} }),
        json!({ "arguments": ["--python"] }),
        json!({ "applicationOnly": "true" }),
        json!({ "applicationOnly": false }),
    ] {
        assert_rejects(&REQUEST, &with(&request, extra));
    }
    let response = json!({
        "type": "project.tools.register.response",
        "payload": { "requestId": "register", "sourceId": "project-app-1" },
    });
    assert_unchanged(&OUTBOUND, &response);
    for patch in [
        json!({ "sourceId": "/private/path" }),
        json!({ "target": "private" }),
    ] {
        let payload = with(&response["payload"], patch);
        assert_rejects(&RESPONSE, &with(&response, json!({ "payload": payload })));
    }
}

/// TS: registration strictly accepts identities and returns only a saved opaque source
#[test]
#[ignore = "needs messages.transform.c9e215dc1f, ported with the messages domain"]
fn server_info_advertises_tool_discovery() {
    let new = parsed(
        &SERVER_INFO,
        &json!({
            "status": "server_info", "serverId": "host",
            "features": { "projectToolDiscovery": true },
        }),
    );
    assert_eq!(new["features"]["projectToolDiscovery"], true);
    let old = parsed(
        &SERVER_INFO,
        &json!({ "status": "server_info", "serverId": "old" }),
    );
    assert!(old["features"].get("projectToolDiscovery").is_none());
}

/// TS: explicit application-only browsing still rejects commands and non-native targets
#[test]
fn application_browsing_rejects_commands() {
    assert!(is_installed_application_target("C:/Apps/FreeCAD.exe"));
    assert!(is_installed_application_target("/Applications/FreeCAD.app"));
    for target in [
        "FreeCAD",
        "/usr/bin/freecad",
        "C:/Apps/freecad.exe --script",
        "C:/Apps/a.exe\0",
        "C:/Apps/a.app",
    ] {
        assert!(!is_installed_application_target(target), "{target}");
    }
}
