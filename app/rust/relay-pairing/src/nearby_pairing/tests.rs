//! Counterparts of nearby-pairing.test.ts. They live in the crate because they
//! substitute the suite and its randomness, which the public API does not allow.

use std::{collections::VecDeque, sync::Mutex};

use serde_json::Value;
use sha2::Sha256;

use super::*;

/// tssrp6a 3.0.0 `PrimeGroup[2048].N`, copied in the library's own decimal form.
const LIBRARY_N: &str = "21766174458617435773191008891802753781907668374255538511144643224689886235383840957210909013086056401571399717235807266581649606472148410291413364152197364477180887395655483738115072677402235101762521901569820740293149529620419333266262073471054548368736039519702486226506248861060256971802984953561121442680157668000761429988222457090413873973970171927093992114751765168063614761119615476233422096442783117971236371647333871414335895773474667308967050807005509320424799678417036867928316761272274230314067548291133582479583061439577559347101961771406173684378522703483495337037655006751328447510550299250924469288819";
const SUITE_ERROR: &str =
    "OWNER_INVITATION_DENIED: Nearby SRP v1 requires the pinned 2048-bit group, g=2 and SHA-512";
const CONTEXT: &str = "lyre-owner-nearby-v1/host/pin/permissions";

fn transcript() -> Value {
    serde_json::from_str(include_str!(
        "../../testdata/nearby-pairing.transcript.json"
    ))
    .unwrap()
}

fn text<'a>(value: &'a Value, key: &str) -> &'a str {
    value[key].as_str().unwrap()
}

fn int(hex: &str) -> BigUint {
    BigUint::parse_bytes(hex.as_bytes(), 16).unwrap()
}

/// `value` as exactly `length` big-endian bytes.
fn bytes(hex: &str, length: usize) -> Vec<u8> {
    let value = int(hex).to_bytes_be();
    let mut out = vec![0; length - value.len()];
    out.extend(value);
    out
}

/// The library's default group, which v0.1.6 ran on by accident.
fn library_group() -> Group {
    Group {
        n: BigUint::parse_bytes(LIBRARY_N.as_bytes(), 10).unwrap(),
        g: BigUint::from(2u32),
    }
}

/// Real arithmetic and hashing; random draws return `draws` in order.
fn fixed(group: Group, draws: Vec<Vec<u8>>) -> Arc<Routines> {
    let draws = Mutex::new(VecDeque::from(draws));
    let random: RandomFn = Box::new(move |length| {
        let next = draws.lock().unwrap().pop_front().expect("unexpected draw");
        assert_eq!(next.len(), length);
        next
    });
    Arc::new(Routines::new(Some(group), Some(sha512), random).unwrap())
}

fn transcript_record(vector: &Value) -> NearbyVerifier {
    NearbyVerifier {
        salt: int(text(vector, "salt")),
        verifier: int(text(vector, "verifier")),
    }
}

/// Fixed salt, then the server's `b`, then the client's `a`, through every step.
fn assert_full_exchange(vector: &Value) {
    let routines = fixed(
        pinned_group(),
        vec![
            bytes(text(vector, "salt"), 32),
            bytes(text(vector, "b"), 256),
            bytes(text(vector, "a"), 256),
        ],
    );
    let (context, code) = (text(vector, "context"), text(vector, "code"));
    let record = verifier_with(&routines, context, code).unwrap();
    assert_eq!(hex(&record.salt, 64), text(vector, "salt"));
    assert_eq!(record.verifier.to_str_radix(16), text(vector, "verifier"));
    let server = server_with(&routines, context, &record).unwrap();
    assert_eq!(server.salt, text(vector, "salt"));
    assert_eq!(server.b_public, text(vector, "B"));
    let client = client_with(&routines, context, code, &server.salt, &server.b_public).unwrap();
    assert_eq!(client.a_public, text(vector, "A"));
    assert_eq!(client.m1, text(vector, "M1"));
    let proof = server.finish(&client.a_public, &client.m1).unwrap();
    assert_eq!(proof, text(vector, "M2"));
    assert_eq!(client.verify(&proof), Ok(()));
}

#[test]
fn nearby_v1_constructs_the_effective_2048_bit_group_with_g_2_and_sha_512() {
    let suite = &ROUTINES;
    assert_eq!(suite.group.n.bits(), 2048);
    assert_eq!(suite.group.n.to_str_radix(2).len(), 2048);
    assert_eq!(suite.group.n, library_group().n);
    assert_eq!(suite.group.g, BigUint::from(2u32));
    assert_eq!(
        (suite.hash)(b"abc").unwrap(),
        Sha512::digest(b"abc").to_vec()
    );

    let calls = Arc::new(Mutex::new(Vec::new()));
    let seen = Arc::clone(&calls);
    let vector = transcript();
    let salt = bytes(text(&vector, "salt"), 32);
    let random: RandomFn = Box::new(move |length| {
        seen.lock().unwrap().push(length);
        salt.clone()
    });
    let routines = Routines::new(Some(pinned_group()), Some(sha512), random).unwrap();
    verifier_with(&routines, text(&vector, "context"), text(&vector, "code")).unwrap();
    assert_eq!(*calls.lock().unwrap(), [32]);
}

#[test]
fn matches_every_byte_of_the_pre_correction_v0_1_6_transcript() {
    let vector = transcript();
    assert_full_exchange(&vector);
    let (a, b) = (text(&vector, "A"), text(&vector, "B"));
    assert_eq!(a.len(), 768);
    assert_eq!(b.len(), 768);
    assert_eq!(&a[..256], "0".repeat(256));
    assert_eq!(&b[..256], "0".repeat(256));
}

#[test]
fn mutual_proofs_work_with_the_v0_1_6_defaulted_suite_current_host() {
    let vector = transcript();
    let current = fixed(pinned_group(), vec![bytes(text(&vector, "b"), 256)]);
    let legacy = fixed(library_group(), vec![bytes(text(&vector, "a"), 256)]);
    let (context, code) = (text(&vector, "context"), text(&vector, "code"));
    let server = server_with(&current, context, &transcript_record(&vector)).unwrap();
    let client = client_with(&legacy, context, code, &server.salt, &server.b_public).unwrap();
    assert_eq!(client.a_public, text(&vector, "A"));
    assert_eq!(client.m1, text(&vector, "M1"));
    let proof = server
        .finish(text(&vector, "A"), text(&vector, "M1"))
        .unwrap();
    assert_eq!(proof, text(&vector, "M2"));
    assert_eq!(client.verify(&proof), Ok(()));
}

#[test]
fn mutual_proofs_work_with_the_v0_1_6_defaulted_suite_current_client() {
    let vector = transcript();
    let legacy = fixed(library_group(), vec![bytes(text(&vector, "b"), 256)]);
    let current = fixed(pinned_group(), vec![bytes(text(&vector, "a"), 256)]);
    let (context, code) = (text(&vector, "context"), text(&vector, "code"));
    let server = server_with(&legacy, context, &transcript_record(&vector)).unwrap();
    assert_eq!(server.b_public, text(&vector, "B"));
    let (salt, b) = (text(&vector, "salt"), text(&vector, "B"));
    let client = client_with(&current, context, code, salt, b).unwrap();
    let proof = server.finish(&client.a_public, &client.m1).unwrap();
    assert_eq!(proof, text(&vector, "M2"));
    assert_eq!(client.verify(text(&vector, "M2")), Ok(()));
}

fn assert_construction_fails(group: Option<Group>, hash: Option<HashFn>) {
    let error = Routines::new(group, hash, Box::new(os_random))
        .map(|_| ())
        .unwrap_err();
    assert_eq!(error.to_string(), SUITE_ERROR);
}

#[test]
fn fails_closed_at_construction_missing_group() {
    assert_construction_fails(None, Some(sha512));
}

#[test]
fn fails_closed_at_construction_wrong_n_bits() {
    let mut group = library_group();
    group.n = BigUint::from(23u32);
    assert_construction_fails(Some(group), Some(sha512));
}

#[test]
fn fails_closed_at_construction_different_2048_bit_n() {
    let mut group = library_group();
    group.n -= 2u32;
    assert_eq!(group.n.bits(), 2048);
    assert_construction_fails(Some(group), Some(sha512));
}

#[test]
fn fails_closed_at_construction_wrong_g() {
    let mut group = library_group();
    group.g = BigUint::from(5u32);
    assert_construction_fails(Some(group), Some(sha512));
}

#[test]
fn fails_closed_at_construction_missing_hash() {
    assert_construction_fails(Some(library_group()), None);
}

fn assert_first_use_fails(hash: HashFn) {
    let draws = Arc::new(Mutex::new(0));
    let seen = Arc::clone(&draws);
    let random: RandomFn = Box::new(move |length| {
        *seen.lock().unwrap() += 1;
        vec![1; length]
    });
    let routines = Arc::new(Routines::new(Some(pinned_group()), Some(hash), random).unwrap());
    let vector = transcript();
    let (context, code) = (text(&vector, "context"), text(&vector, "code"));
    let (salt, b) = (text(&vector, "salt"), text(&vector, "B"));
    let record = NearbyVerifier {
        salt: BigUint::from(1u32),
        verifier: BigUint::from(1u32),
    };
    let results = [
        verifier_with(&routines, context, code).map(|_| ()),
        server_with(&routines, context, &record).map(|_| ()),
        client_with(&routines, context, code, salt, b).map(|_| ()),
    ];
    for result in results {
        assert_eq!(result.unwrap_err().to_string(), SUITE_ERROR);
    }
    assert_eq!(*draws.lock().unwrap(), 0);
}

#[test]
fn fails_closed_on_first_use_wrong_hash() {
    assert_first_use_fails(|data| Some(Sha256::digest(data).to_vec()));
}

#[test]
fn fails_closed_on_first_use_hash_failure() {
    assert_first_use_fails(|_| None);
}

/// A host session and a client that answers it.
fn session(context: &str, code: &str) -> (NearbyServer, NearbyClient) {
    let record = create_nearby_verifier(CONTEXT, "123456").unwrap();
    let server = start_nearby_server(CONTEXT, &record).unwrap();
    let client = start_nearby_client(context, code, &server.salt, &server.b_public).unwrap();
    (server, client)
}

#[test]
fn srp_verifies_the_code_and_host_context_in_both_directions_without_sending_the_code() {
    let (server, client) = session(CONTEXT, "123456");
    let proof = server.finish(&client.a_public, &client.m1).unwrap();
    assert_eq!(client.verify(&proof), Ok(()));
    let sent = serde_json::to_value(&client).unwrap();
    let keys: Vec<_> = sent.as_object().unwrap().keys().collect();
    assert_eq!(keys, ["A", "M1"]);
    let wire = serde_json::to_string(&(&server, &client, &proof)).unwrap();
    assert!(!wire.contains("\"123456\""));
}

fn assert_rejected(context: &str, code: &str) {
    let (server, client) = session(context, code);
    assert_eq!(
        server.finish(&client.a_public, &client.m1),
        Err(NearbyError::BadClientCredentials)
    );
}

#[test]
fn srp_rejects_wrong_code() {
    assert_rejected(CONTEXT, "654321");
}

#[test]
fn srp_rejects_changed_pin() {
    assert_rejected(&format!("{CONTEXT}changed pin"), "123456");
}

#[test]
fn srp_rejects_changed_permissions() {
    assert_rejected(&format!("{CONTEXT}changed permissions"), "123456");
}

#[test]
fn a_forged_host_proof_and_a_proof_replayed_into_another_session_fail() {
    let record = create_nearby_verifier(CONTEXT, "123456").unwrap();
    let server = start_nearby_server(CONTEXT, &record).unwrap();
    let client = start_nearby_client(CONTEXT, "123456", &server.salt, &server.b_public).unwrap();
    assert!(client.verify(&"0".repeat(128)).is_err());
    let other = start_nearby_server(CONTEXT, &record).unwrap();
    assert!(other.finish(&client.a_public, &client.m1).is_err());
}

fn assert_malformed(b: &str) {
    let error = start_nearby_client(CONTEXT, "123456", &"a".repeat(64), b)
        .map(|_| ())
        .unwrap_err();
    assert_eq!(error.to_string(), "OWNER_INVITATION_DENIED");
}

#[test]
fn rejects_malformed_public_values_before_a_proof_zero() {
    assert_malformed(&"0".repeat(768));
}

#[test]
fn rejects_malformed_public_values_before_a_proof_above_modulus() {
    assert_malformed(&"f".repeat(768));
}

#[test]
fn rejects_malformed_public_values_before_a_proof_too_long() {
    assert_malformed(&"a".repeat(769));
}

#[test]
fn rejects_malformed_public_values_before_a_proof_negative() {
    assert_malformed("-1");
}

#[test]
fn rejects_malformed_public_values_before_a_proof_not_a_number() {
    assert_malformed("NaN");
}

// Beyond the TypeScript suite.

#[test]
fn matches_vectors_generated_by_the_typescript_implementation() {
    let vectors: Value =
        serde_json::from_str(include_str!("../../testdata/ts-vectors.json")).unwrap();
    let sessions = vectors["sessions"].as_array().unwrap();
    assert_eq!(sessions.len(), 6);
    for vector in sessions {
        assert_full_exchange(vector);
    }
}

#[test]
fn rejects_what_the_typescript_implementation_rejects() {
    for code in ["12345", "1234567", "12345a", "١٢٣٤٥٦"] {
        assert_eq!(
            create_nearby_verifier(CONTEXT, code),
            Err(NearbyError::Denied)
        );
    }
    let (server, _) = session(CONTEXT, "123456");
    let (salt, b) = (&server.salt, &server.b_public);
    let client =
        |context: &str, salt: &str| start_nearby_client(context, "123456", salt, b).map(|_| ());
    assert_eq!(client(" \u{feff}", salt), Err(NearbyError::EmptyIdentity));
    for salt in ["0".repeat(64), "A".repeat(64)] {
        assert_eq!(client(CONTEXT, &salt), Err(NearbyError::Denied));
    }
    let zero = "0".repeat(128);
    assert_eq!(
        server.finish(b, &zero),
        Err(NearbyError::BadClientCredentials)
    );
    assert_eq!(
        server.finish(&"0".repeat(768), &zero),
        Err(NearbyError::Denied)
    );
}
