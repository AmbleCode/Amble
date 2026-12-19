//! `binary-frames/`: terminal, file transfer, plugin, host route, and the demultiplexer.

use serde_json::{json, Value};

use super::diff::{decode_diff_frame, DiffFrame, InvalidDiffFrame, DIFF_OPCODES};
use super::{decode_text, decode_text_fatal, MAX_WEBSOCKET_MESSAGE_BYTES};
use crate::generated::binary_frames_terminal::{
    TERMINAL_REPLAY_METADATA_SCHEMA, TERMINAL_STREAM_RESIZE_SCHEMA,
};
use crate::generated::messages::TERMINAL_STATE_SCHEMA;
use crate::logic::devices::js::stringify;

/// `JSON.parse(new TextDecoder().decode(bytes))`; `None` where it throws.
fn decode_json(bytes: &[u8]) -> Option<Value> {
    serde_json::from_str(&decode_text(bytes)).ok()
}

// Terminal stream.

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum TerminalStreamOpcode {
    Output = 0x01,
    Input = 0x02,
    Resize = 0x03,
    Snapshot = 0x04,
    Restore = 0x05,
    ReplayBegin = 0x06,
    ReplayData = 0x07,
    ReplayEnd = 0x08,
}

impl TerminalStreamOpcode {
    pub const ALL: [Self; 8] = [
        Self::Output,
        Self::Input,
        Self::Resize,
        Self::Snapshot,
        Self::Restore,
        Self::ReplayBegin,
        Self::ReplayData,
        Self::ReplayEnd,
    ];

    pub fn from_byte(byte: u8) -> Option<Self> {
        Self::ALL.into_iter().find(|opcode| *opcode as u8 == byte)
    }
}

/// The payload is a view into the received bytes.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct TerminalStreamFrame<'a> {
    pub opcode: TerminalStreamOpcode,
    pub slot: u8,
    pub payload: &'a [u8],
}

/// Only the low byte of `slot` is sent.
pub fn encode_terminal_stream_frame(
    opcode: TerminalStreamOpcode,
    slot: i64,
    payload: &[u8],
) -> Vec<u8> {
    let mut bytes = Vec::with_capacity(2 + payload.len());
    bytes.push(opcode as u8);
    bytes.push((slot & 0xff) as u8);
    bytes.extend_from_slice(payload);
    bytes
}

pub fn decode_terminal_stream_frame(bytes: &[u8]) -> Option<TerminalStreamFrame<'_>> {
    let [opcode, slot, payload @ ..] = bytes else {
        return None;
    };
    Some(TerminalStreamFrame {
        opcode: TerminalStreamOpcode::from_byte(*opcode)?,
        slot: *slot,
        payload,
    })
}

/// `encodeTerminalSnapshotPayload`: `JSON.stringify(state)`.
pub fn encode_terminal_snapshot_payload(state: &Value) -> Vec<u8> {
    stringify(state).into_bytes()
}

/// The normalised `TerminalState`, or `None`.
pub fn decode_terminal_snapshot_payload(bytes: &[u8]) -> Option<Value> {
    let parsed = decode_json(bytes).unwrap_or(Value::Null);
    TERMINAL_STATE_SCHEMA.validate(&parsed).ok()
}

/// `encodeTerminalResizePayload`: `JSON.stringify(input)`.
pub fn encode_terminal_resize_payload(input: &Value) -> Vec<u8> {
    stringify(input).into_bytes()
}

pub fn decode_terminal_resize_payload(bytes: &[u8]) -> Option<Value> {
    let parsed = decode_json(bytes).unwrap_or(Value::Null);
    TERMINAL_STREAM_RESIZE_SCHEMA.validate(&parsed).ok()
}

/// `parseTerminalReplayMetadata`, which applies the same rules as its schema.
pub fn parse_terminal_replay_metadata(input: &Value) -> Option<Value> {
    TERMINAL_REPLAY_METADATA_SCHEMA.validate(input).ok()
}

// File transfer.

pub const FILE_BEGIN: u8 = 0x10;
pub const FILE_CHUNK: u8 = 0x11;
pub const FILE_END: u8 = 0x12;
pub const FILE_TRANSFER_OPCODES: [u8; 3] = [FILE_BEGIN, FILE_CHUNK, FILE_END];

#[derive(Debug, Clone, PartialEq)]
pub struct FileBeginMetadata {
    pub mime: String,
    /// A non-negative integer; JavaScript has no narrower type.
    pub size: f64,
    /// `"utf-8"` or `"binary"`.
    pub encoding: String,
    pub modified_at: String,
    pub revision: Option<String>,
    pub file_name: Option<String>,
}

#[derive(Debug, Clone, PartialEq)]
pub enum FileTransferFrame<'a> {
    Begin {
        request_id: String,
        metadata: FileBeginMetadata,
        payload: &'a [u8],
    },
    Chunk {
        request_id: String,
        payload: &'a [u8],
    },
    End {
        request_id: String,
        payload: &'a [u8],
    },
}

impl<'a> FileTransferFrame<'a> {
    pub fn opcode(&self) -> u8 {
        match self {
            Self::Begin { .. } => FILE_BEGIN,
            Self::Chunk { .. } => FILE_CHUNK,
            Self::End { .. } => FILE_END,
        }
    }

    pub fn payload(&self) -> &'a [u8] {
        match self {
            Self::Begin { payload, .. }
            | Self::Chunk { payload, .. }
            | Self::End { payload, .. } => payload,
        }
    }
}

#[derive(Debug, Clone, Copy)]
pub enum FileTransferInput<'a> {
    Begin {
        request_id: &'a str,
        /// Written as given: `JSON.stringify` keeps the caller's key order.
        metadata: &'a Value,
    },
    Chunk {
        request_id: &'a str,
        payload: &'a [u8],
    },
    End {
        request_id: &'a str,
    },
}

/// Errors carry the message of the `RangeError` TypeScript throws.
pub fn encode_file_transfer_frame(input: FileTransferInput<'_>) -> Result<Vec<u8>, &'static str> {
    let (opcode, request_id) = match input {
        FileTransferInput::Begin { request_id, .. } => (FILE_BEGIN, request_id),
        FileTransferInput::Chunk { request_id, .. } => (FILE_CHUNK, request_id),
        FileTransferInput::End { request_id } => (FILE_END, request_id),
    };
    if request_id.is_empty() {
        return Err("File transfer requestId is required");
    }
    if request_id.len() > 0xff {
        return Err("File transfer requestId is too long");
    }
    let mut bytes = vec![opcode, request_id.len() as u8];
    bytes.extend_from_slice(request_id.as_bytes());
    match input {
        FileTransferInput::Begin { metadata, .. } => {
            let metadata = stringify(metadata);
            let length =
                u16::try_from(metadata.len()).map_err(|_| "FileBegin metadata is too long")?;
            bytes.extend_from_slice(&length.to_be_bytes());
            bytes.extend_from_slice(metadata.as_bytes());
        }
        FileTransferInput::Chunk { payload, .. } => bytes.extend_from_slice(payload),
        FileTransferInput::End { .. } => {}
    }
    Ok(bytes)
}

fn parse_file_begin_metadata(input: &Value) -> Option<FileBeginMetadata> {
    let record = input.as_object()?;
    let text = |key: &str| record.get(key).and_then(Value::as_str).map(str::to_owned);
    // Present but not a string refuses the whole record.
    let optional = |key: &str| match record.get(key) {
        None => Some(None),
        Some(value) => value.as_str().map(|found| Some(found.to_owned())),
    };
    let mime = text("mime").filter(|mime| !mime.is_empty())?;
    let size = record
        .get("size")
        .and_then(Value::as_f64)
        .filter(|size| size.is_finite() && size.fract() == 0.0 && *size >= 0.0)?;
    let encoding = text("encoding").filter(|found| found == "utf-8" || found == "binary")?;
    Some(FileBeginMetadata {
        mime,
        size,
        encoding,
        modified_at: text("modifiedAt")?,
        revision: optional("revision")?,
        file_name: optional("fileName")?,
    })
}

pub fn decode_file_transfer_frame(bytes: &[u8]) -> Option<FileTransferFrame<'_>> {
    let [opcode, id_length, rest @ ..] = bytes else {
        return None;
    };
    let id_length = usize::from(*id_length);
    if !FILE_TRANSFER_OPCODES.contains(opcode) || id_length == 0 || id_length > rest.len() {
        return None;
    }
    let (id, body) = rest.split_at(id_length);
    let request_id = decode_text(id);
    match *opcode {
        FILE_BEGIN => {
            let [high, low, metadata @ ..] = body else {
                return None;
            };
            if usize::from(u16::from_be_bytes([*high, *low])) != metadata.len() {
                return None;
            }
            let metadata = parse_file_begin_metadata(&decode_json(metadata)?)?;
            Some(FileTransferFrame::Begin {
                request_id,
                metadata,
                payload: &[],
            })
        }
        FILE_CHUNK => Some(FileTransferFrame::Chunk {
            request_id,
            payload: body,
        }),
        _ => body.is_empty().then_some(FileTransferFrame::End {
            request_id,
            payload: &[],
        }),
    }
}

// Host route.

pub const HOST_ROUTE_OPCODE: u8 = 0x30;
pub const MAX_HOST_ROUTE_ID_BYTES: usize = 256;
pub const MAX_HOST_ROUTE_HEADER_BYTES: usize = 3 + MAX_HOST_ROUTE_ID_BYTES;
pub const MAX_HOST_CHANNEL_FRAME_BYTES: usize =
    (32 * 1024 * 1024 - MAX_HOST_ROUTE_HEADER_BYTES) / 6;
pub const MAX_ROUTED_PAYLOAD_BYTES: usize =
    MAX_WEBSOCKET_MESSAGE_BYTES - MAX_HOST_ROUTE_HEADER_BYTES;

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct HostRouteFrame<'a> {
    pub route_id: String,
    pub payload: &'a [u8],
}

pub fn encode_host_route_frame(route_id: &str, payload: &[u8]) -> Result<Vec<u8>, &'static str> {
    if route_id.is_empty() || route_id.len() > MAX_HOST_ROUTE_ID_BYTES {
        return Err("Invalid host route ID");
    }
    if payload.len() > MAX_ROUTED_PAYLOAD_BYTES {
        return Err("Host frame is too large");
    }
    let mut frame = Vec::with_capacity(3 + route_id.len() + payload.len());
    frame.push(HOST_ROUTE_OPCODE);
    frame.extend_from_slice(&(route_id.len() as u16).to_be_bytes());
    frame.extend_from_slice(route_id.as_bytes());
    frame.extend_from_slice(payload);
    Ok(frame)
}

pub fn decode_host_route_frame(bytes: &[u8]) -> Option<HostRouteFrame<'_>> {
    let [HOST_ROUTE_OPCODE, high, low, rest @ ..] = bytes else {
        return None;
    };
    let length = usize::from(u16::from_be_bytes([*high, *low]));
    if length == 0 || length > MAX_HOST_ROUTE_ID_BYTES || rest.len() < length {
        return None;
    }
    let (id, payload) = rest.split_at(length);
    if payload.len() > MAX_ROUTED_PAYLOAD_BYTES {
        return None;
    }
    Some(HostRouteFrame {
        route_id: decode_text_fatal(id)?,
        payload,
    })
}

// Plugin.

pub const PLUGIN_EVENT: u8 = 0x20;
pub const PLUGIN_OUTPUT: u8 = 0x21;
pub const PLUGIN_INPUT: u8 = 0x22;
pub const PLUGIN_FRAME_OPCODES: [u8; 3] = [PLUGIN_EVENT, PLUGIN_OUTPUT, PLUGIN_INPUT];
const MAX_PLUGIN_FRAME_HEADER_BYTES: usize = 2 + 0xff + 2 + 0xffff;
pub const MAX_PLUGIN_PAYLOAD_BYTES: usize =
    MAX_ROUTED_PAYLOAD_BYTES - MAX_PLUGIN_FRAME_HEADER_BYTES;

#[derive(Debug, Clone, PartialEq, Eq)]
pub enum PluginFrame<'a> {
    Event {
        subscription_id: String,
        payload: &'a [u8],
    },
    Output {
        request_id: String,
        payload: &'a [u8],
    },
    Input {
        request_id: String,
        plugin_id: String,
        method: String,
        payload: &'a [u8],
    },
}

impl PluginFrame<'_> {
    pub fn opcode(&self) -> u8 {
        match self {
            Self::Event { .. } => PLUGIN_EVENT,
            Self::Output { .. } => PLUGIN_OUTPUT,
            Self::Input { .. } => PLUGIN_INPUT,
        }
    }
}

pub fn is_plugin_frame_opcode(value: Option<u8>) -> bool {
    value.is_some_and(|value| PLUGIN_FRAME_OPCODES.contains(&value))
}

fn encode_plugin_frame(
    opcode: u8,
    id: &str,
    prefix: &[u8],
    payload: &[u8],
) -> Result<Vec<u8>, &'static str> {
    if id.is_empty() {
        return Err("Plugin frame ID is required");
    }
    if id.len() > 0xff {
        return Err("Plugin frame ID is too long");
    }
    let mut frame = Vec::with_capacity(2 + id.len() + prefix.len() + payload.len());
    frame.push(opcode);
    frame.push(id.len() as u8);
    frame.extend_from_slice(id.as_bytes());
    frame.extend_from_slice(prefix);
    frame.extend_from_slice(payload);
    Ok(frame)
}

pub fn encode_plugin_event_frame(
    subscription_id: &str,
    payload: &[u8],
) -> Result<Vec<u8>, &'static str> {
    encode_plugin_frame(PLUGIN_EVENT, subscription_id, &[], payload)
}

pub fn encode_plugin_output_frame(
    request_id: &str,
    payload: &[u8],
) -> Result<Vec<u8>, &'static str> {
    encode_plugin_frame(PLUGIN_OUTPUT, request_id, &[], payload)
}

pub fn encode_plugin_input_frame(
    request_id: &str,
    plugin_id: &str,
    method: &str,
    payload: &[u8],
) -> Result<Vec<u8>, &'static str> {
    let header = stringify(&json!({ "pluginId": plugin_id, "method": method }));
    let length = u16::try_from(header.len()).map_err(|_| "Plugin input header is too long")?;
    let mut prefix = length.to_be_bytes().to_vec();
    prefix.extend_from_slice(header.as_bytes());
    encode_plugin_frame(PLUGIN_INPUT, request_id, &prefix, payload)
}

pub fn decode_plugin_frame(bytes: &[u8]) -> Option<PluginFrame<'_>> {
    let [opcode, id_length, rest @ ..] = bytes else {
        return None;
    };
    let id_length = usize::from(*id_length);
    if !is_plugin_frame_opcode(Some(*opcode)) || id_length == 0 || id_length > rest.len() {
        return None;
    }
    let (id, body) = rest.split_at(id_length);
    let id = decode_text(id);
    match *opcode {
        PLUGIN_EVENT => Some(PluginFrame::Event {
            subscription_id: id,
            payload: body,
        }),
        PLUGIN_OUTPUT => Some(PluginFrame::Output {
            request_id: id,
            payload: body,
        }),
        _ => {
            let [high, low, rest @ ..] = body else {
                return None;
            };
            let length = usize::from(u16::from_be_bytes([*high, *low]));
            if length > rest.len() {
                return None;
            }
            let (header, payload) = rest.split_at(length);
            let header = decode_json(header)?;
            let field = |key: &str| {
                header
                    .get(key)
                    .and_then(Value::as_str)
                    .filter(|text| !text.is_empty())
                    .map(str::to_owned)
            };
            Some(PluginFrame::Input {
                request_id: id,
                plugin_id: field("pluginId")?,
                method: field("method")?,
                payload,
            })
        }
    }
}

/// A plugin value as JavaScript holds it: JSON, possibly with `Uint8Array`s inside.
#[derive(Debug, Clone)]
pub enum PluginValue<'a> {
    Null,
    Bool(bool),
    Number(f64),
    Text(String),
    Bytes(&'a [u8]),
    Array(Vec<PluginValue<'a>>),
    /// In insertion order.
    Object(Vec<(String, PluginValue<'a>)>),
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub enum PluginValueError {
    /// `RangeError`.
    Range(String),
    /// `TypeError`.
    Type(String),
}

impl std::fmt::Display for PluginValueError {
    fn fmt(&self, formatter: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        match self {
            Self::Range(message) | Self::Type(message) => formatter.write_str(message),
        }
    }
}

/// The byte rule: bytes cross the wire only as the whole value.
pub fn assert_plugin_wire_value(
    value: &PluginValue<'_>,
    label: &str,
) -> Result<(), PluginValueError> {
    if let PluginValue::Bytes(bytes) = value {
        if bytes.len() > MAX_PLUGIN_PAYLOAD_BYTES {
            return Err(PluginValueError::Range(format!(
                "{label} is {} bytes; one value carries at most {MAX_PLUGIN_PAYLOAD_BYTES} bytes",
                bytes.len()
            )));
        }
        return Ok(());
    }
    match find_nested_bytes(value, label) {
        Some(nested) => Err(PluginValueError::Type(format!(
            "{nested} is a Uint8Array. Bytes cross the wire only as the whole value: send the Uint8Array itself, or encode it into the value."
        ))),
        None => Ok(()),
    }
}

/// An array-index property name, which `Object.entries` lists first, in numeric order.
fn array_index(key: &str) -> Option<u32> {
    let index: u32 = key.parse().ok()?;
    (index != u32::MAX && index.to_string() == key).then_some(index)
}

fn find_nested_bytes(value: &PluginValue<'_>, path: &str) -> Option<String> {
    match value {
        PluginValue::Bytes(_) => Some(path.to_owned()),
        PluginValue::Array(items) => items
            .iter()
            .enumerate()
            .find_map(|(index, item)| find_nested_bytes(item, &format!("{path}[{index}]"))),
        PluginValue::Object(fields) => {
            let mut ordered: Vec<_> = fields.iter().collect();
            ordered.sort_by_key(|(key, _)| array_index(key).map_or((1, 0), |index| (0, index)));
            ordered
                .into_iter()
                .find_map(|(key, item)| find_nested_bytes(item, &format!("{path}.{key}")))
        }
        _ => None,
    }
}

// Demultiplexer.

#[derive(Debug, Clone, PartialEq)]
pub enum BinaryFrame<'a> {
    Diff(DiffFrame),
    HostRoute(HostRouteFrame<'a>),
    Terminal(TerminalStreamFrame<'a>),
    FileTransfer(FileTransferFrame<'a>),
    Plugin(PluginFrame<'a>),
}

/// Only a malformed diff frame is an error; other bad frames are `Ok(None)`.
pub fn decode_binary_frame(bytes: &[u8]) -> Result<Option<BinaryFrame<'_>>, InvalidDiffFrame> {
    let Some(opcode) = bytes.first().copied() else {
        return Ok(None);
    };
    if DIFF_OPCODES.contains(&opcode) {
        return decode_diff_frame(bytes).map(|frame| Some(BinaryFrame::Diff(frame)));
    }
    Ok(match opcode {
        HOST_ROUTE_OPCODE => decode_host_route_frame(bytes).map(BinaryFrame::HostRoute),
        0x01..=0x08 => decode_terminal_stream_frame(bytes).map(BinaryFrame::Terminal),
        FILE_BEGIN..=FILE_END => decode_file_transfer_frame(bytes).map(BinaryFrame::FileTransfer),
        PLUGIN_EVENT..=PLUGIN_INPUT => decode_plugin_frame(bytes).map(BinaryFrame::Plugin),
        _ => None,
    })
}
