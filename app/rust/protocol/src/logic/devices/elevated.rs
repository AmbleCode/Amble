//! `desktop-elevated-session.ts` and `desktop-permission-levels.ts`.
//!
//! Counters are `f64`, as in JavaScript, so fractions, NaN and unsafe integers can be refused.

use serde_json::Value;

const DOMAIN: &str = "amble-elevated-input-v1";
const POINT_LENGTH: usize = 65;
const CHALLENGE_LENGTH: usize = 32;
const DIGEST_LENGTH: usize = 32;
const CODE_ALPHABET: &[u8] = b"0123456789ABCDEFGHJKMNPQRSTVWXYZ";
const CODE_CHARACTERS: usize = 12;
const MAX_SAFE_INTEGER: f64 = 9_007_199_254_740_991.0;

/// Uncompressed P-256 points and the service's challenge.
#[derive(Clone, Copy)]
pub struct ElevatedSessionValues<'a> {
    pub device_key: &'a [u8],
    pub service_key: &'a [u8],
    pub device_ephemeral: &'a [u8],
    pub service_ephemeral: &'a [u8],
    pub challenge: &'a [u8],
}

/// `elevatedSessionTranscript`; `signer` is `device` or `service`.
pub fn elevated_session_transcript(
    signer: &str,
    values: &ElevatedSessionValues<'_>,
) -> Result<Vec<u8>, &'static str> {
    if values.challenge.len() != CHALLENGE_LENGTH {
        return Err("invalid challenge");
    }
    let mut transcript = format!("{DOMAIN}\0{signer}\0").into_bytes();
    for point in [
        values.device_key,
        values.service_key,
        values.device_ephemeral,
        values.service_ephemeral,
    ] {
        if point.len() != POINT_LENGTH || point[0] != 4 {
            return Err("invalid P-256 point");
        }
        transcript.extend_from_slice(point);
    }
    transcript.extend_from_slice(values.challenge);
    Ok(transcript)
}

fn is_counter(value: f64) -> bool {
    value.fract() == 0.0 && value > 0.0 && value <= MAX_SAFE_INTEGER
}

/// `elevatedInputNonce`: direction, then the big-endian message counter.
pub fn elevated_input_nonce(direction: &str, counter: f64) -> Result<[u8; 12], &'static str> {
    if !is_counter(counter) {
        return Err("invalid counter");
    }
    let direction: u32 = if direction == "to-service" { 1 } else { 2 };
    let mut nonce = [0; 12];
    nonce[..4].copy_from_slice(&direction.to_be_bytes());
    nonce[4..].copy_from_slice(&(counter as u64).to_be_bytes());
    Ok(nonce)
}

/// `acceptElevatedCounter`.
pub fn accept_elevated_counter(last: f64, next: f64) -> bool {
    is_counter(next) && next > last
}

/// `elevatedEnrollmentCode`: the first 60 bits of the digest.
pub fn elevated_enrollment_code(digest: &[u8]) -> Result<String, &'static str> {
    if digest.len() != DIGEST_LENGTH {
        return Err("invalid digest");
    }
    let mut code = String::new();
    let (mut buffer, mut bits, mut characters) = (0u32, 0, 0);
    for byte in digest {
        buffer = ((buffer << 8) | u32::from(*byte)) & 0x1fff;
        bits += 8;
        while bits >= 5 && characters < CODE_CHARACTERS {
            bits -= 5;
            if characters > 0 && characters % 4 == 0 {
                code.push('-');
            }
            code.push(char::from(CODE_ALPHABET[(buffer >> bits) as usize & 31]));
            characters += 1;
        }
        if characters == CODE_CHARACTERS {
            break;
        }
    }
    Ok(code)
}

/// `DESKTOP_PERMISSION_LEVELS`, from the default to the most access.
pub const DESKTOP_PERMISSION_LEVELS: [&str; 4] = [
    "standard",
    "security-prompts",
    "administrator-windows",
    "administrator-approval",
];

fn rank(level: &str) -> Option<usize> {
    DESKTOP_PERMISSION_LEVELS
        .iter()
        .position(|known| *known == level)
}

/// `effectivePermissionLevel`.
pub fn effective_permission_level(report: &Value) -> &'static str {
    report
        .as_str()
        .and_then(rank)
        .map_or("standard", |index| DESKTOP_PERMISSION_LEVELS[index])
}

/// `permissionLevelChange`.
pub fn permission_level_change(from: &str, to: &str) -> &'static str {
    match rank(to).cmp(&rank(from)) {
        std::cmp::Ordering::Equal => "none",
        std::cmp::Ordering::Less => "lower",
        std::cmp::Ordering::Greater => "approve-at-computer",
    }
}

/// `elevatedServiceMayInject`. Targets without a required level are never reached.
pub fn elevated_service_may_inject(level: &str, target: &str) -> bool {
    let required = match target {
        "credential-prompt" => "security-prompts",
        "administrator-window" => "administrator-windows",
        "administrator-approval" => "administrator-approval",
        _ => return false,
    };
    rank(level) >= rank(required)
}
