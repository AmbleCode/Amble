//! Rust counterparts of the TypeScript test files of the accounts domain. Each module is named after its file.

mod account_access;
mod account_deletion;
mod account_list_sync;
mod account_organizations;
mod account_teams;
mod account_usage;
mod amble_link_scheme;
mod amble_routing;
mod app_action_policy;
mod app_badge;
mod app_window_size;
mod automatic_key_selection;
mod background_processes;
mod branch_slug;
mod client_identity;
mod context_handoff;
mod credential_pool;
mod daemon_permissions;
mod dependency_alerts;
mod external_protocol_policy;
mod host_apps;
mod host_config;
mod host_directory;
mod host_settings;
mod host_target;
mod internal_link;
mod limit_policy;
mod link_classification;
mod lyre_wire_names;
mod managed_ai_screening;
mod model_lending;
mod model_retirement;
mod model_server_discovery;
mod no_paseo_service_hosts;
mod ntfy_notifications;
mod paseo_config_schema;
mod path_utils;
mod provider_keys;
mod provider_line_reader;
mod provider_snapshot_codec;
mod recovered_database;
mod safe_rewind;
mod safety_reporting;
mod server_info_cloud_computer;
mod shared_configuration;
mod shared_queue;
mod timeline_identity;
mod timeline_turn;
mod tunnels;
mod usage_report_compat;
mod usage_resets;
mod visible_text;

use amble_protocol::{Failure, Schema, Wire};
use serde_json::Value;

/// zod's `parse`: the normalised value, or a test failure.
fn accepts<T: Wire>(schema: &Schema<T>, input: Value) -> Value {
    match schema.validate(&input) {
        Ok(value) => value,
        Err(failure) => panic!("refused {input}: {failure:?}"),
    }
}

/// zod's `safeParse(..).success === false`. A rule that is not ported does not count.
fn rejects<T: Wire>(schema: &Schema<T>, input: Value) {
    match schema.validate(&input) {
        Err(Failure::Invalid(_)) => {}
        other => panic!("expected a refusal of {input}: {other:?}"),
    }
}

fn is_accepted<T: Wire>(schema: &Schema<T>, input: Value) -> bool {
    match schema.validate(&input) {
        Ok(_) => true,
        Err(Failure::Invalid(_)) => false,
        Err(failure) => panic!("{failure:?}"),
    }
}

/// `{ ...base, ...extra }`.
fn with(base: &Value, extra: Value) -> Value {
    let mut out = base.as_object().expect("object").clone();
    out.extend(extra.as_object().expect("object").clone());
    Value::Object(out)
}

fn without(base: &Value, key: &str) -> Value {
    let mut out = base.as_object().expect("object").clone();
    out.remove(key);
    Value::Object(out)
}

/// The TypeScript modules `owner` and `other` export one schema object under `name`: here
/// `owner` declares it and `other` declares no second one.
fn assert_same_schema(owner: &str, other: &str, name: &str) {
    let source = |module: &str| {
        let path = format!("{}/src/generated/{module}.rs", env!("CARGO_MANIFEST_DIR"));
        std::fs::read_to_string(path).expect("generated module")
    };
    let declaration = format!("pub const {name}:");
    assert!(source(owner).contains(&declaration) != source(other).contains(&declaration));
}

/// vitest's `toMatchObject`.
fn assert_matches(actual: &Value, expected: &Value) {
    match (actual, expected) {
        (Value::Object(actual), Value::Object(expected)) => {
            for (key, value) in expected {
                assert_matches(actual.get(key).unwrap_or(&Value::Null), value);
            }
        }
        (Value::Array(actual), Value::Array(expected)) => {
            assert_eq!(actual.len(), expected.len());
            actual
                .iter()
                .zip(expected)
                .for_each(|(a, e)| assert_matches(a, e));
        }
        _ => assert_eq!(actual, expected),
    }
}
