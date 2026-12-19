//! Counterpart of `image_consent` tests.

use amble_protocol::generated::image_consent::{
    IMAGE_DESTINATION_SCHEMA as DESTINATION, IMAGE_REVIEW_IMAGES_SCHEMA as IMAGES,
    IMAGE_REVIEW_PREPARE_REQUEST_SCHEMA as REQUEST, IMAGE_REVIEW_PROOF_SCHEMA as PROOF,
};
use amble_protocol::logic::devices::connect::image_consent::{
    image_review_content, IMAGE_REVIEW_NOTICE_VERSION,
};
use serde_json::{json, Value};

use crate::client_preview::{parsed, rejects, with};

fn image() -> Value {
    json!({ "sha256": "a".repeat(64), "byteSize": 10, "mimeType": "image/png" })
}

#[test]
fn review_preparation_is_strictly_metadata_only() {
    let request = json!({
        "type": "image_review_prepare_request",
        "requestId": "request",
        "agentId": "agent",
        "messageId": "attempt",
        "contentSha256": "b".repeat(64),
        "images": [image()],
        "noticeVersion": IMAGE_REVIEW_NOTICE_VERSION,
    });
    parsed(&REQUEST, &request);
    rejects(&REQUEST, &with(&request, json!({ "data": "pixels" })));
    let pixels = with(&image(), json!({ "data": "pixels" }));
    rejects(&REQUEST, &with(&request, json!({ "images": [pixels] })));
}

#[test]
fn rejects_invalid_per_image_size() {
    for byte_size in [json!(0), json!(-1), json!(6 * 1024 * 1024 + 1), json!(1.5)] {
        rejects(
            &IMAGES,
            &json!([with(&image(), json!({ "byteSize": byte_size }))]),
        );
    }
}

#[test]
fn enforces_the_aggregate_byte_bound_without_inventing_an_image_count_quota() {
    parsed(&IMAGES, &json!(vec![image(); 129]));
    let large = with(&image(), json!({ "byteSize": 6 * 1024 * 1024 }));
    rejects(&IMAGES, &json!(vec![large; 3]));
}

#[test]
fn requires_separate_true_confirmations_and_the_current_notice() {
    let proof = json!({
        "reviewId": "a55b41d4-5b9e-44d1-8f68-8d633ed94ad1",
        "noticeVersion": IMAGE_REVIEW_NOTICE_VERSION,
        "transferConfirmed": true,
        "externalServiceConfirmed": true,
    });
    parsed(&PROOF, &proof);
    rejects(
        &PROOF,
        &with(&proof, json!({ "externalServiceConfirmed": false })),
    );
    let mut unconfirmed = proof.clone();
    unconfirmed
        .as_object_mut()
        .unwrap()
        .remove("transferConfirmed");
    rejects(&PROOF, &unconfirmed);
    rejects(&PROOF, &with(&proof, json!({ "noticeVersion": "other" })));
}

#[test]
fn public_destination_cannot_carry_a_credential_path_or_query() {
    for origin in [
        "https://user:secret@example.com",
        "https://example.com/path",
        "https://example.com?key=secret",
        "file:///private",
        "https://example.com#secret",
    ] {
        rejects(
            &DESTINATION,
            &json!({
                "provider": "service",
                "model": "model",
                "origin": origin,
                "provenance": "runtime_reported",
            }),
        );
    }
}

#[test]
fn text_and_context_commitment_is_stable_across_key_order_and_distinguishes_changes() {
    let content = |attachments: Value| image_review_content("inspect", &attachments);
    assert_eq!(
        content(json!([{ "a": 1, "b": 2 }])),
        content(json!([{ "b": 2, "a": 1 }]))
    );
    assert_ne!(content(json!([{ "a": 1 }])), content(json!([{ "a": 2 }])));
}
