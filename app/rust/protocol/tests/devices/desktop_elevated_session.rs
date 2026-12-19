//! Counterpart of `desktop-elevated-session.test.ts`. The TypeScript hashes values only to
//! compare them, so these cases compare the bytes themselves.

use std::collections::HashSet;

use amble_protocol::logic::devices::elevated::{
    accept_elevated_counter, elevated_enrollment_code, elevated_input_nonce,
    elevated_session_transcript, ElevatedSessionValues,
};

fn point(fill: u8) -> [u8; 65] {
    let mut key = [fill; 65];
    key[0] = 4;
    key
}

/// The session's values in declaration order.
fn values() -> [Vec<u8>; 5] {
    [
        point(1).to_vec(),
        point(2).to_vec(),
        point(3).to_vec(),
        point(4).to_vec(),
        vec![5; 32],
    ]
}

fn session(values: &[Vec<u8>; 5]) -> ElevatedSessionValues<'_> {
    ElevatedSessionValues {
        device_key: &values[0],
        service_key: &values[1],
        device_ephemeral: &values[2],
        service_ephemeral: &values[3],
        challenge: &values[4],
    }
}

fn transcript(signer: &str, values: &[Vec<u8>; 5]) -> Vec<u8> {
    elevated_session_transcript(signer, &session(values)).expect("valid session")
}

#[test]
fn the_signed_transcript_changes_when_any_bound_value_changes() {
    let base = values();
    let mut seen = HashSet::from([transcript("device", &base)]);
    for index in 0..base.len() {
        let mut changed = base.clone();
        *changed[index].last_mut().unwrap() ^= 1;
        seen.insert(transcript("device", &changed));
    }
    // A service signature can never be replayed as a device signature.
    seen.insert(transcript("service", &base));
    assert_eq!(seen.len(), 7);
}

#[test]
fn rejects_values_of_the_wrong_size_or_key_form() {
    for (index, bad) in [(0, vec![0; 64]), (1, vec![0; 65]), (4, vec![0; 16])] {
        let mut changed = values();
        changed[index] = bad;
        assert!(elevated_session_transcript("device", &session(&changed)).is_err());
    }
}

#[test]
fn a_nonce_is_unique_per_direction_and_counter() {
    let nonces = [
        elevated_input_nonce("to-service", 1.0).unwrap(),
        elevated_input_nonce("to-service", 2.0).unwrap(),
        elevated_input_nonce("to-device", 1.0).unwrap(),
    ];
    assert!(nonces.iter().all(|nonce| nonce.len() == 12));
    assert_eq!(nonces.iter().collect::<HashSet<_>>().len(), 3);
    assert!(elevated_input_nonce("to-service", 0.0).is_err());
    assert!(elevated_input_nonce("to-service", 2f64.powi(53)).is_err());
}

#[test]
fn only_a_strictly_newer_counter_is_accepted() {
    assert!(accept_elevated_counter(0.0, 1.0));
    assert!(accept_elevated_counter(5.0, 9.0));
    for replayed in [5.0, 4.0, 0.0, -1.0, 1.5, f64::NAN, 2f64.powi(53)] {
        assert!(!accept_elevated_counter(5.0, replayed));
    }
}

#[test]
fn the_enrollment_code_is_short_readable_and_taken_from_a_full_digest() {
    let code = elevated_enrollment_code(&[0xff; 32]).unwrap();
    // 60 bits, so a local program cannot grind a key that shows another device's code.
    let groups: Vec<&str> = code.split('-').collect();
    assert_eq!(groups.len(), 3);
    assert!(groups.iter().all(|group| group.len() == 4
        && group
            .chars()
            .all(|c| "0123456789ABCDEFGHJKMNPQRSTVWXYZ".contains(c))));
    assert_ne!(elevated_enrollment_code(&[0; 32]).unwrap(), code);
    assert!(elevated_enrollment_code(&[0; 8]).is_err());
}
