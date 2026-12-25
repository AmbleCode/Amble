//! Cloudflare Calls (WebRTC SFU) signaling client, as `calls-client.ts`.
//!
//! Talks to the relay worker's `/calls/*` gateway, never to Cloudflare directly.
//! The HTTP transport is injected through [`Fetch`]. Requests need a Tokio
//! runtime with its time driver enabled.

use std::{collections::BTreeMap, fmt, future::Future, pin::Pin, sync::Arc, time::Duration};

use serde::{Deserialize, Serialize};
use serde_json::{json, Value};

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Method {
    Get,
    Post,
}

#[derive(Debug, Clone)]
pub struct HttpRequest {
    pub url: String,
    pub method: Method,
    /// Header names as they go on the wire.
    pub headers: BTreeMap<String, String>,
    pub body: Option<String>,
}

#[derive(Debug, Clone)]
pub struct HttpResponse {
    pub status: u16,
    /// The whole body; empty if it could not be read.
    pub body: Vec<u8>,
}

/// The transport failed before a response arrived.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct FetchError(pub String);

pub type FetchFuture = Pin<Box<dyn Future<Output = Result<HttpResponse, FetchError>> + Send>>;

/// HTTP transport. Implementations must not forward `Authorization` across
/// origins when following redirects. Dropping the future must abort the request.
pub trait Fetch: Send + Sync {
    fn fetch(&self, request: HttpRequest) -> FetchFuture;
}

impl<F: Fn(HttpRequest) -> FetchFuture + Send + Sync> Fetch for F {
    fn fetch(&self, request: HttpRequest) -> FetchFuture {
        self(request)
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum SdpType {
    Offer,
    Answer,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct CallsSessionDescription {
    #[serde(rename = "type")]
    pub kind: SdpType,
    pub sdp: String,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(
    tag = "location",
    rename_all = "lowercase",
    rename_all_fields = "camelCase"
)]
pub enum CallsTrack {
    Local {
        #[serde(skip_serializing_if = "Option::is_none")]
        track_name: Option<String>,
        #[serde(skip_serializing_if = "Option::is_none")]
        mid: Option<String>,
        /// Optional per-track SDP (e.g. simulcast layers).
        #[serde(skip_serializing_if = "Option::is_none")]
        sdp: Option<String>,
    },
    Remote {
        #[serde(skip_serializing_if = "Option::is_none")]
        session_id: Option<String>,
        #[serde(skip_serializing_if = "Option::is_none")]
        track_name: Option<String>,
        #[serde(skip_serializing_if = "Option::is_none")]
        mid: Option<String>,
    },
}

/// For reading the entries of an `ice_servers` list.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct CallsIceServer {
    pub urls: IceUrls,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub username: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub credential: Option<String>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(untagged)]
pub enum IceUrls {
    One(String),
    Many(Vec<String>),
}

#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize)]
pub struct IceCandidate {
    pub candidate: String,
    #[serde(rename = "sdpMid", skip_serializing_if = "Option::is_none")]
    pub sdp_mid: Option<String>,
    #[serde(rename = "sdpMLineIndex", skip_serializing_if = "Option::is_none")]
    pub sdp_m_line_index: Option<u32>,
    #[serde(rename = "usernameFragment", skip_serializing_if = "Option::is_none")]
    pub username_fragment: Option<String>,
}

#[derive(Debug, Clone, PartialEq)]
pub struct CallsSessionResult {
    pub session_id: String,
    pub session_description: Option<CallsSessionDescription>,
    /// Passed through from the gateway unvalidated.
    pub tracks: Option<Vec<Value>>,
    /// Passed through from the gateway unvalidated.
    pub ice_servers: Option<Vec<Value>>,
}

#[derive(Debug, Clone, PartialEq)]
pub struct CallsTurnKeys {
    pub turn_key_id: Option<String>,
    /// Passed through from the gateway unvalidated.
    pub ice_servers: Vec<Value>,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum CallsErrorCode {
    Unconfigured,
    Unauthorized,
    BadRequest,
    UpstreamFailed,
    Unreachable,
    Timeout,
    InvalidResponse,
}

impl CallsErrorCode {
    pub fn as_str(self) -> &'static str {
        match self {
            Self::Unconfigured => "CALLS_UNCONFIGURED",
            Self::Unauthorized => "CALLS_UNAUTHORIZED",
            Self::BadRequest => "CALLS_BAD_REQUEST",
            Self::UpstreamFailed => "CALLS_UPSTREAM_FAILED",
            Self::Unreachable => "CALLS_UNREACHABLE",
            Self::Timeout => "CALLS_TIMEOUT",
            Self::InvalidResponse => "CALLS_INVALID_RESPONSE",
        }
    }
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct CallsError {
    pub code: CallsErrorCode,
    pub message: Option<String>,
}

impl fmt::Display for CallsError {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        f.write_str(self.code.as_str())?;
        match &self.message {
            Some(message) => write!(f, ": {message}"),
            None => Ok(()),
        }
    }
}

impl std::error::Error for CallsError {}

pub type CallsResult<T> = Result<T, CallsError>;

#[derive(Clone)]
pub struct TurnAuthorization {
    pub token: String,
    pub host_id: String,
}

pub type TurnAuthorizationFn = Box<dyn Fn() -> Option<TurnAuthorization> + Send + Sync>;

pub struct CallsGatewayClientOptions {
    /// Worker origin or a full `/calls` base.
    pub base_url: String,
    /// Optional `CALLS_GATEWAY_TOKEN` the worker may require. Never the Calls API token.
    pub gateway_token: Option<String>,
    /// Live account access from the host's trusted local account boundary. TURN only.
    pub turn_authorization: Option<TurnAuthorizationFn>,
    pub fetch: Arc<dyn Fetch>,
    /// Defaults to 10 seconds.
    pub timeout: Option<Duration>,
}

impl CallsGatewayClientOptions {
    pub fn new(base_url: impl Into<String>, fetch: Arc<dyn Fetch>) -> Self {
        Self {
            base_url: base_url.into(),
            gateway_token: None,
            turn_authorization: None,
            fetch,
            timeout: None,
        }
    }
}

const DEFAULT_TIMEOUT: Duration = Duration::from_secs(10);

/// JavaScript `String.prototype.trim`.
fn js_trim(value: &str) -> &str {
    value.trim_matches(|c: char| (c.is_whitespace() && c != '\u{85}') || c == '\u{feff}')
}

fn resolve_calls_base(base_url: &str) -> String {
    let trimmed = js_trim(base_url).trim_end_matches('/');
    if trimmed.ends_with("/calls") {
        trimmed.to_owned()
    } else {
        format!("{trimmed}/calls")
    }
}

/// Invalid or custom relay addresses never receive an account bearer.
fn is_managed_turn_origin(base: &str) -> bool {
    url::Url::parse(base).is_ok_and(|url| {
        matches!(
            url.origin().ascii_serialization().as_str(),
            "https://relay.amblecode.com" | "https://relay.lyrestudio.net"
        ) && url.path() == "/calls"
            && url.query().unwrap_or("").is_empty()
            && url.fragment().unwrap_or("").is_empty()
            && url.username().is_empty()
            && url.password().unwrap_or("").is_empty()
    })
}

/// JavaScript `encodeURIComponent`.
fn encode_component(value: &str) -> String {
    let mut out = String::with_capacity(value.len());
    for byte in value.bytes() {
        if byte.is_ascii_alphanumeric() || b"-_.!~*'()".contains(&byte) {
            out.push(char::from(byte));
        } else {
            out.push_str(&format!("%{byte:02X}"));
        }
    }
    out
}

fn session_path(session_id: &str, action: &str) -> String {
    format!("/session/{}/{action}", encode_component(session_id))
}

fn error_for_status(status: u16) -> CallsErrorCode {
    match status {
        401 | 403 => CallsErrorCode::Unauthorized,
        503 => CallsErrorCode::Unconfigured,
        400 | 413 | 422 => CallsErrorCode::BadRequest,
        _ => CallsErrorCode::UpstreamFailed,
    }
}

/// `Response.json()`: lossy UTF-8 with an optional byte order mark.
fn parse_json(body: &[u8]) -> Option<Value> {
    let text = String::from_utf8_lossy(body);
    serde_json::from_str(text.strip_prefix('\u{feff}').unwrap_or(&text)).ok()
}

fn as_session_result(value: Value) -> Option<CallsSessionResult> {
    let session_id = value.get("sessionId")?.as_str()?;
    // The limit counts UTF-16 units, as `String.length` does.
    if session_id.is_empty() || session_id.encode_utf16().count() > 256 {
        return None;
    }
    let session_description = value.get("sessionDescription").and_then(|description| {
        let sdp = description.get("sdp")?.as_str()?.to_owned();
        let kind = match description.get("type").and_then(Value::as_str) {
            Some("answer") => SdpType::Answer,
            _ => SdpType::Offer,
        };
        Some(CallsSessionDescription { kind, sdp })
    });
    Some(CallsSessionResult {
        session_id: session_id.to_owned(),
        session_description,
        tracks: value.get("tracks").and_then(Value::as_array).cloned(),
        ice_servers: value.get("iceServers").and_then(Value::as_array).cloned(),
    })
}

fn as_turn_keys(value: Value) -> Option<CallsTurnKeys> {
    Some(CallsTurnKeys {
        ice_servers: value.get("iceServers")?.as_array()?.clone(),
        turn_key_id: value
            .get("turnKeyId")
            .and_then(Value::as_str)
            .map(str::to_owned),
    })
}

fn validated<T>(value: Value, validate: fn(Value) -> Option<T>) -> CallsResult<T> {
    validate(value).ok_or(CallsError {
        code: CallsErrorCode::InvalidResponse,
        message: None,
    })
}

pub struct CallsGatewayClient {
    base_url: String,
    managed_turn_origin: bool,
    options: CallsGatewayClientOptions,
}

pub fn create_calls_gateway_client(options: CallsGatewayClientOptions) -> CallsGatewayClient {
    let base_url = resolve_calls_base(&options.base_url);
    CallsGatewayClient {
        managed_turn_origin: is_managed_turn_origin(&base_url),
        base_url,
        options,
    }
}

impl CallsGatewayClient {
    pub fn base_url(&self) -> &str {
        &self.base_url
    }

    pub async fn health(&self) -> CallsResult<()> {
        let value = self.request(Method::Get, "/health", None).await?;
        validated(value, |value| {
            (value.get("status").and_then(Value::as_str) == Some("ok")).then_some(())
        })
    }

    pub async fn create_session(
        &self,
        session_description: &CallsSessionDescription,
        tracks: Option<&[CallsTrack]>,
    ) -> CallsResult<CallsSessionResult> {
        let mut body = json!({ "sessionDescription": session_description });
        if let Some(tracks) = tracks {
            body["tracks"] = json!(tracks);
        }
        self.session_request("/session", body).await
    }

    pub async fn add_tracks(
        &self,
        session_id: &str,
        tracks: &[CallsTrack],
    ) -> CallsResult<CallsSessionResult> {
        let path = session_path(session_id, "tracks/new");
        self.session_request(&path, json!({ "tracks": tracks }))
            .await
    }

    pub async fn close_tracks(
        &self,
        session_id: &str,
        tracks: &[CallsTrack],
    ) -> CallsResult<CallsSessionResult> {
        let path = session_path(session_id, "tracks/close");
        self.session_request(&path, json!({ "tracks": tracks }))
            .await
    }

    pub async fn renegotiate(
        &self,
        session_id: &str,
        session_description: &CallsSessionDescription,
    ) -> CallsResult<CallsSessionResult> {
        let path = session_path(session_id, "renegotiate");
        self.session_request(&path, json!({ "sessionDescription": session_description }))
            .await
    }

    /// Resolves to whatever JSON the gateway replied with (`{}` if none).
    pub async fn trickle(&self, session_id: &str, candidate: &IceCandidate) -> CallsResult<Value> {
        let path = session_path(session_id, "trickle");
        self.request(Method::Post, &path, Some(json!({ "candidate": candidate })))
            .await
    }

    pub async fn get_turn_keys(&self) -> CallsResult<CallsTurnKeys> {
        let value = self.request(Method::Post, "/turn", None).await?;
        validated(value, as_turn_keys)
    }

    async fn session_request(&self, path: &str, body: Value) -> CallsResult<CallsSessionResult> {
        let value = self.request(Method::Post, path, Some(body)).await?;
        validated(value, as_session_result)
    }

    fn authorize_turn_request(&self, path: &str, headers: &mut BTreeMap<String, String>) {
        if path != "/turn" || headers.contains_key("Authorization") || !self.managed_turn_origin {
            return;
        }
        let read = self.options.turn_authorization.as_ref();
        let Some(account) = read.and_then(|read| read()) else {
            return;
        };
        headers.insert("Authorization".into(), format!("Bearer {}", account.token));
        headers.insert("X-Amble-Host-ID".into(), account.host_id.clone());
        // COMPAT(lyreWireNames): a pre-rename relay reads the old spelling; remove after 2027-05-16.
        headers.insert("X-Lyre-Host-ID".into(), account.host_id);
    }

    async fn request(&self, method: Method, path: &str, body: Option<Value>) -> CallsResult<Value> {
        let mut headers =
            BTreeMap::from([("Content-Type".to_owned(), "application/json".to_owned())]);
        let token = self.options.gateway_token.as_deref().map(js_trim);
        if let Some(token) = token.filter(|token| !token.is_empty()) {
            headers.insert("Authorization".into(), format!("Bearer {token}"));
        }
        self.authorize_turn_request(path, &mut headers);
        let body = match body {
            Some(body) => Some(body.to_string()),
            None => (method == Method::Post).then(|| "{}".to_owned()),
        };
        let request = HttpRequest {
            url: format!("{}{path}", self.base_url),
            method,
            headers,
            body,
        };
        let timeout = self.options.timeout.unwrap_or(DEFAULT_TIMEOUT);
        let response = tokio::time::timeout(timeout, self.options.fetch.fetch(request))
            .await
            .map_err(|_| CallsError {
                code: CallsErrorCode::Timeout,
                message: Some("This operation was aborted".to_owned()),
            })?
            .map_err(|FetchError(message)| CallsError {
                code: CallsErrorCode::Unreachable,
                message: Some(message),
            })?;
        let parsed = parse_json(&response.body);
        if !(200..300).contains(&response.status) {
            let message = parsed
                .as_ref()
                .and_then(|value| value.get("error"))
                .and_then(Value::as_str)
                .filter(|message| !message.is_empty())
                .map(str::to_owned);
            return Err(CallsError {
                code: error_for_status(response.status),
                message,
            });
        }
        Ok(parsed.unwrap_or_else(|| json!({})))
    }
}
