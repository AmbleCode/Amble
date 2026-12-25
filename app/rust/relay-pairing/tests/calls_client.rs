use std::{
    sync::{Arc, Mutex},
    time::Duration,
};

use amble_relay_pairing::calls_client::*;
use serde_json::{json, Value};

type Requests = Arc<Mutex<Vec<HttpRequest>>>;

/// A transport that records requests and always answers `value`.
fn replying(value: Value, status: u16) -> (Arc<dyn Fetch>, Requests) {
    let requests = Requests::default();
    let seen = Arc::clone(&requests);
    let fetch = move |request: HttpRequest| -> FetchFuture {
        seen.lock().unwrap().push(request);
        let reply = HttpResponse {
            status,
            body: value.to_string().into_bytes(),
        };
        Box::pin(async move { Ok(reply) })
    };
    (Arc::new(fetch), requests)
}

fn client(base_url: &str, fetch: Arc<dyn Fetch>) -> CallsGatewayClient {
    create_calls_gateway_client(CallsGatewayClientOptions::new(base_url, fetch))
}

fn offer() -> CallsSessionDescription {
    CallsSessionDescription {
        kind: SdpType::Offer,
        sdp: "v=0".into(),
    }
}

fn account() -> TurnAuthorization {
    TurnAuthorization {
        token: "account-token".into(),
        host_id: "host-id".into(),
    }
}

fn header<'a>(request: &'a HttpRequest, name: &str) -> Option<&'a str> {
    request.headers.get(name).map(String::as_str)
}

#[tokio::test]
async fn reads_live_account_access_for_turn_only_and_retires_it_on_sign_out() {
    let access = Arc::new(Mutex::new(Some(account())));
    let live = Arc::clone(&access);
    let (fetch, requests) = replying(json!({ "iceServers": [] }), 200);
    let mut options = CallsGatewayClientOptions::new("https://relay.lyrestudio.net:443", fetch);
    options.turn_authorization = Some(Box::new(move || live.lock().unwrap().clone()));
    let client = create_calls_gateway_client(options);
    client.get_turn_keys().await.unwrap();
    {
        let requests = requests.lock().unwrap();
        let first = &requests[0];
        assert_eq!(header(first, "Authorization"), Some("Bearer account-token"));
        assert_eq!(header(first, "X-Amble-Host-ID"), Some("host-id"));
        // Previous release (v0.1.11) relays read the old spelling.
        assert_eq!(header(first, "X-Lyre-Host-ID"), Some("host-id"));
    }
    // The reply has no session id; only the request matters here.
    let _ = client.create_session(&offer(), None).await;
    assert_eq!(header(&requests.lock().unwrap()[1], "Authorization"), None);
    *access.lock().unwrap() = None;
    client.get_turn_keys().await.unwrap();
    assert_eq!(header(&requests.lock().unwrap()[2], "Authorization"), None);
}

/// Returns the one TURN request and how often account access was read.
async fn turn_request(base_url: &str, gateway_token: Option<&str>) -> (HttpRequest, usize) {
    let reads = Arc::new(Mutex::new(0));
    let count = Arc::clone(&reads);
    let (fetch, requests) = replying(json!({ "iceServers": [] }), 200);
    let mut options = CallsGatewayClientOptions::new(base_url, fetch);
    options.gateway_token = gateway_token.map(str::to_owned);
    options.turn_authorization = Some(Box::new(move || {
        *count.lock().unwrap() += 1;
        Some(account())
    }));
    create_calls_gateway_client(options)
        .get_turn_keys()
        .await
        .unwrap();
    let request = requests.lock().unwrap()[0].clone();
    let reads = *reads.lock().unwrap();
    (request, reads)
}

#[tokio::test]
async fn retains_explicit_operator_authentication_without_reading_account_credentials() {
    let (request, reads) = turn_request("https://relay.example", Some("operator-token")).await;
    assert_eq!(reads, 0);
    assert_eq!(
        header(&request, "Authorization"),
        Some("Bearer operator-token")
    );
}

async fn assert_untrusted(base_url: &str) {
    let (request, reads) = turn_request(base_url, None).await;
    assert_eq!(reads, 0);
    assert_eq!(header(&request, "Authorization"), None);
}

#[tokio::test]
async fn never_sends_account_access_to_an_untrusted_relay_custom_host() {
    assert_untrusted("https://custom.example").await;
}

#[tokio::test]
async fn never_sends_account_access_to_an_untrusted_relay_plain_http() {
    assert_untrusted("http://relay.lyrestudio.net").await;
}

#[tokio::test]
async fn never_sends_account_access_to_an_untrusted_relay_other_port() {
    assert_untrusted("https://relay.lyrestudio.net:444").await;
}

#[tokio::test]
async fn never_sends_account_access_to_an_untrusted_relay_other_path() {
    assert_untrusted("https://relay.lyrestudio.net/other").await;
}

#[tokio::test]
async fn never_sends_account_access_to_an_untrusted_relay_user_info() {
    assert_untrusted("https://user@relay.lyrestudio.net").await;
}

#[tokio::test]
async fn strips_only_terminal_slashes_from_long_configured_bases() {
    let base = format!("https://relay.example/{}x", "/".repeat(100_000));
    let (fetch, _) = replying(json!({}), 200);
    assert_eq!(
        client(&format!("{base}///"), fetch).base_url(),
        format!("{base}/calls")
    );
}

#[tokio::test]
async fn posts_the_offer_to_the_worker_gateway_with_the_gateway_token_and_normalizes_the_base() {
    let (fetch, requests) = replying(
        json!({
            "sessionId": "sess-1",
            "sessionDescription": { "type": "answer", "sdp": "answer-sdp" },
        }),
        200,
    );
    let mut options = CallsGatewayClientOptions::new("https://relay.example/", fetch);
    options.gateway_token = Some("gateway-secret".into());
    let client = create_calls_gateway_client(options);
    assert_eq!(client.base_url(), "https://relay.example/calls");
    let result = client.create_session(&offer(), None).await;
    assert_eq!(
        result,
        Ok(CallsSessionResult {
            session_id: "sess-1".into(),
            session_description: Some(CallsSessionDescription {
                kind: SdpType::Answer,
                sdp: "answer-sdp".into(),
            }),
            tracks: None,
            ice_servers: None,
        })
    );
    let requests = requests.lock().unwrap();
    assert_eq!(requests.len(), 1);
    assert_eq!(requests[0].url, "https://relay.example/calls/session");
    assert_eq!(requests[0].method, Method::Post);
    assert_eq!(
        header(&requests[0], "Authorization"),
        Some("Bearer gateway-secret")
    );
    assert_eq!(
        serde_json::from_str::<Value>(requests[0].body.as_deref().unwrap()).unwrap(),
        json!({ "sessionDescription": { "type": "offer", "sdp": "v=0" } })
    );
}

#[tokio::test]
async fn accepts_a_full_calls_base_without_doubling_the_segment() {
    let (fetch, requests) = replying(json!({ "sessionId": "sess-1" }), 200);
    let client = client("https://relay.example/calls/", fetch);
    assert_eq!(client.base_url(), "https://relay.example/calls");
    client.create_session(&offer(), None).await.unwrap();
    assert_eq!(
        requests.lock().unwrap()[0].url,
        "https://relay.example/calls/session"
    );
}

async fn assert_status(status: u16, code: &str) {
    let (fetch, _) = replying(json!({ "error": "nope" }), status);
    let error = client("https://relay.example", fetch)
        .create_session(&offer(), None)
        .await
        .unwrap_err();
    assert_eq!(error.code.as_str(), code);
    assert_eq!(error.message.as_deref(), Some("nope"));
}

#[tokio::test]
async fn maps_http_503_to_calls_unconfigured() {
    assert_status(503, "CALLS_UNCONFIGURED").await;
}

#[tokio::test]
async fn maps_http_401_to_calls_unauthorized() {
    assert_status(401, "CALLS_UNAUTHORIZED").await;
}

#[tokio::test]
async fn maps_http_403_to_calls_unauthorized() {
    assert_status(403, "CALLS_UNAUTHORIZED").await;
}

#[tokio::test]
async fn maps_http_400_to_calls_bad_request() {
    assert_status(400, "CALLS_BAD_REQUEST").await;
}

#[tokio::test]
async fn maps_http_500_to_calls_upstream_failed() {
    assert_status(500, "CALLS_UPSTREAM_FAILED").await;
}

#[tokio::test]
async fn rejects_a_response_without_a_session_id() {
    let (fetch, _) = replying(json!({ "sessionDescription": {} }), 200);
    assert_eq!(
        client("https://relay.example", fetch)
            .create_session(&offer(), None)
            .await,
        Err(CallsError {
            code: CallsErrorCode::InvalidResponse,
            message: None
        })
    );
}

#[tokio::test]
async fn reports_unreachable_when_the_transport_throws_and_timeout_when_aborted() {
    let hang_up = |_: HttpRequest| -> FetchFuture {
        Box::pin(async { Err(FetchError("socket hang up".into())) })
    };
    let failed = client("https://relay.example", Arc::new(hang_up))
        .health()
        .await
        .unwrap_err();
    assert_eq!(failed.code, CallsErrorCode::Unreachable);

    let never = |_: HttpRequest| -> FetchFuture { Box::pin(std::future::pending()) };
    let mut options = CallsGatewayClientOptions::new("https://relay.example", Arc::new(never));
    options.timeout = Some(Duration::from_millis(5));
    let result = create_calls_gateway_client(options)
        .health()
        .await
        .unwrap_err();
    assert_eq!(result.code, CallsErrorCode::Timeout);
}

#[tokio::test]
async fn routes_tracks_renegotiate_trickle_and_turn_keys_to_their_calls_paths() {
    let (fetch, requests) = replying(json!({ "sessionId": "sess-1", "iceServers": [] }), 200);
    let client = client("https://relay.example", fetch);
    let video = CallsTrack::Local {
        track_name: Some("video".into()),
        mid: None,
        sdp: None,
    };
    let mid = CallsTrack::Local {
        track_name: None,
        mid: Some("0".into()),
        sdp: None,
    };
    let candidate = IceCandidate {
        candidate: "candidate:1".into(),
        ..Default::default()
    };
    client.add_tracks("sess-1", &[video]).await.unwrap();
    client.close_tracks("sess-1", &[mid]).await.unwrap();
    client.renegotiate("sess-1", &offer()).await.unwrap();
    client.trickle("sess-1", &candidate).await.unwrap();
    client.get_turn_keys().await.unwrap();
    let requests = requests.lock().unwrap();
    let seen: Vec<_> = requests
        .iter()
        .map(|request| request.url.as_str())
        .collect();
    assert_eq!(
        seen,
        [
            "https://relay.example/calls/session/sess-1/tracks/new",
            "https://relay.example/calls/session/sess-1/tracks/close",
            "https://relay.example/calls/session/sess-1/renegotiate",
            "https://relay.example/calls/session/sess-1/trickle",
            "https://relay.example/calls/turn",
        ]
    );
}

#[tokio::test]
async fn validates_turn_key_responses() {
    let (fetch, _) = replying(
        json!({ "turnKeyId": "tk-1", "iceServers": [{ "urls": "turn:x" }] }),
        200,
    );
    assert_eq!(
        client("https://relay.example", fetch).get_turn_keys().await,
        Ok(CallsTurnKeys {
            turn_key_id: Some("tk-1".into()),
            ice_servers: vec![json!({ "urls": "turn:x" })],
        })
    );
    let (fetch, _) = replying(json!({ "turnKeyId": "tk-1" }), 200);
    assert_eq!(
        client("https://relay.example", fetch).get_turn_keys().await,
        Err(CallsError {
            code: CallsErrorCode::InvalidResponse,
            message: None
        })
    );
}

// Beyond the TypeScript suite.

#[tokio::test]
async fn sends_the_same_wire_shapes_as_the_typescript_client() {
    let (fetch, requests) = replying(json!({ "status": "ok", "iceServers": [] }), 200);
    let client = client("  https://relay.amblecode.com/  ", fetch);
    assert_eq!(client.health().await, Ok(()));
    client.get_turn_keys().await.unwrap();
    let remote = CallsTrack::Remote {
        session_id: Some("s".into()),
        track_name: Some("t".into()),
        mid: None,
    };
    let _ = client.add_tracks("a b/é!'()*", &[remote]).await;
    let candidate = IceCandidate {
        candidate: "c".into(),
        sdp_mid: Some("0".into()),
        sdp_m_line_index: Some(0),
        username_fragment: Some("u".into()),
    };
    client.trickle("s", &candidate).await.unwrap();
    let requests = requests.lock().unwrap();
    let body = |index: usize| requests[index].body.as_deref();
    let json_body = |index| serde_json::from_str::<Value>(body(index).unwrap()).unwrap();
    assert_eq!((requests[0].method, body(0)), (Method::Get, None));
    assert_eq!((requests[1].method, body(1)), (Method::Post, Some("{}")));
    assert_eq!(
        requests[2].url,
        "https://relay.amblecode.com/calls/session/a%20b%2F%C3%A9!'()*/tracks/new"
    );
    assert_eq!(
        json_body(2),
        json!({ "tracks": [{ "location": "remote", "sessionId": "s", "trackName": "t" }] })
    );
    assert_eq!(
        json_body(3),
        json!({ "candidate": {
            "candidate": "c", "sdpMid": "0", "sdpMLineIndex": 0, "usernameFragment": "u",
        } })
    );
}
