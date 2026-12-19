//! Amble relay endpoint security: the Noise NK handshake and protected records.
//!
//! Wire-compatible Rust port of `noise/` and `protected-records.ts` from
//! `app/packages/relay/src`.

pub mod noise;
pub mod protected_records;

pub use noise::{
    create_noise_initiator, create_noise_responder, generate_noise_key_pair, CipherState,
    NoiseHandshake, NoiseInitiatorOptions, NoiseKeyPair, NoiseProtocolError, NoiseResponderOptions,
    TransportKeys, DH_BYTES, NOISE_MAX_MESSAGE_BYTES, NOISE_NK_PROTOCOL_NAME, NOISE_TAG_BYTES,
};
pub use protected_records::{
    chunk_count, decode_protected_record, encode_protected_record, protected_record_byte_length,
    DecodedFrame, FrameKind, MAX_CHUNK_DATA_BYTES, MAX_FRAME_BYTES,
};
