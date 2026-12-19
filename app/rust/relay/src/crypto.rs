//! E2EE primitives compatible with NaCl `box` (as implemented by tweetnacl).
//!
//! - Key exchange: X25519, then HSalsa20 (`box.before`)
//! - Encryption: XSalsa20-Poly1305 (`box.after` / `box.open.after`)
//!
//! Bundle format: `[nonce (24 bytes)] [tag (16 bytes)] [ciphertext]`.

use crate::base64::{bytes_to_base64, to_byte_array};
use crate::error::Error;
use ::base64::engine::general_purpose::STANDARD;
use ::base64::Engine;
use crypto_secretbox::aead::{Aead, KeyInit};
use crypto_secretbox::{Nonce, XSalsa20Poly1305};
use salsa20::cipher::consts::U10;
use std::fmt;
use x25519_dalek::{x25519, X25519_BASEPOINT_BYTES};

pub const KEY_LENGTH: usize = 32;
pub const NONCE_LENGTH: usize = 24;

#[derive(Clone, PartialEq, Eq)]
pub struct KeyPair {
    pub public_key: [u8; KEY_LENGTH],
    pub secret_key: [u8; KEY_LENGTH],
}

impl KeyPair {
    pub fn from_secret_key(secret_key: [u8; KEY_LENGTH]) -> Self {
        Self {
            public_key: x25519(secret_key, X25519_BASEPOINT_BYTES),
            secret_key,
        }
    }
}

impl fmt::Debug for KeyPair {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        f.debug_struct("KeyPair").finish_non_exhaustive()
    }
}

/// The precomputed `box.before` key.
#[derive(Clone, PartialEq, Eq)]
pub struct SharedKey([u8; KEY_LENGTH]);

impl SharedKey {
    pub fn from_bytes(bytes: [u8; KEY_LENGTH]) -> Self {
        Self(bytes)
    }

    pub fn as_bytes(&self) -> &[u8; KEY_LENGTH] {
        &self.0
    }
}

impl fmt::Debug for SharedKey {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        f.write_str("SharedKey(..)")
    }
}

pub fn random_session_bytes() -> [u8; KEY_LENGTH] {
    let mut bytes = [0; KEY_LENGTH];
    crate::random::fill(&mut bytes);
    bytes
}

pub fn generate_key_pair() -> KeyPair {
    KeyPair::from_secret_key(random_session_bytes())
}

fn key_bytes(bytes: &[u8], what: &str) -> Result<[u8; KEY_LENGTH], Error> {
    bytes
        .try_into()
        .map_err(|_| Error::new(format!("Invalid {what} length (expected {KEY_LENGTH})")))
}

pub fn export_public_key(public_key: &[u8]) -> Result<String, Error> {
    Ok(bytes_to_base64(&key_bytes(public_key, "public key")?))
}

/// Accepts canonical padded standard base64 only.
pub fn import_public_key(base64: &str) -> Result<[u8; KEY_LENGTH], Error> {
    let bytes = STANDARD
        .decode(base64)
        .map_err(|_| Error::new("Invalid public key encoding"))?;
    key_bytes(&bytes, "public key")
}

pub fn export_secret_key(secret_key: &[u8]) -> Result<String, Error> {
    Ok(bytes_to_base64(&key_bytes(secret_key, "secret key")?))
}

pub fn import_secret_key(base64: &str) -> Result<[u8; KEY_LENGTH], Error> {
    let units: Vec<u16> = base64.encode_utf16().collect();
    key_bytes(&to_byte_array(&units)?, "secret key")
}

pub fn derive_shared_key(
    our_secret_key: &[u8],
    peer_public_key: &[u8],
) -> Result<SharedKey, Error> {
    let secret = key_bytes(our_secret_key, "secret key")?;
    let peer = key_bytes(peer_public_key, "peer public key")?;
    let raw = x25519(secret, peer);
    // Low-order peer keys produce an all-zero result.
    if raw.iter().fold(0, |acc, byte| acc | byte) == 0 {
        return Err(Error::new("Invalid peer public key"));
    }
    let key = salsa20::hsalsa::<U10>(&raw.into(), &Default::default());
    Ok(SharedKey(key.into()))
}

/// Encrypts under a fresh random nonce and returns `[nonce][ciphertext]`.
pub fn encrypt(shared_key: &SharedKey, data: &[u8]) -> Vec<u8> {
    let mut nonce = [0; NONCE_LENGTH];
    crate::random::fill(&mut nonce);
    let ciphertext = XSalsa20Poly1305::new(&shared_key.0.into())
        .encrypt(Nonce::from_slice(&nonce), data)
        .expect("XSalsa20-Poly1305 encryption of an in-memory buffer");
    [&nonce[..], &ciphertext].concat()
}

pub fn decrypt(shared_key: &SharedKey, data: &[u8]) -> Result<Vec<u8>, Error> {
    if data.len() < NONCE_LENGTH {
        return Err(Error::new("Ciphertext bundle too short"));
    }
    let (nonce, ciphertext) = data.split_at(NONCE_LENGTH);
    XSalsa20Poly1305::new(&shared_key.0.into())
        .decrypt(Nonce::from_slice(nonce), ciphertext)
        .map_err(|_| Error::new("Decryption failed"))
}
