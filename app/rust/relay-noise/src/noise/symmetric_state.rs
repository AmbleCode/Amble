//! Noise spec §5.2 SymmetricState for SHA256 (HASHLEN 32).

use hmac::{Hmac, KeyInit, Mac};
use sha2::{Digest, Sha256};
use zeroize::{Zeroize, Zeroizing};

use super::cipher_state::{CipherState, NoiseProtocolError};

const HASHLEN: usize = 32;

pub(super) struct SymmetricState {
    cipher: CipherState,
    ck: Zeroizing<[u8; HASHLEN]>,
    h: [u8; HASHLEN],
}

impl SymmetricState {
    pub(super) fn new(protocol_name: &str) -> Self {
        let name = protocol_name.as_bytes();
        let mut h = [0u8; HASHLEN];
        if name.len() <= HASHLEN {
            h[..name.len()].copy_from_slice(name);
        } else {
            h = Sha256::digest(name).into();
        }
        Self {
            cipher: CipherState::new(),
            ck: Zeroizing::new(h),
            h,
        }
    }

    pub(super) fn mix_key(&mut self, input_key_material: &[u8]) {
        let (ck, temp_k) = hkdf2(&self.ck, input_key_material);
        self.ck = ck;
        self.cipher.initialize_key(Some(*temp_k));
    }

    pub(super) fn mix_hash(&mut self, data: &[u8]) {
        self.h = Sha256::new()
            .chain_update(self.h)
            .chain_update(data)
            .finalize()
            .into();
    }

    pub(super) fn handshake_hash(&self) -> [u8; HASHLEN] {
        self.h
    }

    pub(super) fn encrypt_and_hash(
        &mut self,
        plaintext: &[u8],
    ) -> Result<Vec<u8>, NoiseProtocolError> {
        let ciphertext = self.cipher.encrypt_with_ad(&self.h, plaintext)?;
        self.mix_hash(&ciphertext);
        Ok(ciphertext)
    }

    pub(super) fn decrypt_and_hash(
        &mut self,
        ciphertext: &[u8],
    ) -> Result<Vec<u8>, NoiseProtocolError> {
        let plaintext = self.cipher.decrypt_with_ad(&self.h, ciphertext)?;
        self.mix_hash(ciphertext);
        Ok(plaintext)
    }

    pub(super) fn split(&mut self) -> (CipherState, CipherState) {
        let (k1, k2) = hkdf2(&self.ck, &[]);
        let mut c1 = CipherState::new();
        let mut c2 = CipherState::new();
        c1.initialize_key(Some(*k1));
        c2.initialize_key(Some(*k2));
        self.ck.zeroize();
        self.cipher.clear();
        (c1, c2)
    }
}

type Output = Zeroizing<[u8; HASHLEN]>;

/// Noise spec §4.3 HKDF with two outputs: HMAC chain with 0x01 and 0x02 info bytes.
fn hkdf2(chaining_key: &[u8; HASHLEN], input_key_material: &[u8]) -> (Output, Output) {
    let temp_key = hmac(chaining_key, &[input_key_material]);
    let output1 = hmac(&temp_key, &[&[0x01]]);
    let output2 = hmac(&temp_key, &[output1.as_ref(), &[0x02]]);
    (output1, output2)
}

fn hmac(key: &[u8; HASHLEN], parts: &[&[u8]]) -> Output {
    let mut mac = Hmac::<Sha256>::new_from_slice(key).expect("HMAC accepts any key length");
    for part in parts {
        mac.update(part);
    }
    Zeroizing::new(mac.finalize().into_bytes().into())
}
