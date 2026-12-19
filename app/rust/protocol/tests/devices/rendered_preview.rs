//! Counterpart of `rendered_preview` tests.

use amble_protocol::generated::rendered_preview::{
    RENDERED_PREVIEW_ENGINE_DAEMON_MESSAGE_SCHEMA as DAEMON,
    RENDERED_PREVIEW_ENGINE_HOST_MESSAGE_SCHEMA as HOST,
    RENDERED_PREVIEW_REQUEST_SCHEMA as REQUEST, RENDERED_PREVIEW_VIDEO_ACK_SCHEMA as VIDEO_ACK,
};
use serde_json::{json, Value};

use crate::client_preview::{parsed, rejects, with};

fn access(patch: Value) -> Value {
    with(
        &json!({ "credential": "paired-grant", "token": "lease-token" }),
        patch,
    )
}

#[test]
fn rendered_preview_wire_does_not_accept_a_client_url_or_port() {
    let open = access(json!({ "type": "lyre.preview.render.open", "width": 800, "height": 600 }));
    parsed(&REQUEST, &open);
    rejects(&REQUEST, &with(&open, json!({ "port": 4300 })));
    rejects(
        &REQUEST,
        &with(&open, json!({ "url": "http://127.0.0.1:9999/admin" })),
    );
}

#[test]
fn video_bind_accepts_only_a_bounded_rtc_session_on_an_existing_render_lease() {
    let render_id = "a".repeat(32);
    let session_id = "b".repeat(32);
    let request = access(json!({
        "type": "lyre.preview.render.video",
        "renderId": render_id,
        "sessionId": session_id,
    }));
    parsed(&REQUEST, &request);
    rejects(&REQUEST, &with(&request, json!({ "targetId": "other" })));
    rejects(&REQUEST, &with(&request, json!({ "sessionId": "short" })));
    parsed(
        &DAEMON,
        &json!({
            "type": "preview.render.engine.video.request",
            "requestId": "req",
            "renderId": render_id,
            "sessionId": session_id,
        }),
    );
    parsed(
        &VIDEO_ACK,
        &json!({ "type": "lyre.preview.render.video.ack", "renderId": render_id }),
    );
}

#[test]
fn persistent_frames_are_optional_and_cannot_change_the_scoped_request_shape() {
    let frame = access(json!({
        "type": "lyre.preview.render.frame",
        "renderId": "a".repeat(32),
    }));
    parsed(&REQUEST, &frame);
    parsed(&REQUEST, &with(&frame, json!({ "persistent": true })));
    rejects(&REQUEST, &with(&frame, json!({ "persistent": false })));
    rejects(
        &REQUEST,
        &with(&frame, json!({ "url": "http://localhost" })),
    );
}

#[test]
fn ide_engine_request_carries_only_a_folder_and_its_answer_a_loopback_port_and_path() {
    let render_id = "b".repeat(32);
    let request = json!({
        "type": "preview.render.engine.ide.request",
        "requestId": "req",
        "renderId": render_id,
        // The TypeScript literal "C:\Users\dev\project" drops its unknown escapes.
        "folder": "C:Usersdevproject",
    });
    parsed(&DAEMON, &request);
    rejects(&DAEMON, &with(&request, json!({ "port": 4300 })));
    rejects(&DAEMON, &with(&request, json!({ "folder": "" })));
    let ide = json!({
        "port": 4300,
        "runtimeId": "engine-1",
        "path": "/?folder=%2Fc%3A%2Fproject",
    });
    let result = |ide: &Value| {
        json!({
            "type": "preview.render.engine.result",
            "payload": { "requestId": "req", "renderId": render_id, "ok": true, "ide": ide },
        })
    };
    parsed(&HOST, &result(&ide));
    rejects(
        &HOST,
        &result(&with(&ide, json!({ "path": "http://elsewhere/" }))),
    );
    rejects(&HOST, &result(&with(&ide, json!({ "port": 70000 }))));
}
