//! `src/local-publish.test.ts`.

use amble_protocol::generated::build_download::{
    BUILD_DOWNLOAD_FILES_RESULT_SCHEMA as FILES, BUILD_DOWNLOAD_REQUEST_SCHEMA as DOWNLOAD,
};
use amble_protocol::generated::local_publish::{
    LOCAL_PUBLISH_CONFIGURATION_SCHEMA as CONFIG, LOCAL_PUBLISH_DOWNLOAD_CHUNK_SCHEMA as CHUNK,
    LOCAL_PUBLISH_REQUEST_SCHEMA as REQUEST,
};
use amble_protocol::generated::messages::{
    SERVER_INFO_STATUS_PAYLOAD_SCHEMA as SERVER_INFO, SESSION_INBOUND_MESSAGE_SCHEMA as INBOUND,
    SESSION_OUTBOUND_MESSAGE_SCHEMA as OUTBOUND, WS_OUTBOUND_MESSAGE_SCHEMA,
};
use amble_protocol::logic::code::local_publish::{local_publish_message, LOCAL_PUBLISH_MESSAGES};
use serde_json::{json, Value};

use crate::support::*;

fn config() -> Value {
    json!({
        "appId": "my-app", "name": "My app", "mode": "static", "outputDirectory": "dist",
        "cadence": { "kind": "manual" },
    })
}

fn wire() -> Value {
    json!({
        "type": "publish.local.request", "requestId": "req", "operation": "configure",
        "workspaceId": "workspace", "expectedRevision": 0, "config": config(),
    })
}

/// TS: registers additive operations and generated outbound validation without mutation
#[test]
fn registers_operations_without_mutation() {
    assert_unchanged(&INBOUND, &wire());
    let response = json!({
        "type": "publish.local.response",
        "payload": {
            "requestId": "req", "operation": "inspect", "workspaceId": "workspace",
            "snapshot": {
                "workspaceId": "workspace", "revision": 0, "apps": [], "suggestions": [],
            },
        },
    });
    assert_unchanged(&OUTBOUND, &response);
    assert_unchanged(&WS_OUTBOUND_MESSAGE_SCHEMA, &session(response.clone()));
    let mut leaking = response;
    leaking["payload"]["port"] = json!(1234);
    assert_outbound(&session(leaking), false);
}

/// TS: keeps old server info valid and only advertises an optional feature
#[test]
#[ignore = "needs messages.transform.c9e215dc1f and .0dd6caa26f, ported with the messages domain"]
fn old_server_info_stays_valid() {
    let old = json!({
        "status": "server_info", "serverId": "host", "hostname": null, "version": null,
    });
    assert!(parsed(&SERVER_INFO, &old)["features"]
        .get("localPublish")
        .is_none());
    let publishing = with(&old, json!({ "features": { "localPublish": true } }));
    assert_eq!(
        parsed(&SERVER_INFO, &publishing)["features"]["localPublish"],
        true
    );
}

/// TS: rejects escaped/private output %s
#[test]
fn rejects_escaped_or_private_output() {
    for output in [
        ".",
        "../dist",
        "dist/../private",
        "/dist",
        "C:/dist",
        "dist\\files",
        "dist//files",
        "dist/.env.local",
        ".git/output",
        "dist\nsecret",
    ] {
        assert_rejects(
            &CONFIG,
            &with(&config(), json!({ "outputDirectory": output })),
        );
    }
}

/// TS: allows a reviewed standalone server without misclassifying it as static
#[test]
fn allows_a_reviewed_standalone_server() {
    let start = json!({ "command": "node", "args": ["server.js"] });
    let server = with(
        &config(),
        json!({
            "mode": "server", "outputDirectory": ".next/standalone", "startCommand": start,
            "healthPath": "/health",
        }),
    );
    assert_unchanged(&CONFIG, &server);
    for invalid in [
        with(&server, json!({ "spaFallback": true })),
        with(&config(), json!({ "startCommand": start })),
        with(&server, json!({ "startCommand": UNDEFINED })),
    ] {
        assert_rejects(&CONFIG, &invalid);
    }
}

/// TS: rejects a nonlocal health path %s
#[test]
fn rejects_a_nonlocal_health_path() {
    for path in [
        "https://remote.test/health",
        "//remote.test/health",
        "/health#fragment",
        "/health\r\n",
    ] {
        let server = with(
            &config(),
            json!({
                "mode": "server", "startCommand": { "command": "node", "args": [] },
                "healthPath": path,
            }),
        );
        assert_rejects(&CONFIG, &server);
    }
}

/// TS: bounds cadence, argv and mutation revisions without discarding invalid fields
#[test]
fn bounds_cadence_argv_and_revisions() {
    let cadence = |minutes: Value| {
        with(
            &config(),
            json!({ "cadence": { "kind": "interval", "minutes": minutes } }),
        )
    };
    for minutes in [json!(0), json!(4), json!(5.1), json!(10081)] {
        assert_rejects(&CONFIG, &cadence(minutes));
    }
    for minutes in [5, 10080] {
        assert_accepts(&CONFIG, &cadence(json!(minutes)));
    }
    assert_rejects(
        &REQUEST,
        &with(&wire(), json!({ "expectedRevision": UNDEFINED })),
    );
    assert_rejects(&REQUEST, &with(&wire(), json!({ "cwd": "/private" })));
    for command in [
        json!({ "command": "npm\nrun", "args": [] }),
        json!({ "command": "npm", "args": vec!["arg"; 65] }),
    ] {
        assert_rejects(
            &CONFIG,
            &with(&config(), json!({ "buildCommand": command })),
        );
    }
}

/// TS: rejects NUL in every execution/path field
#[test]
fn rejects_nul_everywhere() {
    for patch in [
        json!({ "name": "My\0app" }),
        json!({ "outputDirectory": "dist/\0output" }),
        json!({ "buildCommand": { "command": "np\0m", "args": [] } }),
        json!({ "buildCommand": { "command": "npm", "args": ["build\0secret"] } }),
        json!({
            "mode": "server", "startCommand": { "command": "node", "args": ["server.js"] },
            "healthPath": "/health\0secret",
        }),
    ] {
        let invalid = with(&config(), patch);
        assert_rejects(&CONFIG, &invalid);
        assert_rejects(&INBOUND, &with(&wire(), json!({ "config": invalid })));
    }
}

/// TS: exposes fixed guidance for every diagnostic without raw process text
#[test]
fn every_diagnostic_has_fixed_guidance() {
    assert_eq!(LOCAL_PUBLISH_MESSAGES.len(), 19);
    for (code, _) in LOCAL_PUBLISH_MESSAGES {
        assert!(local_publish_message(code).unwrap().contains('.'), "{code}");
    }
}

fn chunk_request() -> Value {
    json!({
        "type": "lyre.preview.build.chunk", "credential": "credential", "token": "token",
        "releaseId": "release-1", "fileId": "a".repeat(64), "offset": 0, "length": 32768,
    })
}

/// TS: accepts only exact bounded opaque chunk requests
#[test]
fn chunk_requests_are_exact_and_bounded() {
    assert_unchanged(&DOWNLOAD, &chunk_request());
    for patch in [
        json!({ "length": 32769 }),
        json!({ "length": 0 }),
        json!({ "offset": -1 }),
        json!({ "fileId": "../file.apk" }),
        json!({ "path": "dist/file.apk" }),
        json!({ "remote": { "workspaceId": "other", "scriptName": "dev" } }),
    ] {
        assert_rejects(&DOWNLOAD, &with(&chunk_request(), patch));
    }
}

/// TS: bounds manifests and preserves the existing 64 KiB response envelope
#[test]
fn manifests_stay_within_the_envelope() {
    let file = json!({
        "fileId": "a".repeat(64), "name": "x".repeat(508) + ".apk", "size": 536870912,
        "sha256": "b".repeat(64),
    });
    let result = json!({
        "releaseId": "release-1", "files": vec![file.clone(); 32], "nextOffset": 32,
    });
    assert_accepts(&FILES, &result);
    assert!(result.to_string().len() < 65536);
    assert_rejects(
        &FILES,
        &with(&result, json!({ "files": vec![file.clone(); 33] })),
    );
    assert_rejects(
        &DOWNLOAD,
        &json!({
            "type": "lyre.preview.build.files", "credential": "credential", "token": "token",
            "pageSize": 33,
        }),
    );
    // `Buffer.alloc(32768).toString("base64")`
    let bytes = "A".repeat(43_691) + "=";
    let reply = json!({
        "fileId": file["fileId"], "releaseId": "release-1", "offset": 0,
        "totalBytes": file["size"], "dataBase64": bytes,
    });
    assert_accepts(&CHUNK, &reply);
    assert!(reply.to_string().len() < 65536);
    for data in [bytes.clone() + "AAAA", "!!!=".to_owned()] {
        assert_rejects(&CHUNK, &with(&reply, json!({ "dataBase64": data })));
    }
}
