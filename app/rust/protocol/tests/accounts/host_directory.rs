use amble_protocol::generated::host_directory::*;
use serde_json::{json, Value};

use crate::{accepts, rejects, with};

const EXPIRES_AT: &str = "2026-09-12T20:00:00Z";
const USER: &str = "11111111-1111-4111-8111-111111111111";

fn context() -> Value {
    json!({
        "purpose": "local-host-owner-binding",
        "hostId": "host-1",
        "daemonPublicKeyB64": "A".repeat(43) + "=",
        "challenge": "a".repeat(64),
    })
}

fn offer() -> Value {
    json!({
        "serverId": "host-1",
        "daemonPublicKeyB64": "A".repeat(43) + "=",
        "relayEndpoint": "relay.example.test:443",
        "relayUseTls": true,
    })
}

fn registration() -> Value {
    json!({ "context": context(), "bindingProofHash": "b".repeat(64), "offer": offer() })
}

fn registration_with(offer: Value) -> Value {
    with(&registration(), json!({ "offer": offer }))
}

fn status(entries: Value) -> Value {
    json!({ "phase": "available", "userId": USER, "code": null, "entries": entries })
}

#[test]
fn directory_metadata_binds_exact_host_key_and_carries_no_permission_credential_or_caller_account()
{
    let registration = registration();
    let schema = &HOST_DIRECTORY_REGISTRATION_SCHEMA;
    assert_eq!(accepts(schema, registration.clone()), registration);
    for value in [
        with(&registration, json!({ "role": "owner" })),
        with(&registration, json!({ "userId": "caller" })),
        registration_with(with(&offer(), json!({ "credential": "private" }))),
        registration_with(with(&offer(), json!({ "serverId": "other" }))),
        registration_with(with(
            &offer(),
            json!({ "relayEndpoint": "https://user:pass@host/path" }),
        )),
    ] {
        rejects(schema, value);
    }
    rejects(
        &HOST_DIRECTORY_LOCAL_CONTEXT_SCHEMA,
        with(
            &registration,
            json!({ "expiresAt": EXPIRES_AT, "proofExpiresAt": "2026-09-12T19:59:59Z" }),
        ),
    );
}

#[test]
fn sealed_packets_are_bounded_canonical_bytes_and_encrypted_fields_are_exact() {
    let packet = json!({
        "challengeId": "c".repeat(64),
        "ephemeralPublicKeyB64": "A".repeat(43) + "=",
        "sealedB64": "A".repeat(56),
        "expiresAt": EXPIRES_AT,
    });
    assert_eq!(
        accepts(&HOST_DIRECTORY_CHALLENGE_SCHEMA, packet.clone()),
        packet
    );
    for change in [
        json!({ "sealedB64": "A".repeat(54) + "B=" }),
        json!({ "sealedB64": "A".repeat(4164) }),
        json!({ "sealedB64": "AAAA" }),
        json!({ "response": "d".repeat(64) }),
    ] {
        rejects(&HOST_DIRECTORY_CHALLENGE_SCHEMA, with(&packet, change));
    }
    let payload = json!({
        "purpose": "lyre.host-directory.register.v1",
        "context": context(),
        "bindingProofHash": "b".repeat(64),
        "offerDigest": "e".repeat(64),
        "userId": USER,
        "sessionId": "22222222-2222-4222-8222-222222222222",
        "challengeId": "c".repeat(64),
        "expiresAt": EXPIRES_AT,
        "response": "d".repeat(64),
    });
    assert_eq!(
        accepts(&HOST_DIRECTORY_SEALED_PAYLOAD_SCHEMA, payload.clone()),
        payload
    );
    for change in [
        json!({ "purpose": "owner.enroll" }),
        json!({ "accessToken": "private" }),
        json!({ "sessionId": "" }),
        json!({ "response": "d".repeat(63) }),
    ] {
        rejects(
            &HOST_DIRECTORY_SEALED_PAYLOAD_SCHEMA,
            with(&payload, change),
        );
    }
}

/// A display field must not be read as identity or let another value through either schema.
fn rejects_offer_field(field: &str, value: Value) {
    let bad = with(&offer(), json!({ (field): value }));
    rejects(
        &HOST_DIRECTORY_REGISTRATION_SCHEMA,
        registration_with(bad.clone()),
    );
    rejects(
        &HOST_DIRECTORY_STATUS_SCHEMA,
        status(json!([{ "offer": bad, "expiresAt": EXPIRES_AT }])),
    );
}

#[test]
fn the_offer_hostname_is_an_optional_display_field_and_older_payloads_still_parse() {
    let schema = &HOST_DIRECTORY_REGISTRATION_SCHEMA;
    assert_eq!(accepts(schema, registration()), registration());
    let named = with(&offer(), json!({ "hostname": "WORKSTN-7K2Q9D4" }));
    assert_eq!(
        accepts(schema, registration_with(named.clone())),
        registration_with(named.clone())
    );
    let listed = status(json!([{ "offer": named, "expiresAt": EXPIRES_AT }]));
    assert_eq!(
        accepts(&HOST_DIRECTORY_STATUS_SCHEMA, listed.clone()),
        listed
    );
    for hostname in [
        json!(""),
        json!("bad\u{0}name"),
        json!("x".repeat(81)),
        json!(42),
    ] {
        rejects_offer_field("hostname", hostname);
    }
    rejects(
        schema,
        registration_with(with(
            &offer(),
            json!({ "hostname": "PC", "credential": "private" }),
        )),
    );
}

#[test]
fn the_offer_platform_is_an_optional_closed_set_display_field_and_older_payloads_still_parse() {
    let schema = &HOST_DIRECTORY_REGISTRATION_SCHEMA;
    assert_eq!(accepts(schema, registration()), registration());
    for platform in ["macos", "windows", "linux"] {
        let labelled = registration_with(with(&offer(), json!({ "platform": platform })));
        assert_eq!(accepts(schema, labelled.clone()), labelled);
    }
    let labelled = with(&offer(), json!({ "platform": "macos" }));
    let listed = status(json!([{ "offer": labelled, "expiresAt": EXPIRES_AT }]));
    assert_eq!(
        accepts(&HOST_DIRECTORY_STATUS_SCHEMA, listed.clone()),
        listed
    );
    for platform in [
        json!("android"),
        json!("ios"),
        json!("freebsd"),
        json!("unknown"),
        json!("MACOS"),
        json!("mac"),
        json!(""),
        json!("x".repeat(81)),
        json!(42),
        json!(null),
        json!({}),
    ] {
        rejects_offer_field("platform", platform);
    }
    rejects(
        schema,
        registration_with(with(
            &offer(),
            json!({ "platform": "macos", "credential": "private" }),
        )),
    );
}

#[test]
fn directory_lists_cannot_duplicate_a_pinned_pair_or_add_authority() {
    let entry = json!({ "offer": offer(), "leaseId": "f".repeat(64), "expiresAt": EXPIRES_AT });
    let one = json!({ "entries": [entry] });
    assert_eq!(accepts(&HOST_DIRECTORY_ENTRIES_SCHEMA, one.clone()), one);
    for entries in [
        vec![entry.clone(), entry.clone()],
        vec![with(&entry, json!({ "permissions": ["workspace.write"] }))],
        vec![entry.clone(); 33],
    ] {
        rejects(
            &HOST_DIRECTORY_ENTRIES_SCHEMA,
            json!({ "entries": entries }),
        );
    }
}

#[test]
fn client_directory_requests_are_read_only_and_public_status_omits_lease_and_proof_material() {
    for action in ["status", "refresh"] {
        assert_eq!(
            accepts(
                &HOST_DIRECTORY_READ_REQUEST_SCHEMA,
                json!({ "action": action })
            ),
            json!({ "action": action })
        );
    }
    for input in [
        json!({ "action": "enroll" }),
        json!({ "action": "refresh", "userId": "caller" }),
        json!({ "action": "refresh", "accessToken": "private" }),
    ] {
        rejects(&HOST_DIRECTORY_READ_REQUEST_SCHEMA, input);
    }
    let entry = json!({ "offer": offer(), "expiresAt": EXPIRES_AT });
    let listed = status(json!([entry]));
    assert_eq!(
        accepts(&HOST_DIRECTORY_STATUS_SCHEMA, listed.clone()),
        listed
    );
    let many: Vec<Value> = (0..33)
        .map(|i| {
            let offer = with(&offer(), json!({ "serverId": format!("host-{i}") }));
            json!({ "offer": offer, "expiresAt": EXPIRES_AT })
        })
        .collect();
    for change in [
        json!({ "accessToken": "private" }),
        json!({ "phase": "ready" }),
        json!({ "code": "ACCOUNT_AUTH_REQUIRED" }),
        json!({ "userId": null }),
        json!({ "phase": "signed-out" }),
        json!({ "entries": [with(&entry, json!({ "leaseId": "f".repeat(64) }))] }),
        json!({ "entries": [entry, entry] }),
        json!({ "entries": many }),
    ] {
        rejects(&HOST_DIRECTORY_STATUS_SCHEMA, with(&listed, change));
    }
}
