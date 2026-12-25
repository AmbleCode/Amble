//! Ed25519 client identity proofs, compatible with `client-identity.ts` (tweetnacl).

use std::{convert::Infallible, fmt, future::Future};

use base64::{engine::general_purpose::STANDARD, Engine};
use curve25519_dalek::Scalar;
use ed25519_dalek::{Signature, Signer, SigningKey, Verifier, VerifyingKey};
use serde::{Deserialize, Serialize};
use serde_json::{json, Map, Value};
use sha2::{Digest, Sha512};

/// The `Display` text of each variant is the message the TypeScript code throws.
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum IdentityError<E = Infallible> {
    /// `PAIRING_IDENTITY_DENIED`
    Denied,
    /// `PAIRING_IDENTITY_REQUIRED`
    Required,
    /// A bounded verdict code from a `lyre.identity.denied` envelope.
    Host(String),
    /// `OWNER_ADMISSION_DENIED`: a denial envelope without a usable code.
    AdmissionDenied,
    /// The injected exchange failed.
    Exchange(E),
}

impl<E: fmt::Display> fmt::Display for IdentityError<E> {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        match self {
            Self::Denied => f.write_str("PAIRING_IDENTITY_DENIED"),
            Self::Required => f.write_str("PAIRING_IDENTITY_REQUIRED"),
            Self::Host(code) => f.write_str(code),
            Self::AdmissionDenied => f.write_str("OWNER_ADMISSION_DENIED"),
            Self::Exchange(error) => error.fmt(f),
        }
    }
}

impl<E: fmt::Debug + fmt::Display> std::error::Error for IdentityError<E> {}

#[derive(Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SigningIdentity {
    /// Base64 of the 32-byte Ed25519 seed. Secret.
    pub seed: String,
    /// Base64 of the 32-byte Ed25519 public key.
    pub public_key: String,
}

impl fmt::Debug for SigningIdentity {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        f.debug_struct("SigningIdentity")
            .field("public_key", &self.public_key)
            .finish_non_exhaustive()
    }
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct IdentityContext {
    pub host: String,
    pub operation: String,
    pub authority_digest: String,
    pub public_key: String,
    pub challenge: String,
}

#[derive(Debug, Clone, Copy)]
pub struct IdentityOptions {
    /// Require `{"linked": true}` from `*.link` operations.
    pub expect_linked: bool,
}

impl Default for IdentityOptions {
    fn default() -> Self {
        Self {
            expect_linked: true,
        }
    }
}

/// Canonical, padded standard base64 of exactly `N` bytes.
fn decode<const N: usize>(value: &str) -> Result<[u8; N], IdentityError> {
    STANDARD
        .decode(value)
        .ok()
        .and_then(|bytes| bytes.try_into().ok())
        .ok_or(IdentityError::Denied)
}

fn identity_from_bytes(seed: &[u8; 32]) -> SigningIdentity {
    SigningIdentity {
        seed: STANDARD.encode(seed),
        public_key: STANDARD.encode(SigningKey::from_bytes(seed).verifying_key().as_bytes()),
    }
}

pub fn identity_from_seed(seed: &str) -> Result<SigningIdentity, IdentityError> {
    Ok(identity_from_bytes(&decode(seed)?))
}

/// # Panics
/// If the operating system cannot supply random bytes.
pub fn create_signing_identity() -> SigningIdentity {
    let mut seed = [0; 32];
    getrandom::fill(&mut seed).expect("operating system randomness");
    identity_from_bytes(&seed)
}

pub fn identity_authority_digest(authority: &str) -> String {
    STANDARD.encode(
        Sha512::new()
            .chain_update(b"lyre.client-identity.authority.v1\0")
            .chain_update(authority)
            .finalize(),
    )
}

/// The signed bytes: the same compact JSON array `JSON.stringify` produces.
fn message(context: &IdentityContext) -> Vec<u8> {
    json!([
        "lyre.client-identity.proof.v1",
        context.host,
        context.operation,
        context.authority_digest,
        context.public_key,
        context.challenge,
    ])
    .to_string()
    .into_bytes()
}

pub fn sign_client_identity(
    seed: &str,
    context: &IdentityContext,
) -> Result<String, IdentityError> {
    let key = SigningKey::from_bytes(&decode(seed)?);
    if STANDARD.encode(key.verifying_key().as_bytes()) != context.public_key {
        return Err(IdentityError::Denied);
    }
    Ok(STANDARD.encode(key.sign(&message(context)).to_bytes()))
}

pub fn verify_client_identity(context: &IdentityContext, signature: &str) -> bool {
    let (Ok(mut signature), Ok(public_key)) =
        (decode::<64>(signature), decode::<32>(&context.public_key))
    else {
        return false;
    };
    // tweetnacl does not require S < L. Reducing S leaves S*B unchanged, so the
    // same signatures are accepted here as by the TypeScript verifier.
    let mut s = [0; 32];
    s.copy_from_slice(&signature[32..]);
    signature[32..].copy_from_slice(Scalar::from_bytes_mod_order(s).as_bytes());
    VerifyingKey::from_bytes(&public_key).is_ok_and(|key| {
        key.verify(&message(context), &Signature::from_bytes(&signature))
            .is_ok()
    })
}

/// Runs the challenge/proof round trip. `exchange` sends one message to the host
/// and resolves to its reply.
pub async fn perform_identity_operation<F, Fut, E>(
    mut exchange: F,
    identity: &SigningIdentity,
    host: &str,
    operation: &str,
    authority: &str,
    mut input: Map<String, Value>,
    options: IdentityOptions,
) -> Result<Value, IdentityError<E>>
where
    F: FnMut(Value) -> Fut,
    Fut: Future<Output = Result<Value, E>>,
{
    let authority_digest = identity_authority_digest(authority);
    let raw = exchange(json!({
        "type": "lyre.identity.challenge",
        "operation": operation,
        "authorityDigest": authority_digest,
        "publicKey": identity.public_key,
    }))
    .await
    .map_err(IdentityError::Exchange)?;
    identity_denial(&raw)?;
    let value = match &raw {
        Value::Object(value) => value,
        Value::Array(_) => return Err(IdentityError::Denied),
        _ => return Err(IdentityError::Required),
    };
    let text = |key: &str| value.get(key).and_then(Value::as_str);
    if value.len() != 6
        || text("type") != Some("lyre.identity.challenge")
        || text("host") != Some(host)
        || text("operation") != Some(operation)
        || text("authorityDigest") != Some(authority_digest.as_str())
        || text("publicKey") != Some(identity.public_key.as_str())
    {
        return Err(IdentityError::Denied);
    }
    let challenge = text("challenge").ok_or(IdentityError::Denied)?;
    decode::<32>(challenge).map_err(|_| IdentityError::Denied)?;
    let context = IdentityContext {
        host: host.to_owned(),
        operation: operation.to_owned(),
        authority_digest,
        public_key: identity.public_key.clone(),
        challenge: challenge.to_owned(),
    };
    let signature =
        sign_client_identity(&identity.seed, &context).map_err(|_| IdentityError::Denied)?;
    input.insert("identity".to_owned(), json!({ "signature": signature }));
    let result = exchange(Value::Object(input))
        .await
        .map_err(IdentityError::Exchange)?;
    identity_denial(&result)?;
    let linked = result
        .as_object()
        .is_some_and(|reply| reply.len() == 1 && reply.get("linked") == Some(&Value::Bool(true)));
    if options.expect_linked && operation.ends_with(".link") && !linked {
        return Err(IdentityError::Denied);
    }
    Ok(result)
}

/// Every `lyre.identity.denied` envelope is the host's verdict, never the
/// operation's result. Malformed evidence fails closed to the generic denial.
fn identity_denial<E>(raw: &Value) -> Result<(), IdentityError<E>> {
    if raw.get("type").and_then(Value::as_str) != Some("lyre.identity.denied") {
        return Ok(());
    }
    match raw.get("code").and_then(Value::as_str) {
        Some(code) if is_bounded_code(code) => Err(IdentityError::Host(code.to_owned())),
        _ => Err(IdentityError::AdmissionDenied),
    }
}

/// `^[A-Z][A-Z0-9_]{2,63}$`
fn is_bounded_code(code: &str) -> bool {
    (3..=64).contains(&code.len())
        && code.starts_with(|c: char| c.is_ascii_uppercase())
        && code
            .bytes()
            .all(|b| b.is_ascii_uppercase() || b.is_ascii_digit() || b == b'_')
}
