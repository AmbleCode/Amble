use std::convert::Infallible;

use amble_relay_pairing::client_identity::*;
use serde_json::{json, Map, Value};

const CHALLENGE: &str = "AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA=";

fn challenge_for(public_key: &str, authority: &str) -> Value {
    json!({
        "type": "lyre.identity.challenge",
        "operation": "owner.enroll",
        "authorityDigest": identity_authority_digest(authority),
        "publicKey": public_key,
        "host": "host",
        "challenge": CHALLENGE,
    })
}

fn object(value: Value) -> Map<String, Value> {
    value.as_object().unwrap().clone()
}

/// Answers the challenge request with `challenge`, then everything with `result`.
async fn perform(
    identity: &SigningIdentity,
    operation: &str,
    authority: &str,
    input: Value,
    options: IdentityOptions,
    challenge: Value,
    result: Value,
) -> Result<Value, IdentityError<Infallible>> {
    let mut calls = 0;
    perform_identity_operation(
        |_| {
            calls += 1;
            let reply = if calls == 1 { &challenge } else { &result };
            std::future::ready(Ok::<_, Infallible>(reply.clone()))
        },
        identity,
        "host",
        operation,
        authority,
        object(input),
        options,
    )
    .await
}

async fn enroll(
    identity: &SigningIdentity,
    result: Value,
) -> Result<Value, IdentityError<Infallible>> {
    perform(
        identity,
        "owner.enroll",
        "123456",
        json!({ "type": "lyre.owner.enroll", "code": "123456" }),
        IdentityOptions::default(),
        challenge_for(&identity.public_key, "123456"),
        result,
    )
    .await
}

#[tokio::test]
async fn a_bounded_identity_denial_is_thrown_with_the_host_verdict() {
    let identity = create_signing_identity();
    let denial = json!({ "type": "lyre.identity.denied", "code": "OWNER_INVITATION_DENIED" });
    let error = enroll(&identity, denial).await.unwrap_err();
    assert_eq!(error.to_string(), "OWNER_INVITATION_DENIED");
}

#[tokio::test]
async fn a_denied_envelope_with_an_unrecognised_code_fails_closed() {
    let identity = create_signing_identity();
    let denial = json!({ "type": "lyre.identity.denied", "code": "not-bounded" });
    let error = enroll(&identity, denial).await.unwrap_err();
    assert_eq!(error.to_string(), "OWNER_ADMISSION_DENIED");
}

#[tokio::test]
async fn a_valid_enrollment_result_still_resolves() {
    let identity = create_signing_identity();
    let result = json!({
        "principalId": "principal",
        "label": "Desktop",
        "permissions": ["daemon.read"],
        "credential": "credential",
    });
    assert_eq!(enroll(&identity, result.clone()).await, Ok(result));
}

#[tokio::test]
async fn a_link_operation_accepts_a_non_linked_result_only_when_told_to_expect_it() {
    let identity = create_signing_identity();
    let associated = json!({ "type": "lyre.preview.associated", "appId": "app" });
    let link = |expect_linked| {
        let mut challenge = challenge_for(&identity.public_key, "credential");
        challenge["operation"] = json!("preview.link");
        perform(
            &identity,
            "preview.link",
            "credential",
            json!({ "type": "lyre.preview.associate" }),
            IdentityOptions { expect_linked },
            challenge,
            associated.clone(),
        )
    };
    let error = link(true).await.unwrap_err();
    assert_eq!(error.to_string(), "PAIRING_IDENTITY_DENIED");
    assert_eq!(link(false).await, Ok(associated.clone()));
}

// Beyond the TypeScript suite.

fn vectors() -> Value {
    serde_json::from_str(include_str!("../testdata/ts-vectors.json")).unwrap()
}

fn context(value: &Value) -> IdentityContext {
    serde_json::from_value(value.clone()).unwrap()
}

#[test]
fn matches_vectors_generated_by_the_typescript_implementation() {
    let vectors = vectors();
    let identities = vectors["identities"].as_array().unwrap();
    assert_eq!(identities.len(), 4);
    for vector in identities {
        let seed = vector["seed"].as_str().unwrap();
        let context = context(&vector["context"]);
        let signature = vector["signature"].as_str().unwrap();
        let identity = identity_from_seed(seed).unwrap();
        assert_eq!(identity.public_key, context.public_key);
        assert_eq!(
            identity_authority_digest(vector["authority"].as_str().unwrap()),
            context.authority_digest
        );
        assert_eq!(sign_client_identity(seed, &context).unwrap(), signature);
        assert!(verify_client_identity(&context, signature));
        assert_eq!(
            verify_client_identity(&context, vector["malleable"].as_str().unwrap()),
            vector["malleableAccepted"].as_bool().unwrap()
        );
        let mut changed = context.clone();
        changed.host.push('x');
        assert!(!verify_client_identity(&changed, signature));
    }
}

#[test]
fn gives_the_tweetnacl_verdict_on_degenerate_keys_and_signatures() {
    for vector in vectors()["edges"].as_array().unwrap() {
        let signature = vector["signature"].as_str().unwrap();
        assert_eq!(
            verify_client_identity(&context(&vector["context"]), signature),
            vector["accepted"].as_bool().unwrap(),
            "{vector}"
        );
    }
}

#[test]
fn rejects_non_canonical_base64_and_foreign_keys() {
    let trailing_bits = format!("{}B=", "A".repeat(42));
    for seed in ["", "AAAA", &CHALLENGE[..43], trailing_bits.as_str()] {
        assert_eq!(identity_from_seed(seed), Err(IdentityError::Denied));
    }
    let identity = create_signing_identity();
    let other = create_signing_identity();
    let foreign = context(&challenge_for(&other.public_key, "a"));
    assert_eq!(
        sign_client_identity(&identity.seed, &foreign),
        Err(IdentityError::Denied)
    );
    assert!(!verify_client_identity(&foreign, "not a signature"));
    assert!(!format!("{identity:?}").contains(&identity.seed));
}

#[tokio::test]
async fn refuses_a_challenge_that_is_not_the_one_asked_for() {
    let identity = create_signing_identity();
    let good = challenge_for(&identity.public_key, "a");
    let mut cases = vec![
        (Value::Null, "PAIRING_IDENTITY_REQUIRED"),
        (json!("text"), "PAIRING_IDENTITY_REQUIRED"),
        (json!([]), "PAIRING_IDENTITY_DENIED"),
        (
            json!({ "type": "lyre.identity.denied" }),
            "OWNER_ADMISSION_DENIED",
        ),
    ];
    for key in good.as_object().unwrap().keys() {
        let mut changed = good.clone();
        changed[key] = json!("other");
        cases.push((changed, "PAIRING_IDENTITY_DENIED"));
    }
    let mut extra = good.clone();
    extra["extra"] = json!(1);
    cases.push((extra, "PAIRING_IDENTITY_DENIED"));
    for (challenge, expected) in cases {
        let options = IdentityOptions::default();
        let error = perform(
            &identity,
            "owner.enroll",
            "a",
            json!({}),
            options,
            challenge,
            json!({}),
        )
        .await
        .unwrap_err();
        assert_eq!(error.to_string(), expected);
    }
}

#[tokio::test]
async fn sends_the_same_messages_as_the_typescript_implementation() {
    let identity = create_signing_identity();
    let challenge = challenge_for(&identity.public_key, "a");
    let mut sent = Vec::new();
    let result = perform_identity_operation(
        |message| {
            sent.push(message);
            let reply = if sent.len() == 1 {
                challenge.clone()
            } else {
                json!({ "linked": true })
            };
            std::future::ready(Ok::<_, Infallible>(reply))
        },
        &identity,
        "host",
        "owner.enroll",
        "a",
        object(json!({ "type": "lyre.owner.enroll" })),
        IdentityOptions::default(),
    )
    .await;
    assert_eq!(result, Ok(json!({ "linked": true })));
    assert_eq!(
        sent[0],
        json!({
            "type": "lyre.identity.challenge",
            "operation": "owner.enroll",
            "authorityDigest": identity_authority_digest("a"),
            "publicKey": identity.public_key,
        })
    );
    assert_eq!(sent[1]["type"], "lyre.owner.enroll");
    let signature = sent[1]["identity"]["signature"].as_str().unwrap();
    let mut signed = object(challenge.clone());
    signed.remove("type");
    assert!(verify_client_identity(
        &context(&Value::Object(signed)),
        signature
    ));
}
