//! Noise spec §5.1 CipherState for ChaChaPoly. The nonce is 4 zero bytes then
//! the 64-bit little-endian counter.

use std::fmt;

use chacha20poly1305::aead::{Aead, Payload};
use chacha20poly1305::{ChaCha20Poly1305, KeyInit, Nonce};
use zeroize::Zeroizing;

/// Length of the Poly1305 authentication tag.
pub const NOISE_TAG_BYTES: usize = 16;
/// Largest Noise message.
pub const NOISE_MAX_MESSAGE_BYTES: usize = 65535;
const MAX_NONCE: u64 = u64::MAX;

/// A handshake, cipher or record-framing violation. The message identifies the
/// kind and matches the TypeScript implementation's text.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct NoiseProtocolError {
    message: &'static str,
}

impl NoiseProtocolError {
    pub const fn new(message: &'static str) -> Self {
        Self { message }
    }

    pub const fn message(&self) -> &'static str {
        self.message
    }
}

impl fmt::Display for NoiseProtocolError {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        f.write_str(self.message)
    }
}

impl std::error::Error for NoiseProtocolError {}

#[derive(Default)]
enum Key {
    /// No key yet: data passes through unchanged, as the Noise spec requires.
    #[default]
    Empty,
    Set(Zeroizing<[u8; 32]>),
    /// Cleared: every further use fails.
    Cleared,
}

/// A key and its nonce counter. Deliberately not `Clone`, so two copies can
/// never reuse a nonce.
#[derive(Default)]
pub struct CipherState {
    k: Key,
    n: u64,
}

impl fmt::Debug for CipherState {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        f.debug_struct("CipherState")
            .field("has_key", &self.has_key())
            .field("nonce", &self.n)
            .finish()
    }
}

impl CipherState {
    pub fn new() -> Self {
        Self::default()
    }

    /// Sets or removes the key and resets the counter to zero.
    pub fn initialize_key(&mut self, key: Option<[u8; 32]>) {
        self.initialize_key_with_nonce(key, 0);
    }

    /// Sets or removes the key and starts the counter at `nonce`.
    pub fn initialize_key_with_nonce(&mut self, key: Option<[u8; 32]>, nonce: u64) {
        self.k = match key {
            Some(key) => Key::Set(Zeroizing::new(key)),
            None => Key::Empty,
        };
        self.n = nonce;
    }

    pub fn has_key(&self) -> bool {
        matches!(self.k, Key::Set(_))
    }

    /// The next nonce to be used.
    pub fn nonce(&self) -> u64 {
        self.n
    }

    pub fn encrypt_with_ad(
        &mut self,
        ad: &[u8],
        plaintext: &[u8],
    ) -> Result<Vec<u8>, NoiseProtocolError> {
        let key = match &self.k {
            Key::Empty => return Ok(plaintext.to_vec()),
            Key::Set(key) if self.n != MAX_NONCE => key,
            _ => return Err(NoiseProtocolError::new("nonce exhausted")),
        };
        let nonce = encode_nonce(self.n);
        self.n += 1;
        let payload = Payload {
            msg: plaintext,
            aad: ad,
        };
        ChaCha20Poly1305::new((&**key).into())
            .encrypt(&nonce, payload)
            .map_err(|_| NoiseProtocolError::new("encryption failed"))
    }

    /// Only a successful authentication advances the counter.
    pub fn decrypt_with_ad(
        &mut self,
        ad: &[u8],
        ciphertext: &[u8],
    ) -> Result<Vec<u8>, NoiseProtocolError> {
        let key = match &self.k {
            Key::Empty => return Ok(ciphertext.to_vec()),
            Key::Set(key) if self.n != MAX_NONCE => key,
            _ => return Err(NoiseProtocolError::new("nonce exhausted")),
        };
        let payload = Payload {
            msg: ciphertext,
            aad: ad,
        };
        let plaintext = ChaCha20Poly1305::new((&**key).into())
            .decrypt(&encode_nonce(self.n), payload)
            .map_err(|_| NoiseProtocolError::new("authentication failed"))?;
        self.n += 1;
        Ok(plaintext)
    }

    /// Wipes the key. The state cannot be used again until re-keyed.
    pub fn clear(&mut self) {
        self.k = Key::Cleared;
        self.n = MAX_NONCE;
    }
}

fn encode_nonce(n: u64) -> Nonce {
    let mut nonce = [0u8; 12];
    nonce[4..].copy_from_slice(&n.to_le_bytes());
    nonce.into()
}
