//! Counterpart of `remote_desktop` tests, with `remote-desktop.mock.ts` ported as [`mock`].

use amble_protocol::generated::host_settings::REMOTE_DESKTOP_STREAM_APP_SCHEMA as STREAM_APP;
use amble_protocol::generated::messages::{
    SERVER_INFO_STATUS_PAYLOAD_SCHEMA as SERVER_INFO, SESSION_INBOUND_MESSAGE_SCHEMA as INBOUND,
    SESSION_OUTBOUND_MESSAGE_SCHEMA as OUTBOUND,
};
use amble_protocol::generated::remote_desktop::{
    STREAM_APPS_LIST_RESPONSE_SCHEMA as LIST, STREAM_APP_LAUNCH_REQUEST_SCHEMA as LAUNCH,
    STREAM_SESSION_INPUT_REQUEST_SCHEMA as INPUT, STREAM_SESSION_OPEN_REQUEST_SCHEMA as OPEN,
    STREAM_SESSION_OPEN_RESPONSE_SCHEMA as OPENED,
    STREAM_SESSION_SIGNAL_REQUEST_SCHEMA as SIGNAL_REQUEST, STREAM_SIGNAL_SCHEMA as SIGNAL,
    STREAM_SOURCE_SCHEMA as SOURCE,
};
use serde_json::{json, Value};

use crate::client_preview::{parsed, rejects, with};
use mock::{MockHost, Open};

/// The in-memory Phase A engine. Outcomes are the TypeScript objects as JSON.
mod mock {
    use std::collections::HashSet;

    use serde_json::{json, Map, Value};

    fn denied(code: &str) -> Value {
        json!({ "status": "denied", "code": code })
    }

    /// `StreamOpenOptions`.
    #[derive(Clone, Copy)]
    pub struct Open<'a> {
        pub device_id: &'a str,
        pub paired: bool,
        pub source_id: &'a str,
        pub grant: &'a str,
        pub requested_encoder: Option<&'a str>,
    }

    struct Session {
        /// The public descriptor, without the capability fields.
        public: Map<String, Value>,
        device_id: String,
        inputs_accepted: u32,
        signals_received: u32,
    }

    pub struct MockHost {
        sources: Vec<Value>,
        capabilities: Value,
        sessions: Vec<Session>,
        revoked_devices: HashSet<String>,
        next_session: u32,
    }

    impl Default for MockHost {
        fn default() -> Self {
            Self::with_capabilities(json!({
                "encoders": ["nvenc", "software"],
                "softwareFallback": true,
            }))
        }
    }

    impl MockHost {
        pub fn with_capabilities(capabilities: Value) -> Self {
            Self {
                sources: vec![
                    json!({ "sourceId": "unity-my-game", "kind": "unity-project", "title": "My Game" }),
                    json!({ "sourceId": "file-notes-doc", "kind": "file", "title": "Notes" }),
                ],
                capabilities,
                sessions: Vec::new(),
                revoked_devices: HashSet::new(),
                next_session: 1,
            }
        }

        pub fn list_sources(&self) -> Vec<Value> {
            self.sources.clone()
        }

        pub fn capabilities(&self) -> Value {
            self.capabilities.clone()
        }

        pub fn open_session(&mut self, options: Open) -> Value {
            if self.revoked_devices.contains(options.device_id) {
                return denied("STREAM_REVOKED");
            }
            if !options.paired {
                return denied("STREAM_PAIRING_REQUIRED");
            }
            let known = |s: &Value| s["sourceId"] == options.source_id;
            if !self.sources.iter().any(known) {
                return denied("STREAM_SIBLING_DENIED");
            }
            let encoders = self.capabilities["encoders"].as_array().expect("encoders");
            let preferred = encoders[0].as_str().expect("encoder");
            let encoder = options.requested_encoder.unwrap_or(preferred);
            if !encoders.iter().any(|e| e == encoder) {
                return denied("STREAM_ENCODER_UNSUPPORTED");
            }
            let fallback = encoder == "software" && preferred != "software";
            let session_id = format!("stream-{}", self.next_session);
            self.next_session += 1;
            let mut public = Map::new();
            public.insert("sessionId".into(), json!(session_id));
            public.insert("sourceId".into(), json!(options.source_id));
            public.insert("grant".into(), json!(options.grant));
            public.insert("encoder".into(), json!(encoder));
            if fallback {
                public.insert("softwareFallback".into(), json!(true));
            }
            let token = format!("opaque-token-{}", self.next_session);
            public.insert("transport".into(), json!(token));
            self.sessions.push(Session {
                public,
                device_id: options.device_id.to_owned(),
                inputs_accepted: 0,
                signals_received: 0,
            });
            let session = self.get_session(&session_id);
            json!({ "status": "opened", "session": session })
        }

        fn find(&mut self, session_id: &str) -> Option<&mut Session> {
            self.sessions
                .iter_mut()
                .find(|s| s.public["sessionId"] == session_id)
        }

        pub fn close_session(&mut self, session_id: &str) {
            self.sessions
                .retain(|s| s.public["sessionId"] != session_id);
        }

        pub fn revoke_device(&mut self, device_id: &str) {
            self.revoked_devices.insert(device_id.to_owned());
            self.sessions.retain(|s| s.device_id != device_id);
        }

        /// The public descriptor, or `Value::Null` for an unknown session.
        pub fn get_session(&self, session_id: &str) -> Value {
            let found = self
                .sessions
                .iter()
                .find(|s| s.public["sessionId"] == session_id);
            let Some(session) = found else {
                return Value::Null;
            };
            let mut public = session.public.clone();
            if let Some(space) = self.capabilities.get("pointerSpace") {
                public.insert("pointerSpace".into(), space.clone());
            }
            Value::Object(public)
        }

        pub fn send_input(&mut self, session_id: &str, _event: &Value) -> Value {
            // Revoking a device removes its sessions, so both checks of the fixture are one.
            let Some(session) = self.find(session_id) else {
                return denied("STREAM_REVOKED");
            };
            if session.public["grant"] != "control" {
                return denied("STREAM_INPUT_DENIED");
            }
            session.inputs_accepted += 1;
            json!({ "status": "accepted" })
        }

        pub fn signals_for(&mut self, session_id: &str) -> u32 {
            self.find(session_id).map_or(0, |s| s.signals_received)
        }

        pub fn signal_session(&mut self, session_id: &str, _signal: &Value) -> bool {
            let Some(session) = self.find(session_id) else {
                return false;
            };
            session.signals_received += 1;
            true
        }
    }

    #[derive(Default)]
    pub struct MockClient {
        session: Option<Value>,
        frames: u32,
    }

    impl MockClient {
        pub fn attach(&mut self, session: &Value) {
            self.session = Some(session.clone());
            // Mock frames prove the launcher -> token -> frames leg without media.
            self.frames += 1;
        }

        pub fn send_input(&mut self, host: &mut MockHost, event: &Value) -> Value {
            let Some(session) = &self.session else {
                return denied("STREAM_REVOKED");
            };
            let id = session["sessionId"].as_str().expect("session id");
            let outcome = host.send_input(id, event);
            if outcome["status"] == "accepted" {
                self.frames += 1;
            }
            outcome
        }

        pub fn frames_received(&self) -> u32 {
            self.frames
        }
    }
}

fn open<'a>(device_id: &'a str, source_id: &'a str, grant: &'a str) -> Open<'a> {
    Open {
        device_id,
        paired: true,
        source_id,
        grant,
        requested_encoder: None,
    }
}

fn denial(code: &str) -> Value {
    json!({ "status": "denied", "code": code })
}

#[track_caller]
fn session_id(outcome: &Value) -> &str {
    assert_eq!(outcome["status"], "opened");
    outcome["session"]["sessionId"]
        .as_str()
        .expect("session id")
}

#[test]
fn project_document_launch_is_additive_strict_and_project_relative() {
    let request =
        json!({ "type": "stream.apps.launch.request", "requestId": "launch", "sourceId": "saved" });
    let launch = |document: Value| with(&request, json!({ "document": document }));
    assert_eq!(parsed(&LAUNCH, &request), request);
    let cad = json!({ "projectId": "cad" });
    assert_eq!(parsed(&LAUNCH, &launch(cad.clone()))["document"], cad);
    let in_worktree = json!({
        "projectId": "cad",
        "workspaceId": "worktree",
        "relativePath": "model.blend",
    });
    assert_eq!(
        parsed(&LAUNCH, &launch(in_worktree))["document"]["workspaceId"],
        "worktree"
    );
    let nested = json!({ "projectId": "cad", "relativePath": "Models/a.blend" });
    assert_eq!(parsed(&LAUNCH, &launch(nested.clone()))["document"], nested);
    for relative_path in [
        "../a.blend",
        "/secret.blend",
        "C:/secret.blend",
        "Models/../a.blend",
        "Models\\..\\a.blend",
        "Models//a.blend",
        "a.blend\0",
    ] {
        let document = json!({ "projectId": "cad", "relativePath": relative_path });
        rejects(&LAUNCH, &launch(document));
    }
    let resolved =
        json!({ "projectId": "cad", "absolutePath": "/secret.blend", "projectRoot": "/" });
    rejects(
        &LAUNCH,
        &with(&request, json!({ "resolvedDocument": resolved })),
    );
    rejects(
        &LAUNCH,
        &launch(json!({ "projectId": "cad", "relativePath": "a.blend", "args": ["--background"] })),
    );
}

#[test]
fn keeps_source_icons_and_control_eligibility_optional_and_bounded() {
    let legacy = json!({ "sourceId": "app-1", "kind": "command", "title": "Saved app" });
    assert_eq!(parsed(&SOURCE, &legacy), legacy);
    let huge = format!("data:image/png;base64,{}", "A".repeat(32768));
    rejects(&SOURCE, &with(&legacy, json!({ "iconPngDataUrl": huge })));
    let source = parsed(
        &SOURCE,
        &with(
            &legacy,
            json!({
                "iconPngDataUrl": "data:image/png;base64,aGVsbG8=",
                "controlAvailable": false,
                "available": false,
            }),
        ),
    );
    assert_eq!(source["controlAvailable"], false);
}

#[test]
fn unpaired_devices_are_denied_before_any_source_check() {
    let mut host = MockHost::default();
    let outcome = host.open_session(Open {
        paired: false,
        ..open("guest", "unity-my-game", "view")
    });
    assert_eq!(outcome, denial("STREAM_PAIRING_REQUIRED"));
}

#[test]
fn revoked_devices_lose_sessions_and_stay_denied() {
    let mut host = MockHost::default();
    let options = open("phone", "unity-my-game", "view");
    let opened = host.open_session(options);
    let id = session_id(&opened);
    host.revoke_device("phone");
    assert_eq!(host.get_session(id), Value::Null);
    assert_eq!(host.open_session(options), denial("STREAM_REVOKED"));
    assert_eq!(
        host.send_input(id, &json!({ "kind": "scroll", "dx": 0, "dy": 1 })),
        denial("STREAM_REVOKED")
    );
}

#[test]
fn sibling_and_arbitrary_source_ids_are_denied() {
    let mut host = MockHost::default();
    for source_id in ["file-notes-doc-OTHER", "../secret", "/etc/passwd", "nope"] {
        assert_eq!(
            host.open_session(open("a", source_id, "view")),
            denial("STREAM_SIBLING_DENIED")
        );
    }
    let opened = host.open_session(open("a", "unity-my-game", "view"));
    assert_eq!(opened["status"], "opened");
}

#[test]
fn capability_negotiation_honors_requests_and_falls_back_explicitly() {
    let mut host = MockHost::default();
    let mut request = |encoder| {
        host.open_session(Open {
            requested_encoder: Some(encoder),
            ..open("a", "unity-my-game", "view")
        })
    };
    let preferred = request("nvenc");
    assert_eq!(preferred["status"], "opened");
    assert_eq!(preferred["session"]["encoder"], "nvenc");
    let fallback = request("software");
    assert_eq!(fallback["status"], "opened");
    assert_eq!(fallback["session"]["encoder"], "software");
    assert_eq!(fallback["session"]["softwareFallback"], true);
    assert_eq!(request("vaapi"), denial("STREAM_ENCODER_UNSUPPORTED"));
    let encoders = host.capabilities()["encoders"].clone();
    assert!(encoders.as_array().unwrap().contains(&json!("software")));
}

#[test]
fn view_grants_never_allow_input_control_grants_do() {
    let mut host = MockHost::default();
    let view = host.open_session(open("viewer", "unity-my-game", "view"));
    let control = host.open_session(open("player", "unity-my-game", "control"));
    let key = json!({ "kind": "key", "key": "Space", "down": true });
    assert_eq!(
        host.send_input(session_id(&view), &key),
        denial("STREAM_INPUT_DENIED")
    );
    assert_eq!(
        host.send_input(session_id(&control), &key),
        json!({ "status": "accepted" })
    );
    // The client-side path enforces the same host decision.
    let pointer = json!({ "kind": "pointer", "x": 10, "y": 10 });
    let mut viewer = mock::MockClient::default();
    viewer.attach(&view["session"]);
    assert_eq!(
        viewer.send_input(&mut host, &pointer),
        denial("STREAM_INPUT_DENIED")
    );
    let mut player = mock::MockClient::default();
    player.attach(&control["session"]);
    assert_eq!(
        player.send_input(&mut host, &pointer),
        json!({ "status": "accepted" })
    );
    assert!(player.frames_received() > 1);
}

#[test]
fn teardown_closes_sessions_and_drops_client_attachment() {
    let mut host = MockHost::default();
    let opened = host.open_session(open("a", "unity-my-game", "control"));
    let id = session_id(&opened);
    let mut client = mock::MockClient::default();
    client.attach(&opened["session"]);
    host.close_session(id);
    assert_eq!(host.get_session(id), Value::Null);
    assert_eq!(
        client.send_input(&mut host, &json!({ "kind": "scroll", "dx": 0, "dy": 1 })),
        denial("STREAM_REVOKED")
    );
}

#[test]
fn wire_sources_carry_opaque_ids_never_paths() {
    let host = MockHost::default();
    for source in host.list_sources() {
        let id = source["sourceId"].as_str().unwrap();
        assert!(!id.contains(['/', '\\', '.']), "{id}");
        let text = source.to_string();
        // `C:\\` in the pattern is one backslash, which JSON text writes as two.
        for leak in ["projectPath", "targetRef", "/home", "/Users", "C:\\"] {
            assert!(!text.contains(leak), "{text}");
        }
    }
    let response = json!({
        "type": "stream.apps.list.response",
        "payload": {
            "requestId": "r1",
            "sources": host.list_sources(),
            "encoders": host.capabilities()["encoders"],
        },
    });
    assert_eq!(parsed(&LIST, &response), response);
    assert_eq!(parsed(&OUTBOUND, &response), response);
}

#[test]
fn path_like_source_ids_are_rejected_on_the_wire() {
    rejects(
        &OPEN,
        &json!({
            "type": "stream.session.open.request",
            "requestId": "r1",
            "sourceId": "../escape",
            "grant": "view",
        }),
    );
    parsed(
        &INPUT,
        &json!({
            "type": "stream.session.input.request",
            "requestId": "r1",
            "sessionId": "stream-1",
            "event": { "kind": "pointer", "x": 0, "y": 0, "extra": 1 },
        }),
    );
}

#[test]
fn saved_app_fps_caps_are_additive_and_bounded_for_older_peers() {
    let request = json!({
        "type": "stream.session.open.request",
        "requestId": "r1",
        "sourceId": "app-1",
        "grant": "view",
    });
    assert_eq!(parsed(&OPEN, &request), request);
    let capped = parsed(&OPEN, &with(&request, json!({ "maxFrameRate": 60 })));
    assert_eq!(capped["maxFrameRate"], 60);
    rejects(&OPEN, &with(&request, json!({ "maxFrameRate": 121 })));
    rejects(&OPEN, &with(&request, json!({ "maxFrameRate": 15.5 })));
    let list = parsed(
        &LIST,
        &json!({
            "type": "stream.apps.list.response",
            "payload": {
                "requestId": "r1",
                "sources": [],
                "encoders": ["software"],
                "maxFrameRate": 120,
            },
        }),
    );
    assert_eq!(list["payload"]["maxFrameRate"], 120);
}

#[test]
#[ignore = "needs the server_info transforms of the messages domain (messages.ts hooks)"]
fn capability_gates_once_on_server_info_features() {
    // `STREAM_REMOTE_APP_FEATURE` is the features key read below.
    const FEATURE: &str = "streamRemoteApp";
    let legacy = parsed(
        &SERVER_INFO,
        &json!({ "status": "server_info", "serverId": "old" }),
    );
    assert!(legacy["features"].get(FEATURE).is_none());
    let capable = parsed(
        &SERVER_INFO,
        &json!({
            "status": "server_info",
            "serverId": "new",
            "features": { "streamRemoteApp": true },
        }),
    );
    assert_eq!(capable["features"][FEATURE], true);
}

#[test]
fn new_rpcs_ride_the_session_envelope_both_directions() {
    let inbound = json!({
        "type": "stream.session.open.request",
        "requestId": "r1",
        "sourceId": "unity-my-game",
        "grant": "control",
    });
    assert_eq!(parsed(&INBOUND, &inbound), inbound);
    let list = json!({ "type": "stream.apps.list.request", "requestId": "r1" });
    assert_eq!(parsed(&INBOUND, &list), list);
}

#[test]
fn signals_ride_the_session_envelope_and_stay_bounded() {
    let request = |request_id: &str, signal: Value| {
        json!({
            "type": "stream.session.signal.request",
            "requestId": request_id,
            "sessionId": "stream-1",
            "signal": signal,
        })
    };
    let signal = request("signal-1", json!({ "kind": "answer", "sdp": "v=0" }));
    assert_eq!(parsed(&INBOUND, &signal), signal);
    let candidate = request(
        "signal-2",
        json!({
            "kind": "candidate",
            "candidate": "candidate:1 1 udp 1 127.0.0.1 1 typ host",
            "sdpMid": "0",
            "sdpMLineIndex": 0,
        }),
    );
    assert_eq!(parsed(&INBOUND, &candidate), candidate);
    let event = json!({
        "type": "stream.session.signal",
        "payload": { "sessionId": "stream-1", "signal": { "kind": "offer", "sdp": "v=0" } },
    });
    assert_eq!(parsed(&OUTBOUND, &event), event);
    let response = json!({
        "type": "stream.session.signal.response",
        "payload": { "requestId": "signal-1", "accepted": true },
    });
    assert_eq!(parsed(&OUTBOUND, &response), response);
    let oversized = json!({ "kind": "offer", "sdp": "x".repeat(262_145) });
    rejects(&SIGNAL_REQUEST, &request("signal-3", oversized));
    rejects(&SIGNAL, &json!({ "kind": "candidate", "candidate": "" }));
}

#[test]
fn the_mock_host_tracks_signals_per_session_and_drops_unknown_ones() {
    let mut host = MockHost::default();
    let opened = host.open_session(open("phone", "unity-my-game", "view"));
    let id = session_id(&opened);
    let answer = json!({ "kind": "answer", "sdp": "v=0" });
    assert!(host.signal_session(id, &answer));
    assert_eq!(host.signals_for(id), 1);
    assert!(!host.signal_session("stream-unknown", &answer));
}

#[test]
fn normalized_pointer_input_and_host_ice_servers_are_additive() {
    let input = |request_id: &str, event: Value| {
        json!({
            "type": "stream.session.input.request",
            "requestId": request_id,
            "sessionId": "stream-1",
            "event": event,
        })
    };
    let normalized = parsed(
        &INPUT,
        &input(
            "input-1",
            json!({ "kind": "pointer", "x": 8192, "y": 4096, "down": true, "space": "normalized" }),
        ),
    );
    assert_eq!(normalized["event"]["space"], "normalized");
    // The original screen-space shape still parses without the new field.
    parsed(
        &INPUT,
        &input("input-2", json!({ "kind": "pointer", "x": 10, "y": 20 })),
    );
    rejects(
        &INPUT,
        &input(
            "input-3",
            json!({ "kind": "pointer", "x": 1, "y": 1, "space": "relative" }),
        ),
    );

    let mut host =
        MockHost::with_capabilities(json!({ "encoders": ["nvenc"], "pointerSpace": "normalized" }));
    let opened = host.open_session(open("phone", "unity-my-game", "control"));
    session_id(&opened);
    assert_eq!(opened["session"]["pointerSpace"], "normalized");
    let response = json!({
        "type": "stream.session.open.response",
        "payload": {
            "requestId": "open-1",
            "result": {
                "status": "opened",
                "sessionId": "engine-1",
                "sourceId": "unity-my-game",
                "grant": "control",
                "encoder": "nvenc",
                "pointerSpace": "normalized",
                "iceServers": [
                    { "urls": "turn:relay.example", "username": "user", "credential": "secret" },
                ],
            },
        },
    });
    assert_eq!(parsed(&OPENED, &response), response);
    let list = parsed(
        &LIST,
        &json!({
            "type": "stream.apps.list.response",
            "payload": {
                "requestId": "list-1",
                "sources": [],
                "encoders": ["nvenc"],
                "pointerSpace": "normalized",
            },
        }),
    );
    assert_eq!(list["payload"]["pointerSpace"], "normalized");
}

#[test]
fn saved_project_associations_are_optional_and_bounded() {
    let app = json!({ "id": "app", "kind": "command", "targetRef": "unity" });
    assert_eq!(parsed(&STREAM_APP, &app), app);
    let linked = parsed(
        &STREAM_APP,
        &with(&app, json!({ "projectIds": ["game", "tools"] })),
    );
    assert_eq!(linked["projectIds"], json!(["game", "tools"]));
    for project_ids in [
        json!([]),
        json!([""]),
        json!(vec!["game"; 101]),
        json!(["x".repeat(201)]),
    ] {
        rejects(
            &STREAM_APP,
            &with(&app, json!({ "projectIds": project_ids })),
        );
    }
}
