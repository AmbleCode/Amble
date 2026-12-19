//! Authenticated application-frame framing over Noise transport messages.
//!
//! One application frame becomes one wire record. Every Noise transport message
//! (chunk) carries, inside its authenticated plaintext, the frame kind, FIRST
//! and FINAL flags, and the total frame length, so a relay cannot merge two
//! records, split one across WebSocket messages, truncate a final chunk, or
//! re-chunk a frame without an authentication failure or a framing violation.
//! Transport AD is always empty, as in Noise §5.
//!
//! ```text
//! chunk plaintext = kind(1) || flags(1) || totalLength(u32 BE) || data
//! wire record     = for each chunk: ciphertextLength(u16 BE) || ciphertext
//! ```

use crate::noise::{CipherState, NoiseProtocolError, NOISE_MAX_MESSAGE_BYTES, NOISE_TAG_BYTES};

const KIND_TEXT: u8 = 0x00;
const KIND_BINARY: u8 = 0x01;
const FLAG_FIRST: u8 = 0x01;
const FLAG_FINAL: u8 = 0x02;
const HEADER_BYTES: usize = 6;
const LENGTH_PREFIX_BYTES: usize = 2;

/// Largest data payload a single chunk carries.
pub const MAX_CHUNK_DATA_BYTES: usize = NOISE_MAX_MESSAGE_BYTES - NOISE_TAG_BYTES - HEADER_BYTES;
/// Largest application frame a record may carry; bounds allocation before decryption.
pub const MAX_FRAME_BYTES: u64 = 0xffff_ffff;
const CHUNK_OVERHEAD_BYTES: usize = LENGTH_PREFIX_BYTES + HEADER_BYTES + NOISE_TAG_BYTES;

/// Frame type carried by a record. The receiver validates UTF-8 for text.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum FrameKind {
    Text,
    Binary,
}

/// One decoded application frame.
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct DecodedFrame {
    pub kind: FrameKind,
    pub data: Vec<u8>,
}

/// Number of chunks a frame of `frame_bytes` is split into.
pub fn chunk_count(frame_bytes: u64) -> u64 {
    frame_bytes.div_ceil(MAX_CHUNK_DATA_BYTES as u64).max(1)
}

/// Wire bytes a frame of `frame_bytes` occupies once protected.
pub fn protected_record_byte_length(frame_bytes: u64) -> u64 {
    let overhead = chunk_count(frame_bytes).saturating_mul(CHUNK_OVERHEAD_BYTES as u64);
    frame_bytes.saturating_add(overhead)
}

/// Encrypts one application frame into one wire record.
///
/// Nonces already consumed stay consumed on error; the caller must close the channel.
pub fn encode_protected_record(
    kind: FrameKind,
    frame: &[u8],
    sender: &mut CipherState,
) -> Result<Vec<u8>, NoiseProtocolError> {
    let too_large = NoiseProtocolError::new("frame too large");
    let total = u32::try_from(frame.len()).map_err(|_| too_large)?;
    let record_length = protected_record_byte_length(u64::from(total));
    let record_length = usize::try_from(record_length).map_err(|_| too_large)?;
    let chunks = chunk_count(u64::from(total)) as usize;
    let mut out = vec![0u8; record_length];
    let mut offset = 0;
    for index in 0..chunks {
        let start = index * MAX_CHUNK_DATA_BYTES;
        let data = &frame[start..frame.len().min(start + MAX_CHUNK_DATA_BYTES)];
        let mut flags = 0;
        if index == 0 {
            flags |= FLAG_FIRST;
        }
        if index == chunks - 1 {
            flags |= FLAG_FINAL;
        }
        let mut plaintext = Vec::with_capacity(HEADER_BYTES + data.len());
        plaintext.push(match kind {
            FrameKind::Text => KIND_TEXT,
            FrameKind::Binary => KIND_BINARY,
        });
        plaintext.push(flags);
        plaintext.extend_from_slice(&total.to_be_bytes());
        plaintext.extend_from_slice(data);
        let ciphertext = sender.encrypt_with_ad(&[], &plaintext)?;
        // At most NOISE_MAX_MESSAGE_BYTES, so it fits the 16-bit prefix.
        let prefix = (ciphertext.len() as u16).to_be_bytes();
        let body = offset + LENGTH_PREFIX_BYTES;
        out[offset..body].copy_from_slice(&prefix);
        offset = body + ciphertext.len();
        out[body..offset].copy_from_slice(&ciphertext);
    }
    Ok(out)
}

/// Decodes one wire record. Chunks are authenticated in order and the receive
/// counter advances per authenticated chunk; any framing violation returns an
/// error and nothing partial. The caller must close the channel on error.
pub fn decode_protected_record(
    record: &[u8],
    receiver: &mut CipherState,
) -> Result<DecodedFrame, NoiseProtocolError> {
    let mut rest = record;
    let mut assembly: Option<RecordAssembly> = None;
    while !rest.is_empty() {
        if assembly
            .as_ref()
            .is_some_and(|a| a.index >= a.expected_chunks)
        {
            return Err(NoiseProtocolError::new("unexpected chunk after final"));
        }
        let (chunk, next) = read_chunk(rest, receiver)?;
        rest = next;
        match assembly.as_mut() {
            None => assembly = Some(RecordAssembly::start(&chunk, record.len())?),
            Some(assembly) => assembly.continue_with(&chunk)?,
        }
    }
    let Some(assembly) = assembly else {
        return Err(NoiseProtocolError::new("empty record"));
    };
    if assembly.index != assembly.expected_chunks || assembly.frame.len() != assembly.total_length {
        return Err(NoiseProtocolError::new("record incomplete"));
    }
    Ok(DecodedFrame {
        kind: assembly.kind,
        data: assembly.frame,
    })
}

struct Chunk {
    kind: FrameKind,
    is_first: bool,
    is_final: bool,
    total_length: u32,
    /// Header followed by data.
    plaintext: Vec<u8>,
}

impl Chunk {
    fn data(&self) -> &[u8] {
        &self.plaintext[HEADER_BYTES..]
    }
}

struct RecordAssembly {
    kind: FrameKind,
    total_length: usize,
    expected_chunks: u64,
    frame: Vec<u8>,
    index: u64,
}

impl RecordAssembly {
    fn start(chunk: &Chunk, record_length: usize) -> Result<Self, NoiseProtocolError> {
        if !chunk.is_first {
            return Err(NoiseProtocolError::new("record does not start with FIRST"));
        }
        // The claimed frame length fixes the record's exact wire length. Check it
        // before allocating so a tiny authenticated header cannot demand gigabytes.
        let claimed = u64::from(chunk.total_length);
        if protected_record_byte_length(claimed) != record_length as u64 {
            return Err(NoiseProtocolError::new("record length mismatch"));
        }
        // Smaller than the record length, so it fits in usize.
        let total_length = chunk.total_length as usize;
        let mut assembly = Self {
            kind: chunk.kind,
            total_length,
            expected_chunks: chunk_count(claimed),
            frame: Vec::with_capacity(total_length),
            index: 0,
        };
        assembly.append(chunk)?;
        Ok(assembly)
    }

    fn continue_with(&mut self, chunk: &Chunk) -> Result<(), NoiseProtocolError> {
        if chunk.is_first {
            return Err(NoiseProtocolError::new("FIRST repeated inside record"));
        }
        if chunk.kind != self.kind {
            return Err(NoiseProtocolError::new("frame kind changed inside record"));
        }
        if chunk.total_length as usize != self.total_length {
            let message = "frame length changed inside record";
            return Err(NoiseProtocolError::new(message));
        }
        self.append(chunk)
    }

    fn append(&mut self, chunk: &Chunk) -> Result<(), NoiseProtocolError> {
        let is_last_expected = self.index == self.expected_chunks - 1;
        if chunk.is_final != is_last_expected {
            return Err(NoiseProtocolError::new("FINAL flag mismatch"));
        }
        let expected_data = if is_last_expected {
            self.total_length - self.index as usize * MAX_CHUNK_DATA_BYTES
        } else {
            MAX_CHUNK_DATA_BYTES
        };
        if chunk.data().len() != expected_data {
            return Err(NoiseProtocolError::new("chunk size mismatch"));
        }
        self.frame.extend_from_slice(chunk.data());
        self.index += 1;
        Ok(())
    }
}

fn read_chunk<'a>(
    record: &'a [u8],
    receiver: &mut CipherState,
) -> Result<(Chunk, &'a [u8]), NoiseProtocolError> {
    let truncated = NoiseProtocolError::new("record truncated");
    let (prefix, body) = record
        .split_first_chunk::<LENGTH_PREFIX_BYTES>()
        .ok_or(truncated)?;
    let ciphertext_length = usize::from(u16::from_be_bytes(*prefix));
    if !(NOISE_TAG_BYTES + HEADER_BYTES..=NOISE_MAX_MESSAGE_BYTES).contains(&ciphertext_length) {
        return Err(NoiseProtocolError::new("invalid chunk length"));
    }
    let (ciphertext, rest) = body.split_at_checked(ciphertext_length).ok_or(truncated)?;
    let plaintext = receiver.decrypt_with_ad(&[], ciphertext)?;
    // At least HEADER_BYTES long: the ciphertext is at least tag + header.
    let flags = plaintext[1];
    if flags & !(FLAG_FIRST | FLAG_FINAL) != 0 {
        return Err(NoiseProtocolError::new("reserved flag set"));
    }
    let kind = match plaintext[0] {
        KIND_TEXT => FrameKind::Text,
        KIND_BINARY => FrameKind::Binary,
        _ => return Err(NoiseProtocolError::new("invalid frame kind")),
    };
    let total_length = u32::from_be_bytes([plaintext[2], plaintext[3], plaintext[4], plaintext[5]]);
    let chunk = Chunk {
        kind,
        is_first: flags & FLAG_FIRST != 0,
        is_final: flags & FLAG_FINAL != 0,
        total_length,
        plaintext,
    };
    Ok((chunk, rest))
}
