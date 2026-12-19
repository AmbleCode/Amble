//! Previews: authentication intents, direct frames, idle time, navigation and RTC signals.

use serde_json::{json, Value};
use url::Url;

use super::is_js_space;
use crate::generated::{
    preview_authentication::PREVIEW_AUTH_INTENT_SCHEMA,
    preview_navigation::PREVIEW_NAVIGATION_PATH_SCHEMA,
};

pub const PREVIEW_AUTH_INTENT_PATH: &str = "/__lyre/preview-auth/start";

const DENIED: &str = "PREVIEW_ACCESS_DENIED";

/// `parsePreviewAuthIntent`: a page nominates an intent, never launch or callback authority.
pub fn parse_preview_auth_intent(raw: &str, app_origin: &str) -> Option<Value> {
    if raw.encode_utf16().count() > 1024 {
        return None;
    }
    let url = Url::parse(raw).ok()?;
    if url.origin().ascii_serialization() != app_origin
        || url.path() != PREVIEW_AUTH_INTENT_PATH
        || url.fragment().is_some_and(|f| !f.is_empty())
    {
        return None;
    }
    let pairs: Vec<(String, String)> = url.query_pairs().into_owned().collect();
    let get = |name: &str| pairs.iter().find(|(k, _)| k == name).map(|(_, v)| v);
    if pairs.len() != 2 {
        return None;
    }
    PREVIEW_AUTH_INTENT_SCHEMA
        .validate(&json!({ "providerId": get("provider")?, "appAttemptId": get("request")? }))
        .ok()
}

const HEADER: usize = 39;
const MAX_PAYLOAD: usize = 65_536;

/// A WebSocket message: text or binary.
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum Frame {
    Text(String),
    Binary(Vec<u8>),
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Side {
    Client,
    Server,
}

/// `PreviewDirectFrames`: socket freshness and replay rejection on top of E2EE.
#[derive(Debug)]
pub struct PreviewDirectFrames {
    nonce: [u8; 32],
    side: Side,
    sent: u64,
    received: u64,
}

impl PreviewDirectFrames {
    pub fn new(nonce: &str, side: Side) -> Result<Self, &'static str> {
        let digit = |b: u8| match b {
            b'0'..=b'9' => Some(b - b'0'),
            b'a'..=b'f' => Some(b - b'a' + 10),
            _ => None,
        };
        if nonce.len() != 64 {
            return Err(DENIED);
        }
        let mut bytes = [0; 32];
        for (byte, pair) in bytes.iter_mut().zip(nonce.as_bytes().chunks(2)) {
            *byte = digit(pair[0]).ok_or(DENIED)? * 16 + digit(pair[1]).ok_or(DENIED)?;
        }
        Ok(Self {
            nonce: bytes,
            side,
            sent: 0,
            received: 0,
        })
    }

    pub fn encode(&mut self, data: &Frame) -> Result<Vec<u8>, &'static str> {
        const LIMIT: &str = "PREVIEW_BUFFER_LIMIT";
        let (kind, bytes) = match data {
            Frame::Text(text) => (0, text.as_bytes()),
            Frame::Binary(bytes) => (1, bytes.as_slice()),
        };
        let sequence = u32::try_from(self.sent).map_err(|_| LIMIT)?;
        if bytes.len() > MAX_PAYLOAD {
            return Err(LIMIT);
        }
        self.sent += 1;
        let mut record = Vec::with_capacity(HEADER + bytes.len());
        record.push(1);
        record.extend_from_slice(&self.nonce);
        record.extend_from_slice(&sequence.to_be_bytes());
        record.push(kind);
        record.push(u8::from(self.side == Side::Server));
        record.extend_from_slice(bytes);
        Ok(record)
    }

    pub fn decode(&mut self, data: &Frame) -> Result<Frame, &'static str> {
        let Frame::Binary(record) = data else {
            return Err(DENIED);
        };
        if !(HEADER..=HEADER + MAX_PAYLOAD).contains(&record.len()) {
            return Err(DENIED);
        }
        let sequence = u32::from_be_bytes([record[33], record[34], record[35], record[36]]);
        if record[0] != 1
            || record[1..33] != self.nonce
            || u64::from(sequence) != self.received
            || record[37] > 1
            || record[38] != u8::from(self.side == Side::Client)
        {
            return Err(DENIED);
        }
        let body = &record[HEADER..];
        let result = if record[37] == 0 {
            let text =
                std::str::from_utf8(body).map_err(|_| "ERR_ENCODING_INVALID_ENCODED_DATA")?;
            // `TextDecoder` drops a leading byte order mark.
            Frame::Text(text.strip_prefix('\u{feff}').unwrap_or(text).to_owned())
        } else {
            Frame::Binary(body.to_vec())
        };
        self.received += 1;
        Ok(result)
    }
}

/// `PREVIEW_IDLE_MINUTES`; zero means never.
pub const PREVIEW_IDLE_MINUTES: [u64; 13] = [5, 10, 15, 20, 25, 30, 45, 60, 120, 180, 240, 300, 0];

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct PreviewIdleSettings {
    pub local_minutes: u64,
    pub relay_minutes: u64,
}

/// `DEFAULT_PREVIEW_IDLE_SETTINGS`.
pub const DEFAULT_PREVIEW_IDLE_SETTINGS: PreviewIdleSettings = PreviewIdleSettings {
    local_minutes: 120,
    relay_minutes: 30,
};

/// `previewIdleTimeoutMs`; `route` is `local`, `relay`, `unknown` or absent.
pub fn preview_idle_timeout_ms(route: Option<&str>, settings: PreviewIdleSettings) -> Option<u64> {
    let minutes = if route == Some("relay") {
        settings.relay_minutes
    } else {
        settings.local_minutes
    };
    (minutes != 0).then(|| minutes * 60_000)
}

/// `resolvePreviewNavigationUrl`.
pub fn resolve_preview_navigation_url(origin: &str, path: &str) -> Result<String, &'static str> {
    if PREVIEW_NAVIGATION_PATH_SCHEMA
        .validate(&path.into())
        .is_err()
    {
        return Err(DENIED);
    }
    let base = Url::parse(origin).map_err(|_| "Invalid URL")?;
    let result = base.join(path).map_err(|_| "Invalid URL")?;
    if result.origin().ascii_serialization() != base.origin().ascii_serialization() {
        return Err(DENIED);
    }
    Ok(result.into())
}

/// The values after each `typ` in an ICE candidate, lower-cased.
fn candidate_types(candidate: &str) -> Vec<String> {
    let mut tokens = candidate.split(is_js_space).filter(|t| !t.is_empty());
    let mut types = Vec::new();
    while let Some(token) = tokens.next() {
        if token.eq_ignore_ascii_case("typ") {
            types.extend(tokens.next().map(str::to_lowercase));
        }
    }
    types
}

fn has_prefix(line: &str, prefix: &str) -> bool {
    line.get(..prefix.len())
        .is_some_and(|head| head.eq_ignore_ascii_case(prefix))
}

fn signal_passes(signal: &Value, allowed: &[&str]) -> bool {
    let passes = |candidate: &str| matches!(candidate_types(candidate).as_slice(), [one] if allowed.contains(&one.as_str()));
    if signal["kind"] == "candidate" {
        return signal["candidate"].as_str().is_some_and(passes);
    }
    signal["sdp"].as_str().is_some_and(|sdp| {
        sdp.split('\n').all(|line| {
            !has_prefix(line, "a=remote-candidates:")
                && (!has_prefix(line, "a=candidate:") || passes(line))
        })
    })
}

/// `isLanOnlyPreviewRtcSignal`: rejects relay and server-reflexive ICE, also inside SDP.
pub fn is_lan_only_preview_rtc_signal(signal: &Value) -> bool {
    signal_passes(signal, &["host"])
}

/// `isPreviewRtcSignalAllowed`; `relay` is the `transport: "relay"` argument.
pub fn is_preview_rtc_signal_allowed(signal: &Value, relay: bool) -> bool {
    if relay {
        signal_passes(signal, &["host", "srflx", "prflx", "relay"])
    } else {
        is_lan_only_preview_rtc_signal(signal)
    }
}
