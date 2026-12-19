//! Counterpart of `native-artifact-export.test.ts`.

use amble_protocol::generated::native_artifact_export as schemas;
use amble_protocol::logic::devices::screen::NATIVE_ARTIFACT_EXPORT_MAX_ARTIFACT_BYTES;
use serde_json::{json, Value};

use crate::direct_input::support::*;

fn peer() -> Value {
    json!({ "serverId": "mac", "projectId": "project", "workspaceId": "workspace" })
}

fn source_receipt() -> Value {
    json!({
        "version": 1,
        "source": peer(),
        "target": peer(),
        "transferId": "transfer",
        "digest": "a".repeat(64),
        "files": 1,
        "totalBytes": 1,
        "acknowledgedAt": "2026-10-24T12:00:00.000Z",
    })
}

fn selection() -> Value {
    json!({
        "selectionId": "selection",
        "revision": "v1",
        "nativeTargetId": "ios",
        "scheme": "App",
        "configuration": "Release",
        "profileRevision": null,
    })
}

#[test]
fn selection_text_retains_unicode_while_rejecting_path_separators_and_embedded_controls() {
    let schema = &schemas::NATIVE_ARTIFACT_EXPORT_SELECTION_SCHEMA;
    for scheme in ["App", "Lyré", "应用", "🚀"] {
        accepts(schema, &with(&selection(), json!({ "scheme": scheme })));
    }
    for code in (0u8..32).chain([127, 47, 92]) {
        let scheme = format!("App{}Name", char::from(code));
        rejects(schema, &with(&selection(), json!({ "scheme": scheme })));
    }
}

#[test]
fn strict_new_envelope_is_bounded_and_never_accepts_commands_paths_or_credentials() {
    let action = json!({
        "kind": "inspect",
        "targetId": "target",
        "method": "development",
        "sourceReceipt": source_receipt(),
    });
    let request = json!({
        "type": "native.artifact.export.request",
        "requestId": "request",
        "workspaceId": "workspace",
        "action": action,
    });
    let schema = &schemas::NATIVE_ARTIFACT_EXPORT_REQUEST_SCHEMA;
    accepts(schema, &request);
    let bad_receipt = with(&source_receipt(), json!({ "digest": "invalid" }));
    for bad in [
        with(&action, json!({ "command": "deliver" })),
        with(&action, json!({ "method": "enterprise" })),
        with(&action, json!({ "sourceReceipt": bad_receipt })),
    ] {
        rejects(schema, &with(&request, json!({ "action": bad })));
    }
    accepts(
        &schemas::NATIVE_ARTIFACT_EXPORT_RESPONSE_SCHEMA,
        &json!({
            "type": "native.artifact.export.response",
            "payload": {
                "requestId": "request",
                "workspaceId": "workspace",
                "result": { "kind": "failed", "code": "NATIVE_EXPORT_DENIED" },
            },
        }),
    );
}

#[test]
fn receipts_distinguish_reviewed_source_from_actual_signed_artifact_and_reject_unsafe_names() {
    let source = json!({
        "receipt": source_receipt(),
        "evidenceKind": "reviewed-source-association",
        "compiledSourceAttestation": false,
    });
    let artifact = json!({ "fileName": "app.ipa", "size": 8, "sha256": "b".repeat(64) });
    let receipt = json!({
        "version": 1,
        "operationId": "export",
        "artifactId": "artifact",
        "scope": { "source": peer(), "target": peer(), "nativeTargetId": "ios" },
        "source": source,
        "selection": selection(),
        "exportMethod": "app-store",
        "toolchain": { "xcodeVersion": "27.0", "buildVersion": "18A1", "fastlaneVersion": "2.228" },
        "signing": { "verified": true },
        "artifact": artifact,
        "createdAt": "2026-10-24T12:00:00.000Z",
    });
    let schema = &schemas::NATIVE_ARTIFACT_EXPORT_RECEIPT_SCHEMA;
    accepts(schema, &receipt);
    let oversized = NATIVE_ARTIFACT_EXPORT_MAX_ARTIFACT_BYTES + 1;
    for bad in [
        with(&artifact, json!({ "fileName": "../app.ipa" })),
        with(&artifact, json!({ "size": oversized })),
        with(&artifact, json!({ "sha256": "invalid" })),
    ] {
        rejects(schema, &with(&receipt, json!({ "artifact": bad })));
    }
    let attested = with(&source, json!({ "compiledSourceAttestation": true }));
    rejects(schema, &with(&receipt, json!({ "source": attested })));
}
