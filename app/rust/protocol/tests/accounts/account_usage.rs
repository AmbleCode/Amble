use amble_protocol::generated::account_usage::ACCOUNT_USAGE_SCHEMA;
use serde_json::{json, Value};

use crate::{accepts, rejects};

fn available(id: &str, period: &str, limit: u32) -> Value {
    json!({
        "id": id,
        "state": "available",
        "used": 1,
        "limit": limit,
        "remaining": limit - 1,
        "period": period,
        "resetAt": "2026-12-01T00:00:00.000Z",
    })
}

fn base() -> Vec<Value> {
    vec![
        available("relay", "utc-month", 100),
        available("relay-requests", "utc-month", 100),
        available("video", "utc-month", 100),
        available("voice", "utc-day", 100),
    ]
}

fn ai_meter() -> Value {
    available("ai", "paid-term", 100)
}

fn report(tier: &str, meters: Vec<Value>) -> Value {
    json!({
        "userId": "00000000-0000-4000-8000-000000000001",
        "fetchedAt": "2026-11-17T00:00:00.000Z",
        "tier": tier,
        "meters": meters,
    })
}

#[test]
fn an_old_host_reply_with_the_ai_meter_and_ai_tier_still_parses() {
    let mut meters = base();
    meters.push(ai_meter());
    accepts(&ACCOUNT_USAGE_SCHEMA, report("ai", meters));
}

#[test]
fn a_new_host_reply_without_the_ai_meter_parses() {
    accepts(&ACCOUNT_USAGE_SCHEMA, report("pro", base()));
}

#[test]
fn accepts_tier() {
    for tier in ["free", "premium", "ai", "pro", "business", "enterprise"] {
        accepts(&ACCOUNT_USAGE_SCHEMA, report(tier, base()));
    }
}

#[test]
fn still_requires_the_four_remaining_meters() {
    rejects(&ACCOUNT_USAGE_SCHEMA, report("pro", base()[1..].to_vec()));
    let mut meters = base()[..3].to_vec();
    meters.push(ai_meter());
    rejects(&ACCOUNT_USAGE_SCHEMA, report("pro", meters));
}

#[test]
fn rejects_an_unknown_tier() {
    rejects(&ACCOUNT_USAGE_SCHEMA, report("platinum", base()));
}
