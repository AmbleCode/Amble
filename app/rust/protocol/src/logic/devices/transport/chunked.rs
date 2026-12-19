//! `chunked-transport.ts`: connection-scoped ordered framing.
//!
//! JavaScript promises become [`Promise`] cells. Whatever TypeScript does after an `await`
//! happens in [`ChunkedTransport::pump`], which the owner calls once a write has drained.

use std::cell::RefCell;
use std::collections::VecDeque;
use std::rc::Rc;

use super::{decode_text_fatal, MAX_WEBSOCKET_MESSAGE_BYTES};

const OPCODE: u8 = 0x31;
const HEADER: usize = 4;

#[derive(Debug, Clone, PartialEq, Eq)]
pub enum Frame {
    Text(String),
    Binary(Vec<u8>),
}

impl Frame {
    /// UTF-8 bytes on the wire.
    pub fn byte_length(&self) -> usize {
        match self {
            Self::Text(text) => text.len(),
            Self::Binary(bytes) => bytes.len(),
        }
    }
}

/// A settle-once result shared between the writer and whoever waits for it.
#[derive(Debug, Clone, Default)]
pub struct Promise(Rc<RefCell<Option<Result<(), String>>>>);

impl Promise {
    pub fn new() -> Self {
        Self::default()
    }

    pub fn resolve(&self) {
        self.settle(Ok(()));
    }

    pub fn reject(&self, error: impl Into<String>) {
        self.settle(Err(error.into()));
    }

    /// `None` while pending.
    pub fn state(&self) -> Option<Result<(), String>> {
        self.0.borrow().clone()
    }

    fn settle(&self, result: Result<(), String>) {
        self.0.borrow_mut().get_or_insert(result);
    }

    fn same(&self, other: &Self) -> bool {
        Rc::ptr_eq(&self.0, &other.0)
    }
}

/// `Ok(None)` is a write that finished at once, `Ok(Some)` one that drains later, and `Err`
/// a synchronous throw.
pub type Writer = Box<dyn FnMut(Frame, bool) -> Result<Option<Promise>, String>>;

/// Told why the transport failed.
pub type FailureListener = Box<dyn FnMut(&str)>;

pub struct Io {
    pub frame_bytes: usize,
    pub supports_drain: bool,
    /// Writes are admitted synchronously in order; promises track only their drain.
    pub supports_concurrent_writes: bool,
    pub send: Writer,
    pub deliver: Box<dyn FnMut(Frame) -> Result<(), String>>,
    pub on_activity: Option<Box<dyn FnMut()>>,
    pub on_failure: Option<FailureListener>,
}

impl Io {
    pub fn new(
        frame_bytes: usize,
        send: impl FnMut(Frame, bool) -> Result<Option<Promise>, String> + 'static,
        deliver: impl FnMut(Frame) -> Result<(), String> + 'static,
    ) -> Self {
        Self {
            frame_bytes,
            supports_drain: true,
            supports_concurrent_writes: false,
            send: Box::new(send),
            deliver: Box::new(deliver),
            on_activity: None,
            on_failure: None,
        }
    }
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub enum ReceiveError {
    /// A malformed wire frame; the transport is closed.
    Protocol(String),
    /// The consumer refused the message; framing stays usable.
    Delivery(String),
}

impl std::fmt::Display for ReceiveError {
    fn fmt(&self, formatter: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        match self {
            Self::Protocol(message) | Self::Delivery(message) => formatter.write_str(message),
        }
    }
}

struct Chunks {
    bytes: Vec<u8>,
    text: bool,
    offset: usize,
}

enum Stage {
    Waiting {
        after: Promise,
        frame: Frame,
        wait_for_drain: bool,
        chunk: bool,
    },
    Writing {
        drain: Option<Promise>,
        chunks: Option<Chunks>,
    },
}

struct Write {
    completion: Promise,
    byte_length: usize,
    started: bool,
    stage: Stage,
}

pub struct ChunkedTransport {
    pub enabled: bool,
    io: Io,
    assembly: Option<Vec<u8>>,
    size: usize,
    kind: u8,
    closed: bool,
    pending: Option<Promise>,
    queued_bytes: usize,
    active_bytes: usize,
    writes: VecDeque<Write>,
}

impl ChunkedTransport {
    pub fn new(io: Io) -> Result<Self, &'static str> {
        if io.frame_bytes <= HEADER {
            return Err("Invalid transport frame budget");
        }
        Ok(Self {
            enabled: false,
            io,
            assembly: None,
            size: 0,
            kind: 0,
            closed: false,
            pending: None,
            queued_bytes: 0,
            active_bytes: 0,
            writes: VecDeque::new(),
        })
    }

    /// Bytes waiting behind the active write; physical buffering owns the active frame.
    pub fn queued_byte_length(&self) -> usize {
        self.queued_bytes - self.active_bytes
    }

    pub fn is_writing(&self) -> bool {
        self.pending.is_some()
    }

    /// Bytes held for the message being reassembled.
    pub fn assembly_capacity(&self) -> usize {
        self.assembly.as_ref().map_or(0, Vec::len)
    }

    pub fn send(&mut self, frame: Frame) -> Result<Promise, String> {
        self.send_with(frame, false, None)
    }

    /// `Err` is a synchronous throw; a rejected [`Promise`] is a rejected send.
    pub fn send_with(
        &mut self,
        frame: Frame,
        wait_for_drain: bool,
        byte_length: Option<usize>,
    ) -> Result<Promise, String> {
        let byte_length = byte_length.unwrap_or_else(|| frame.byte_length());
        if byte_length > MAX_WEBSOCKET_MESSAGE_BYTES {
            return Err("Logical message too large".to_owned());
        }
        let chunk = self.enabled && self.io.supports_drain && byte_length > self.io.frame_bytes;
        if self.closed {
            return Err("Transport closed".to_owned());
        }
        let completion = Promise::new();
        if self.queued_bytes + byte_length > MAX_WEBSOCKET_MESSAGE_BYTES {
            let error = "Logical output queue exceeded its byte limit";
            self.fail(error);
            completion.reject(error);
            return Ok(completion);
        }
        self.queued_bytes += byte_length;
        if let Some(after) = self.pending.clone() {
            self.writes.push_back(Write {
                completion: completion.clone(),
                byte_length,
                started: false,
                stage: Stage::Waiting {
                    after,
                    frame,
                    wait_for_drain,
                    chunk,
                },
            });
        } else {
            self.active_bytes += byte_length;
            match self.write(frame, wait_for_drain, chunk) {
                Err(error) => {
                    self.release(byte_length, true);
                    return Err(error);
                }
                Ok(None) => {
                    self.release(byte_length, true);
                    completion.resolve();
                    return Ok(completion);
                }
                Ok(Some(stage)) => self.writes.push_back(Write {
                    completion: completion.clone(),
                    byte_length,
                    started: true,
                    stage,
                }),
            }
        }
        // Chunk sequences are a barrier so their frames never interleave.
        if chunk || !self.io.supports_concurrent_writes {
            self.pending = Some(completion.clone());
        }
        Ok(completion)
    }

    fn release(&mut self, byte_length: usize, started: bool) {
        self.queued_bytes -= byte_length;
        if started {
            self.active_bytes -= byte_length;
        }
    }

    /// Starts a write. `Ok(None)` means it has already finished.
    fn write(
        &mut self,
        frame: Frame,
        wait_for_drain: bool,
        chunk: bool,
    ) -> Result<Option<Stage>, String> {
        if !chunk {
            let drain = (self.io.send)(frame, wait_for_drain)?;
            return Ok(drain.map(|drain| Stage::Writing {
                drain: Some(drain),
                chunks: None,
            }));
        }
        let (bytes, text) = match frame {
            Frame::Text(text) => (text.into_bytes(), true),
            Frame::Binary(bytes) => (bytes, false),
        };
        let mut chunks = Chunks {
            bytes,
            text,
            offset: 0,
        };
        let drain = self.write_chunk(&mut chunks)?;
        Ok(Some(Stage::Writing {
            drain,
            chunks: Some(chunks),
        }))
    }

    fn write_chunk(&mut self, chunks: &mut Chunks) -> Result<Option<Promise>, String> {
        if self.closed {
            return Err("Transport closed".to_owned());
        }
        let offset = chunks.offset;
        let end = chunks
            .bytes
            .len()
            .min(offset + self.io.frame_bytes - HEADER);
        let flags = u8::from(offset == 0) | if end == chunks.bytes.len() { 2 } else { 0 };
        let mut wire = vec![OPCODE, 1, u8::from(!chunks.text), flags];
        wire.extend_from_slice(&chunks.bytes[offset..end]);
        chunks.offset = end;
        (self.io.send)(Frame::Binary(wire), true)
    }

    /// Runs everything that is ready: further chunks, completions, then queued writes.
    pub fn pump(&mut self) {
        let mut index = 0;
        while let Some(mut write) = self.writes.remove(index) {
            match self.advance(&mut write) {
                None => {
                    self.writes.insert(index, write);
                    index += 1;
                }
                Some(result) => {
                    self.release(write.byte_length, write.started);
                    write.completion.settle(result);
                    if self
                        .pending
                        .as_ref()
                        .is_some_and(|tail| tail.same(&write.completion))
                    {
                        self.pending = None;
                    }
                    // Whatever waited on this write may be earlier in the queue.
                    index = 0;
                }
            }
        }
    }

    /// The result of `write` once it is over; `None` while it still waits.
    fn advance(&mut self, write: &mut Write) -> Option<Result<(), String>> {
        if let Stage::Waiting { after, .. } = &write.stage {
            let _ = after.state()?;
            let empty = Stage::Writing {
                drain: None,
                chunks: None,
            };
            let Stage::Waiting {
                frame,
                wait_for_drain,
                chunk,
                ..
            } = std::mem::replace(&mut write.stage, empty)
            else {
                unreachable!("matched above");
            };
            if self.closed {
                return Some(Err("Transport closed".to_owned()));
            }
            write.started = true;
            self.active_bytes += write.byte_length;
            // A synchronous rejection did not admit a frame, so it does not fail the connection.
            match self.write(frame, wait_for_drain, chunk) {
                Err(error) => return Some(Err(error)),
                Ok(None) => return Some(Ok(())),
                Ok(Some(stage)) => write.stage = stage,
            }
        }
        let Stage::Writing { drain, chunks } = &mut write.stage else {
            unreachable!("waiting writes were started above");
        };
        loop {
            if let Some(promise) = drain {
                if let Err(error) = promise.state()? {
                    self.fail(&error);
                    return Some(Err(error));
                }
            }
            let Some(chunks) = chunks
                .as_mut()
                .filter(|chunks| chunks.offset < chunks.bytes.len())
            else {
                return Some(Ok(()));
            };
            match self.write_chunk(chunks) {
                Ok(next) => *drain = next,
                Err(error) => {
                    self.fail(&error);
                    return Some(Err(error));
                }
            }
        }
    }

    pub fn receive(&mut self, frame: Frame) -> Result<(), ReceiveError> {
        if self.closed {
            return Ok(());
        }
        let message = match self.assemble(frame) {
            Ok(message) => message,
            Err(error) => {
                self.close();
                return Err(ReceiveError::Protocol(error.to_owned()));
            }
        };
        if let Some(on_activity) = &mut self.io.on_activity {
            on_activity();
        }
        match message {
            Some(message) => (self.io.deliver)(message).map_err(ReceiveError::Delivery),
            None => Ok(()),
        }
    }

    fn assemble(&mut self, frame: Frame) -> Result<Option<Frame>, &'static str> {
        let bytes = match frame {
            Frame::Binary(bytes) if bytes.first() == Some(&OPCODE) => bytes,
            other => {
                return if self.assembly.is_some() {
                    Err("Interrupted chunked message")
                } else {
                    Ok(Some(other))
                };
            }
        };
        if !self.enabled
            || bytes.len() <= HEADER
            || bytes[1] != 1
            || bytes[2] > 1
            || bytes[3] & !3 != 0
        {
            return Err("Invalid chunk header");
        }
        let start = bytes[3] & 1 != 0;
        let end = bytes[3] & 2 != 0;
        if start == self.assembly.is_some() {
            return Err("Invalid chunk sequence");
        }
        if start {
            self.assembly = Some(Vec::new());
            self.kind = bytes[2];
            self.size = 0;
        }
        if bytes[2] != self.kind {
            return Err("Chunk kind changed");
        }
        let payload = &bytes[HEADER..];
        self.size += payload.len();
        if self.size > MAX_WEBSOCKET_MESSAGE_BYTES {
            return Err("Logical message too large");
        }
        let assembly = self.assembly.as_mut().expect("a sequence is open");
        if assembly.len() < self.size {
            let capacity =
                MAX_WEBSOCKET_MESSAGE_BYTES.min(self.size.max(assembly.len() * 2).max(16384));
            let mut grown = vec![0; capacity];
            let kept = self.size - payload.len();
            grown[..kept].copy_from_slice(&assembly[..kept]);
            *assembly = grown;
        }
        assembly[self.size - payload.len()..self.size].copy_from_slice(payload);
        if !end {
            return Ok(None);
        }
        let mut data = self.assembly.take().expect("a sequence is open");
        data.truncate(self.size);
        self.size = 0;
        if self.kind == 0 {
            decode_text_fatal(&data)
                .map(|text| Some(Frame::Text(text)))
                .ok_or("The encoded data was not valid for encoding utf-8")
        } else {
            data.shrink_to_fit();
            Ok(Some(Frame::Binary(data)))
        }
    }

    fn fail(&mut self, error: &str) {
        if self.closed {
            return;
        }
        self.close();
        if let Some(on_failure) = &mut self.io.on_failure {
            on_failure(error);
        }
    }

    pub fn close(&mut self) {
        self.closed = true;
        self.enabled = false;
        self.assembly = None;
        self.size = 0;
    }
}
