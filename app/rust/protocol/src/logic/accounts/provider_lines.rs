//! `provider-line-reader.ts`: byte-bounded newline-delimited JSON from a provider process.
//!
//! The web streams of the TypeScript version are a blocking iterator over [`Read`] here.

use std::collections::VecDeque;
use std::io::Read;
use std::sync::LazyLock;

use fancy_regex::Regex;
use serde_json::{json, Value};

use super::js_trim;

/// Provider-process stdout only; these are not wire limits between the app and daemon.
pub const JSONL_PROVIDER_LINE_BYTES: usize = 64 * 1024 * 1024;
/// Enough of an oversized line to read its JSON-RPC id before discarding the rest.
const OVERSIZED_LINE_HEAD_BYTES: usize = 256;

static OVERSIZED_JSON_RPC_RESPONSE_HEAD: LazyLock<Regex> = LazyLock::new(|| {
    Regex::new(r#"^\s*\{\s*(?:"jsonrpc"\s*:\s*"2\.0"\s*,\s*)?"id"\s*:\s*(-?[0-9]+|"(?:[^"\\]|\\.)*")\s*,\s*(?:"jsonrpc"\s*:\s*"2\.0"\s*,\s*)?"(?:result|error)"\s*:"#)
        .expect("pattern")
});

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct ProviderStreamLimitError {
    pub limit_bytes: usize,
    /// The first bytes of the oversized line; the rest is discarded unread.
    pub line_head: String,
}

impl ProviderStreamLimitError {
    pub const CODE: &'static str = "PROVIDER_STREAM_LINE_TOO_LARGE";
}

impl std::fmt::Display for ProviderStreamLimitError {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        write!(
            f,
            "Provider stdout line exceeds {} bytes. Start a new thread or reduce the provider response size.",
            self.limit_bytes
        )
    }
}

impl std::error::Error for ProviderStreamLimitError {}

#[derive(Debug, Clone, PartialEq, Eq)]
pub enum ProviderLine {
    Line(String),
    TooLarge(ProviderStreamLimitError),
}

/// Admits raw UTF-8 bytes before retaining, decoding or joining a complete line.
pub struct ProviderLineReader {
    limit_bytes: usize,
    buffer: Vec<u8>,
    skipping: bool,
    stopped: bool,
}

impl ProviderLineReader {
    pub fn new(limit_bytes: usize) -> Self {
        Self {
            limit_bytes,
            buffer: Vec::new(),
            skipping: false,
            stopped: false,
        }
    }

    /// The lines this chunk completes, and any line it shows to be too large.
    pub fn write(&mut self, chunk: &[u8]) -> Vec<ProviderLine> {
        let mut out = Vec::new();
        let mut rest = chunk;
        while !rest.is_empty() && !self.stopped {
            let newline = rest.iter().position(|&b| b == b'\n');
            let line = &rest[..newline.unwrap_or(rest.len())];
            if self.skipping {
                let Some(at) = newline else { break };
                self.skipping = false;
                rest = &rest[at + 1..];
                continue;
            }
            if line.len() > self.limit_bytes - self.buffer.len() {
                let mut head = std::mem::take(&mut self.buffer);
                head.truncate(OVERSIZED_LINE_HEAD_BYTES);
                let room = OVERSIZED_LINE_HEAD_BYTES - head.len();
                head.extend_from_slice(&line[..line.len().min(room)]);
                self.skipping = true;
                out.push(ProviderLine::TooLarge(ProviderStreamLimitError {
                    limit_bytes: self.limit_bytes,
                    line_head: String::from_utf8_lossy(&head).into_owned(),
                }));
                continue;
            }
            self.buffer.extend_from_slice(line);
            let Some(at) = newline else { break };
            out.push(self.take_line());
            rest = &rest[at + 1..];
        }
        out
    }

    /// The trailing line without a newline, if any.
    pub fn flush(&mut self) -> Option<ProviderLine> {
        if self.stopped {
            return None;
        }
        if self.skipping || self.buffer.is_empty() {
            self.buffer.clear();
            self.skipping = false;
            return None;
        }
        Some(self.take_line())
    }

    pub fn close(&mut self) {
        self.stopped = true;
        self.buffer = Vec::new();
    }

    fn take_line(&mut self) -> ProviderLine {
        let mut line = String::from_utf8_lossy(&self.buffer).into_owned();
        self.buffer.clear();
        if line.ends_with('\r') {
            line.pop();
        }
        ProviderLine::Line(line)
    }
}

/// The JSON-RPC request id when an oversized line starts with a response envelope, so only that
/// request fails instead of the whole session.
pub fn parse_oversized_json_rpc_response_id(line_head: &str) -> Option<Value> {
    let found = OVERSIZED_JSON_RPC_RESPONSE_HEAD
        .captures(line_head)
        .ok()??;
    serde_json::from_str::<Value>(found.get(1)?.as_str())
        .ok()
        .filter(|id| id.is_number() || id.is_string())
}

#[derive(Debug)]
pub enum NdJsonError {
    Limit(ProviderStreamLimitError),
    Read(std::io::Error),
}

/// Parsed messages from a provider's output. An oversized response line becomes a JSON-RPC
/// error response and reading continues; any other oversized line ends the stream.
pub struct BoundedNdJsonReader<R> {
    input: R,
    lines: ProviderLineReader,
    queued: VecDeque<ProviderLine>,
    close_on_stream_limit: bool,
    ended: bool,
}

impl<R: Read> BoundedNdJsonReader<R> {
    pub fn new(input: R) -> Self {
        Self::with_limit(input, JSONL_PROVIDER_LINE_BYTES)
    }

    pub fn with_limit(input: R, limit_bytes: usize) -> Self {
        Self {
            input,
            lines: ProviderLineReader::new(limit_bytes),
            queued: VecDeque::new(),
            close_on_stream_limit: false,
            ended: false,
        }
    }

    /// End cleanly instead of with an error on a stream limit or a failed read.
    pub fn close_on_stream_limit(mut self) -> Self {
        self.close_on_stream_limit = true;
        self
    }

    fn fail(&mut self, error: NdJsonError) -> Option<Result<Value, NdJsonError>> {
        self.ended = true;
        self.lines.close();
        self.queued.clear();
        (!self.close_on_stream_limit).then_some(Err(error))
    }
}

impl<R: Read> Iterator for BoundedNdJsonReader<R> {
    type Item = Result<Value, NdJsonError>;

    fn next(&mut self) -> Option<Self::Item> {
        let mut chunk = [0; 8192];
        loop {
            while let Some(line) = self.queued.pop_front() {
                match line {
                    // A blank or unparsable line yields nothing.
                    ProviderLine::Line(line) => {
                        if let Ok(message) = serde_json::from_str(js_trim(&line)) {
                            return Some(Ok(message));
                        }
                    }
                    ProviderLine::TooLarge(error) => {
                        let Some(id) = parse_oversized_json_rpc_response_id(&error.line_head)
                        else {
                            return self.fail(NdJsonError::Limit(error));
                        };
                        return Some(Ok(json!({
                            "jsonrpc": "2.0",
                            "id": id,
                            "error": { "code": -32603, "message": error.to_string() },
                        })));
                    }
                }
            }
            if self.ended {
                return None;
            }
            match self.input.read(&mut chunk) {
                Ok(0) => {
                    self.ended = true;
                    self.queued.extend(self.lines.flush());
                }
                Ok(read) => self.queued.extend(self.lines.write(&chunk[..read])),
                Err(error) if error.kind() == std::io::ErrorKind::Interrupted => {}
                Err(error) => return self.fail(NdJsonError::Read(error)),
            }
        }
    }
}
