//! Nearby v1 pairing: SRP-6a byte-for-byte as `nearby-pairing.ts` runs it on
//! tssrp6a 3.0.0 (2048-bit group, g=2, SHA-512).
//!
//! Library conventions reproduced here: integers are hashed as minimal
//! big-endian bytes, except that `k` and `u` left-pad both inputs to 256 bytes;
//! the identity hash is `H("context:code")`; `M1 = H(A, B, S)` and
//! `M2 = H(A, M1, S)`. The wire is fixed-width lowercase hex: salt 64,
//! `A`/`B` 768, proofs 128.

use std::{
    fmt,
    sync::{Arc, LazyLock, OnceLock},
};

pub use num_bigint::BigUint;
use serde::Serialize;
use sha2::{Digest, Sha512};
use subtle::ConstantTimeEq;

const GROUP_BITS: u64 = 2048;
const GENERATOR: u32 = 2;
const MODULUS_HEX: &[u8] = concat!(
    "AC6BDB41324A9A9BF166DE5E1389582FAF72B6651987EE07FC3192943DB56050",
    "A37329CBB4A099ED8193E0757767A13DD52312AB4B03310DCD7F48A9DA04FD50",
    "E8083969EDB767B0CF6095179A163AB3661A05FBD5FAAAE82918A9962F0B93B8",
    "55F97993EC975EEAA80D740ADBF4FF747359D041D5C33EA71D281E446B14773B",
    "CA97B43A23FB801676BD207A436C6481F1D2B9078717461A5B9D32E688F87748",
    "544523B524B0D57D5EA77A2775D2ECFA032CFBDBF52FB3786160279004E57AE6",
    "AF874E7303CE53299CCC041C7BC308D82A5698F3A8D0C38271AE35F8E9DBFBB6",
    "94B5C803D89F7AE435DE236D525F54759B65E372FCD68EF20FA7111F9E4AFF73",
)
.as_bytes();
/// SHA-512("abc").
const SHA512_ABC: [u8; 64] = [
    0xdd, 0xaf, 0x35, 0xa1, 0x93, 0x61, 0x7a, 0xba, 0xcc, 0x41, 0x73, 0x49, 0xae, 0x20, 0x41, 0x31,
    0x12, 0xe6, 0xfa, 0x4e, 0x89, 0xa9, 0x7e, 0xa2, 0x0a, 0x9e, 0xee, 0xe6, 0x4b, 0x55, 0xd3, 0x9a,
    0x21, 0x92, 0x99, 0x2a, 0x27, 0x4f, 0xc1, 0xa8, 0x36, 0xba, 0x3c, 0x23, 0xa3, 0xfe, 0xeb, 0xbd,
    0x45, 0x4d, 0x44, 0x23, 0x64, 0x3c, 0xe8, 0x0e, 0x2a, 0x9a, 0xc9, 0x4f, 0xa5, 0x4c, 0xa4, 0x9f,
];

/// The `Display` text of each variant is the message the TypeScript side throws.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum NearbyError {
    /// Malformed code or wire value.
    Denied,
    /// The group or hash is not the pinned one.
    Suite,
    /// The client context is blank.
    EmptyIdentity,
    /// The client proof `M1` does not match.
    BadClientCredentials,
    /// The host proof `M2` does not match.
    BadServerCredentials,
}

impl fmt::Display for NearbyError {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        f.write_str(match self {
            Self::Denied => "OWNER_INVITATION_DENIED",
            Self::Suite => "OWNER_INVITATION_DENIED: Nearby SRP v1 requires the pinned 2048-bit group, g=2 and SHA-512",
            Self::EmptyIdentity => "User identity must not be null nor empty",
            Self::BadClientCredentials => "Bad client credentials",
            Self::BadServerCredentials => "Bad server credentials",
        })
    }
}

impl std::error::Error for NearbyError {}

/// `None` reports a failed hash backend.
type HashFn = fn(&[u8]) -> Option<Vec<u8>>;
type RandomFn = Box<dyn Fn(usize) -> Vec<u8> + Send + Sync>;

#[derive(Clone)]
struct Group {
    n: BigUint,
    g: BigUint,
}

fn pinned_group() -> Group {
    Group {
        n: BigUint::parse_bytes(MODULUS_HEX, 16).expect("pinned modulus is hex"),
        g: BigUint::from(GENERATOR),
    }
}

fn sha512(data: &[u8]) -> Option<Vec<u8>> {
    Some(Sha512::digest(data).to_vec())
}

fn os_random(length: usize) -> Vec<u8> {
    let mut bytes = vec![0; length];
    getrandom::fill(&mut bytes).expect("operating system randomness");
    bytes
}

/// The suite plus its randomness source; tests substitute both.
struct Routines {
    group: Group,
    hash: HashFn,
    random: RandomFn,
    validated: OnceLock<bool>,
}

static ROUTINES: LazyLock<Arc<Routines>> = LazyLock::new(|| {
    Arc::new(
        Routines::new(Some(pinned_group()), Some(sha512), Box::new(os_random))
            .expect("the built-in Nearby suite is the pinned one"),
    )
});

impl Routines {
    fn new(
        group: Option<Group>,
        hash: Option<HashFn>,
        random: RandomFn,
    ) -> Result<Self, NearbyError> {
        let pinned = pinned_group();
        match (group, hash) {
            (Some(group), Some(hash))
                if group.n.bits() == GROUP_BITS && group.n == pinned.n && group.g == pinned.g =>
            {
                Ok(Self {
                    group,
                    hash,
                    random,
                    validated: OnceLock::new(),
                })
            }
            _ => Err(NearbyError::Suite),
        }
    }

    /// Checks the hash on first use, before any salt or ephemeral value.
    fn require_suite(&self) -> Result<(), NearbyError> {
        let valid = *self
            .validated
            .get_or_init(|| (self.hash)(b"abc").is_some_and(|digest| digest == SHA512_ABC));
        valid.then_some(()).ok_or(NearbyError::Suite)
    }

    fn hash(&self, parts: &[&[u8]]) -> Result<Vec<u8>, NearbyError> {
        (self.hash)(&parts.concat()).ok_or(NearbyError::Suite)
    }

    fn hash_int(&self, parts: &[&[u8]]) -> Result<BigUint, NearbyError> {
        Ok(BigUint::from_bytes_be(&self.hash(parts)?))
    }

    /// `H(PAD(left) | PAD(right))`, used for `k` and `u`.
    fn hash_padded(&self, left: &BigUint, right: &BigUint) -> Result<BigUint, NearbyError> {
        let width = self.group.n.bits().div_ceil(8) as usize;
        let pad = |value: &BigUint| {
            let bytes = value.to_bytes_be();
            let mut padded = vec![0; width.saturating_sub(bytes.len())];
            padded.extend(bytes);
            padded
        };
        self.hash_int(&[&pad(left), &pad(right)])
    }

    fn x(&self, identity: &str, salt: &BigUint, password: &str) -> Result<BigUint, NearbyError> {
        let identity_hash = self.hash(&[format!("{identity}:{password}").as_bytes()])?;
        self.hash_int(&[&salt.to_bytes_be(), &identity_hash])
    }

    fn salt(&self) -> BigUint {
        BigUint::from_bytes_be(&(self.random)(32))
    }

    fn private_value(&self) -> BigUint {
        loop {
            let bytes = (self.random)(GROUP_BITS as usize / 8);
            let value = BigUint::from_bytes_be(&bytes) % &self.group.n;
            if value != BigUint::ZERO {
                return value;
            }
        }
    }

    /// `M1` with `B` in the middle, `M2` with `M1` in the middle.
    fn evidence(
        &self,
        a: &BigUint,
        middle: &BigUint,
        secret: &BigUint,
    ) -> Result<BigUint, NearbyError> {
        self.hash_int(&[
            &a.to_bytes_be(),
            &middle.to_bytes_be(),
            &secret.to_bytes_be(),
        ])
    }
}

fn hex(value: &BigUint, width: usize) -> String {
    format!("{:0>width$}", value.to_str_radix(16))
}

fn number(value: &str, width: usize) -> Result<BigUint, NearbyError> {
    let lower_hex = |b: u8| matches!(b, b'0'..=b'9' | b'a'..=b'f');
    if value.len() != width || !value.bytes().all(lower_hex) {
        return Err(NearbyError::Denied);
    }
    BigUint::parse_bytes(value.as_bytes(), 16).ok_or(NearbyError::Denied)
}

fn public_value(routines: &Routines, value: &str) -> Result<BigUint, NearbyError> {
    let result = number(value, 768)?;
    if result == BigUint::ZERO || result >= routines.group.n {
        return Err(NearbyError::Denied);
    }
    Ok(result)
}

fn require_code(code: &str) -> Result<(), NearbyError> {
    if code.len() == 6 && code.bytes().all(|b| b.is_ascii_digit()) {
        Ok(())
    } else {
        Err(NearbyError::Denied)
    }
}

/// Compares a received 512-bit proof with the expected one in constant time.
/// A zero proof is rejected, as tssrp6a treats it as missing.
fn proof_matches(received: &BigUint, expected: &BigUint) -> bool {
    *received != BigUint::ZERO
        && bool::from(
            hex(received, 128)
                .as_bytes()
                .ct_eq(hex(expected, 128).as_bytes()),
        )
}

/// What the host keeps for one pairing code.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct NearbyVerifier {
    pub salt: BigUint,
    pub verifier: BigUint,
}

/// One host SRP session. `salt` and `B` go to the client.
#[derive(Serialize)]
pub struct NearbyServer {
    pub salt: String,
    #[serde(rename = "B")]
    pub b_public: String,
    #[serde(skip)]
    routines: Arc<Routines>,
    #[serde(skip)]
    verifier: BigUint,
    #[serde(skip)]
    b_private: BigUint,
    #[serde(skip)]
    b_value: BigUint,
}

impl NearbyServer {
    /// Checks the client's `A` and `M1` and returns the host proof `M2`.
    pub fn finish(&self, a: &str, m1: &str) -> Result<String, NearbyError> {
        let a = public_value(&self.routines, a)?;
        let m1 = number(m1, 128)?;
        let n = &self.routines.group.n;
        let u = self.routines.hash_padded(&a, &self.b_value)?;
        let secret = (self.verifier.modpow(&u, n) * &a).modpow(&self.b_private, n);
        let expected = self.routines.evidence(&a, &self.b_value, &secret)?;
        if !proof_matches(&m1, &expected) {
            return Err(NearbyError::BadClientCredentials);
        }
        Ok(hex(&self.routines.evidence(&a, &m1, &secret)?, 128))
    }
}

/// One client SRP session. `A` and `M1` go to the host.
#[derive(Serialize)]
pub struct NearbyClient {
    #[serde(rename = "A")]
    pub a_public: String,
    #[serde(rename = "M1")]
    pub m1: String,
    #[serde(skip)]
    expected_m2: BigUint,
}

impl NearbyClient {
    /// Checks the host proof `M2`.
    pub fn verify(&self, m2: &str) -> Result<(), NearbyError> {
        if proof_matches(&number(m2, 128)?, &self.expected_m2) {
            Ok(())
        } else {
            Err(NearbyError::BadServerCredentials)
        }
    }
}

pub fn create_nearby_verifier(context: &str, code: &str) -> Result<NearbyVerifier, NearbyError> {
    verifier_with(&ROUTINES, context, code)
}

/// `context` is bound through `record`; the host proofs do not hash it again.
pub fn start_nearby_server(
    context: &str,
    record: &NearbyVerifier,
) -> Result<NearbyServer, NearbyError> {
    server_with(&ROUTINES, context, record)
}

pub fn start_nearby_client(
    context: &str,
    code: &str,
    salt: &str,
    b: &str,
) -> Result<NearbyClient, NearbyError> {
    client_with(&ROUTINES, context, code, salt, b)
}

fn verifier_with(
    routines: &Routines,
    context: &str,
    code: &str,
) -> Result<NearbyVerifier, NearbyError> {
    require_code(code)?;
    routines.require_suite()?;
    let salt = routines.salt();
    let x = routines.x(context, &salt, code)?;
    let verifier = routines.group.g.modpow(&x, &routines.group.n);
    Ok(NearbyVerifier { salt, verifier })
}

fn server_with(
    routines: &Arc<Routines>,
    _context: &str,
    record: &NearbyVerifier,
) -> Result<NearbyServer, NearbyError> {
    routines.require_suite()?;
    let Group { n, g } = &routines.group;
    let b_private = routines.private_value();
    let k = routines.hash_padded(n, g)?;
    let b_value = (g.modpow(&b_private, n) + &record.verifier * k) % n;
    Ok(NearbyServer {
        salt: hex(&record.salt, 64),
        b_public: hex(&b_value, 768),
        routines: Arc::clone(routines),
        verifier: record.verifier.clone(),
        b_private,
        b_value,
    })
}

fn client_with(
    routines: &Routines,
    context: &str,
    code: &str,
    salt: &str,
    b: &str,
) -> Result<NearbyClient, NearbyError> {
    require_code(code)?;
    routines.require_suite()?;
    // JavaScript `trim` also strips U+FEFF and keeps U+0085.
    if context
        .chars()
        .all(|c| (c.is_whitespace() && c != '\u{85}') || c == '\u{feff}')
    {
        return Err(NearbyError::EmptyIdentity);
    }
    let salt = number(salt, 64)?;
    let b_value = public_value(routines, b)?;
    // tssrp6a treats a zero salt as missing.
    if salt == BigUint::ZERO {
        return Err(NearbyError::Denied);
    }
    let Group { n, g } = &routines.group;
    let x = routines.x(context, &salt, code)?;
    let a_private = routines.private_value();
    let a_value = g.modpow(&a_private, n);
    let k = routines.hash_padded(n, g)?;
    let u = routines.hash_padded(&a_value, &b_value)?;
    let base = (&b_value + n - (g.modpow(&x, n) * k) % n) % n;
    let secret = base.modpow(&(u * x + a_private), n);
    let m1 = routines.evidence(&a_value, &b_value, &secret)?;
    let expected_m2 = routines.evidence(&a_value, &m1, &secret)?;
    Ok(NearbyClient {
        a_public: hex(&a_value, 768),
        m1: hex(&m1, 128),
        expected_m2,
    })
}

#[cfg(test)]
mod tests;
