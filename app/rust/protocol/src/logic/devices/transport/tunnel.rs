//! `network-tunnel/internal/codec.ts`.

use super::decode_text_fatal;

pub const NETWORK_TUNNEL_PROTOCOL_VERSION: u8 = 1;
pub const NETWORK_TUNNEL_HEADER_BYTES: usize = 16;
pub const NETWORK_TUNNEL_MAX_DATA_PAYLOAD_BYTES: usize = 64 * 1024;
pub const NETWORK_TUNNEL_DEFAULT_INITIAL_STREAM_WINDOW_BYTES: usize = 512 * 1024;
pub const NETWORK_TUNNEL_DEFAULT_INITIAL_CONNECTION_WINDOW_BYTES: usize = 4 * 1024 * 1024;
pub const NETWORK_TUNNEL_MAX_CONCURRENT_STREAMS: usize = 256;

const MAX_HOST_BYTES: usize = 1024;
const MAX_CLOSE_MESSAGE_BYTES: usize = 1024;
const MAX_PING_PAYLOAD_BYTES: usize = 64;

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum NetworkTunnelFrameType {
    Open = 1,
    Opened = 2,
    Data = 3,
    WindowUpdate = 4,
    HalfClose = 5,
    Close = 6,
    Ping = 7,
    Pong = 8,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum NetworkTunnelCloseReason {
    Normal = 0,
    RemoteClosed = 1,
    ConnectRefused = 2,
    HostUnreachable = 3,
    DnsFailed = 4,
    PolicyDenied = 5,
    Timeout = 6,
    StreamLimitExceeded = 7,
    FlowControlError = 8,
    ProtocolError = 9,
    InternalError = 10,
    Reset = 11,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum NetworkTunnelCodecErrorCode {
    TruncatedHeader,
    UnsupportedVersion,
    UnknownFrameType,
    LengthMismatch,
    PayloadTooLarge,
    InvalidStreamId,
    InvalidFlags,
    InvalidReserved,
    InvalidPayload,
    InvalidUtf8,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct NetworkTunnelCodecError {
    pub code: NetworkTunnelCodecErrorCode,
    pub message: String,
}

impl std::fmt::Display for NetworkTunnelCodecError {
    fn fmt(&self, formatter: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        formatter.write_str(&self.message)
    }
}

impl std::error::Error for NetworkTunnelCodecError {}

use NetworkTunnelCodecErrorCode as Code;

type Result<T> = std::result::Result<T, NetworkTunnelCodecError>;

fn fail<T>(code: Code, message: impl Into<String>) -> Result<T> {
    Err(NetworkTunnelCodecError {
        code,
        message: message.into(),
    })
}

/// Numbers are wide so that out-of-range input is refused here, as in TypeScript. Decoding
/// always fills `flags` and a ping or pong `payload`.
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum NetworkTunnelFrame {
    Open {
        stream_id: i64,
        host: String,
        port: i64,
        flags: Option<i64>,
    },
    Opened {
        stream_id: i64,
        initial_window_bytes: i64,
        flags: Option<i64>,
    },
    Data {
        stream_id: i64,
        data: Vec<u8>,
        flags: Option<i64>,
    },
    WindowUpdate {
        stream_id: i64,
        credit_bytes: i64,
        flags: Option<i64>,
    },
    HalfClose {
        stream_id: i64,
        flags: Option<i64>,
    },
    Close {
        stream_id: i64,
        /// A [`NetworkTunnelCloseReason`] value.
        reason: i64,
        message: Option<String>,
        flags: Option<i64>,
    },
    Ping {
        payload: Option<Vec<u8>>,
        flags: Option<i64>,
    },
    Pong {
        payload: Option<Vec<u8>>,
        flags: Option<i64>,
    },
}

impl NetworkTunnelFrame {
    pub fn frame_type(&self) -> NetworkTunnelFrameType {
        use NetworkTunnelFrameType as Type;
        match self {
            Self::Open { .. } => Type::Open,
            Self::Opened { .. } => Type::Opened,
            Self::Data { .. } => Type::Data,
            Self::WindowUpdate { .. } => Type::WindowUpdate,
            Self::HalfClose { .. } => Type::HalfClose,
            Self::Close { .. } => Type::Close,
            Self::Ping { .. } => Type::Ping,
            Self::Pong { .. } => Type::Pong,
        }
    }

    pub fn flags(&self) -> Option<i64> {
        match self {
            Self::Open { flags, .. }
            | Self::Opened { flags, .. }
            | Self::Data { flags, .. }
            | Self::WindowUpdate { flags, .. }
            | Self::HalfClose { flags, .. }
            | Self::Close { flags, .. }
            | Self::Ping { flags, .. }
            | Self::Pong { flags, .. } => *flags,
        }
    }
}

fn uint32(value: i64, code: Code, name: &str) -> Result<u32> {
    u32::try_from(value).or_else(|_| fail(code, format!("Invalid {name}: {value}")))
}

fn stream_id(value: i64) -> Result<u32> {
    let id = uint32(value, Code::InvalidStreamId, "streamId")?;
    if id == 0 {
        return fail(Code::InvalidStreamId, "Stream frame requires streamId >= 1");
    }
    Ok(id)
}

fn frame(
    kind: NetworkTunnelFrameType,
    flags: i64,
    stream_id: u32,
    payload: &[u8],
) -> Result<Vec<u8>> {
    let Ok(flags) = u16::try_from(flags) else {
        return fail(Code::InvalidFlags, format!("Invalid flags: {flags}"));
    };
    let mut out = Vec::with_capacity(NETWORK_TUNNEL_HEADER_BYTES + payload.len());
    out.push(NETWORK_TUNNEL_PROTOCOL_VERSION);
    out.push(kind as u8);
    out.extend_from_slice(&flags.to_be_bytes());
    out.extend_from_slice(&stream_id.to_be_bytes());
    out.extend_from_slice(&(payload.len() as u32).to_be_bytes());
    out.extend_from_slice(&[0; 4]);
    out.extend_from_slice(payload);
    Ok(out)
}

pub fn encode_network_tunnel_frame(input: &NetworkTunnelFrame) -> Result<Vec<u8>> {
    let flags = input.flags().unwrap_or(0);
    let kind = input.frame_type();
    match input {
        NetworkTunnelFrame::Open {
            stream_id: id,
            host,
            port,
            ..
        } => {
            let id = stream_id(*id)?;
            let Some(port) = u16::try_from(*port).ok().filter(|port| *port >= 1) else {
                return fail(Code::InvalidPayload, format!("Invalid port: {port}"));
            };
            if host.is_empty() || host.len() > MAX_HOST_BYTES {
                return fail(
                    Code::InvalidPayload,
                    format!("Invalid host length: {}", host.len()),
                );
            }
            let mut payload = port.to_be_bytes().to_vec();
            payload.extend_from_slice(&(host.len() as u16).to_be_bytes());
            payload.extend_from_slice(host.as_bytes());
            frame(kind, flags, id, &payload)
        }
        NetworkTunnelFrame::Opened {
            stream_id: id,
            initial_window_bytes,
            ..
        } => {
            let id = stream_id(*id)?;
            let window = uint32(
                *initial_window_bytes,
                Code::InvalidPayload,
                "initialWindowBytes",
            )?;
            frame(kind, flags, id, &window.to_be_bytes())
        }
        NetworkTunnelFrame::Data {
            stream_id: id,
            data,
            ..
        } => {
            let id = stream_id(*id)?;
            if data.len() > NETWORK_TUNNEL_MAX_DATA_PAYLOAD_BYTES {
                return fail(
                    Code::PayloadTooLarge,
                    format!(
                        "Data payload {} exceeds max {NETWORK_TUNNEL_MAX_DATA_PAYLOAD_BYTES}",
                        data.len()
                    ),
                );
            }
            frame(kind, flags, id, data)
        }
        NetworkTunnelFrame::WindowUpdate {
            stream_id: id,
            credit_bytes,
            ..
        } => {
            let id = uint32(*id, Code::InvalidStreamId, "streamId")?;
            let credit = uint32(*credit_bytes, Code::InvalidPayload, "creditBytes")?;
            if credit == 0 {
                return fail(Code::InvalidPayload, "WindowUpdate creditBytes must be > 0");
            }
            frame(kind, flags, id, &credit.to_be_bytes())
        }
        NetworkTunnelFrame::HalfClose { stream_id: id, .. } => {
            frame(kind, flags, stream_id(*id)?, &[])
        }
        NetworkTunnelFrame::Close {
            stream_id: id,
            reason,
            message,
            ..
        } => {
            let id = stream_id(*id)?;
            let Some(reason) = u16::try_from(*reason)
                .ok()
                .filter(|reason| *reason <= NetworkTunnelCloseReason::Reset as u16)
            else {
                return fail(
                    Code::InvalidPayload,
                    format!("Invalid close reason: {reason}"),
                );
            };
            let message = message.as_deref().unwrap_or("");
            if message.len() > MAX_CLOSE_MESSAGE_BYTES {
                return fail(
                    Code::PayloadTooLarge,
                    format!(
                        "Close message length {} exceeds max {MAX_CLOSE_MESSAGE_BYTES}",
                        message.len()
                    ),
                );
            }
            let mut payload = reason.to_be_bytes().to_vec();
            payload.extend_from_slice(message.as_bytes());
            frame(kind, flags, id, &payload)
        }
        NetworkTunnelFrame::Ping { payload, .. } | NetworkTunnelFrame::Pong { payload, .. } => {
            let payload = payload.as_deref().unwrap_or_default();
            if payload.len() > MAX_PING_PAYLOAD_BYTES {
                return fail(
                    Code::PayloadTooLarge,
                    format!(
                        "{} payload length {} exceeds max {MAX_PING_PAYLOAD_BYTES}",
                        ping_name(kind),
                        payload.len()
                    ),
                );
            }
            frame(kind, flags, 0, payload)
        }
    }
}

fn ping_name(kind: NetworkTunnelFrameType) -> &'static str {
    if kind == NetworkTunnelFrameType::Ping {
        "ping"
    } else {
        "pong"
    }
}

fn be32(bytes: &[u8]) -> u32 {
    u32::from_be_bytes([bytes[0], bytes[1], bytes[2], bytes[3]])
}

fn be16(bytes: &[u8]) -> u16 {
    u16::from_be_bytes([bytes[0], bytes[1]])
}

fn utf8(bytes: &[u8], label: &str) -> Result<String> {
    decode_text_fatal(bytes).map_or_else(
        || fail(Code::InvalidUtf8, format!("Invalid UTF-8 in {label}")),
        Ok,
    )
}

pub fn decode_network_tunnel_frame(bytes: &[u8]) -> Result<NetworkTunnelFrame> {
    if bytes.len() < NETWORK_TUNNEL_HEADER_BYTES {
        return fail(
            Code::TruncatedHeader,
            format!(
                "Expected at least {NETWORK_TUNNEL_HEADER_BYTES} bytes, got {}",
                bytes.len()
            ),
        );
    }
    let (header, payload) = bytes.split_at(NETWORK_TUNNEL_HEADER_BYTES);
    let version = header[0];
    if version != NETWORK_TUNNEL_PROTOCOL_VERSION {
        return fail(
            Code::UnsupportedVersion,
            format!("Unsupported network tunnel protocol version: {version}"),
        );
    }
    let kind = header[1];
    let flags = Some(i64::from(be16(&header[2..])));
    let id = i64::from(be32(&header[4..]));
    let length = be32(&header[8..]) as usize;
    if be32(&header[12..]) != 0 {
        return fail(Code::InvalidReserved, "Reserved header bits must be 0");
    }
    if length != payload.len() {
        return fail(
            Code::LengthMismatch,
            format!(
                "Header payloadLength {length} does not match buffer payload length {}",
                payload.len()
            ),
        );
    }
    let stream = |name: &str| {
        if id == 0 {
            fail(
                Code::InvalidStreamId,
                format!("{name} requires streamId >= 1"),
            )
        } else {
            Ok(id)
        }
    };
    match kind {
        1 => {
            let stream_id = stream("Open")?;
            if length < 4 {
                return fail(Code::InvalidPayload, "Open payload too short");
            }
            let port = be16(payload);
            let host_length = usize::from(be16(&payload[2..]));
            if port < 1 {
                return fail(Code::InvalidPayload, format!("Invalid Open port: {port}"));
            }
            if host_length == 0 || host_length > MAX_HOST_BYTES {
                return fail(
                    Code::InvalidPayload,
                    format!("Invalid Open host length: {host_length}"),
                );
            }
            if length != 4 + host_length {
                return fail(
                    Code::InvalidPayload,
                    format!(
                        "Open payload length {length} does not match host length {host_length}"
                    ),
                );
            }
            Ok(NetworkTunnelFrame::Open {
                stream_id,
                host: utf8(&payload[4..], "Open host")?,
                port: i64::from(port),
                flags,
            })
        }
        2 => {
            let stream_id = stream("Opened")?;
            if length != 4 {
                return fail(Code::InvalidPayload, "Opened payload must be 4 bytes");
            }
            Ok(NetworkTunnelFrame::Opened {
                stream_id,
                initial_window_bytes: i64::from(be32(payload)),
                flags,
            })
        }
        3 => {
            let stream_id = stream("Data")?;
            if length > NETWORK_TUNNEL_MAX_DATA_PAYLOAD_BYTES {
                return fail(
                    Code::PayloadTooLarge,
                    format!(
                        "Data payload {length} exceeds max {NETWORK_TUNNEL_MAX_DATA_PAYLOAD_BYTES}"
                    ),
                );
            }
            Ok(NetworkTunnelFrame::Data {
                stream_id,
                data: payload.to_vec(),
                flags,
            })
        }
        4 => {
            if length != 4 {
                return fail(Code::InvalidPayload, "WindowUpdate payload must be 4 bytes");
            }
            let credit = be32(payload);
            if credit == 0 {
                return fail(Code::InvalidPayload, "WindowUpdate creditBytes must be > 0");
            }
            Ok(NetworkTunnelFrame::WindowUpdate {
                stream_id: id,
                credit_bytes: i64::from(credit),
                flags,
            })
        }
        5 => {
            let stream_id = stream("HalfClose")?;
            if length != 0 {
                return fail(Code::InvalidPayload, "HalfClose payload must be empty");
            }
            Ok(NetworkTunnelFrame::HalfClose { stream_id, flags })
        }
        6 => {
            let stream_id = stream("Close")?;
            if length < 2 {
                return fail(Code::InvalidPayload, "Close payload too short");
            }
            if length - 2 > MAX_CLOSE_MESSAGE_BYTES {
                return fail(
                    Code::PayloadTooLarge,
                    format!("Close message exceeds max {MAX_CLOSE_MESSAGE_BYTES} bytes"),
                );
            }
            let reason = be16(payload);
            if reason > NetworkTunnelCloseReason::Reset as u16 {
                return fail(
                    Code::InvalidPayload,
                    format!("Unknown close reason: {reason}"),
                );
            }
            let message = if length == 2 {
                None
            } else {
                Some(utf8(&payload[2..], "Close message")?)
            };
            Ok(NetworkTunnelFrame::Close {
                stream_id,
                reason: i64::from(reason),
                message,
                flags,
            })
        }
        7 | 8 => {
            let name = if kind == 7 { "ping" } else { "pong" };
            if id != 0 {
                return fail(
                    Code::InvalidStreamId,
                    format!("{name} requires streamId === 0"),
                );
            }
            if length > MAX_PING_PAYLOAD_BYTES {
                return fail(
                    Code::PayloadTooLarge,
                    format!("{name} payload exceeds max {MAX_PING_PAYLOAD_BYTES} bytes"),
                );
            }
            let payload = Some(payload.to_vec());
            Ok(if kind == 7 {
                NetworkTunnelFrame::Ping { payload, flags }
            } else {
                NetworkTunnelFrame::Pong { payload, flags }
            })
        }
        _ => fail(
            Code::UnknownFrameType,
            format!("Unknown network tunnel frame type: {kind}"),
        ),
    }
}
