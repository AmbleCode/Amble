use amble_protocol::generated::paseo_config_schema::*;
use serde_json::{json, Value};

use crate::{accepts, rejects};

fn parse(value: Value) -> Value {
    accepts(&PASEO_CONFIG_SCHEMA, value)
}

fn raw(value: Value) -> Value {
    accepts(&PASEO_CONFIG_RAW_SCHEMA, value)
}

#[test]
fn preserves_raw_auth_drafts_and_existing_preview_behavior_when_auth_setup_is_invalid() {
    let config = json!({
        "scripts": { "web": { "type": "service", "command": "npm run dev" } },
        "preview": {
            "backendMode": "per-client",
            "authentication": { "version": 1, "providers": "unfinished" },
        },
    });
    assert_eq!(raw(config.clone()), config);
    let normalized = parse(config.clone());
    assert_eq!(normalized["scripts"], config["scripts"]);
    assert_eq!(normalized["preview"]["backendMode"], "per-client");
    assert!(normalized["preview"].get("authentication").is_none());
}

#[test]
fn parses_an_empty_config_without_metadata_generation() {
    let parsed = parse(json!({}));
    assert_eq!(parsed, json!({}));
    assert!(parsed.get("metadataGeneration").is_none());
}

#[test]
fn parses_old_style_worktree_and_scripts_config_unchanged() {
    let scripts = json!({ "dev": { "type": "service", "command": "npm run dev", "port": 5173 } });
    assert_eq!(
        parse(json!({
            "worktree": { "setup": "npm install", "teardown": ["npm run clean"] },
            "scripts": scripts,
        })),
        json!({
            "worktree": { "setup": ["npm install"], "teardown": ["npm run clean"] },
            "scripts": scripts,
        })
    );
}

#[test]
fn parses_service_port_allocation() {
    let ports = json!({ "range": "3000-4000", "portScript": "/usr/bin/portmake" });
    assert_eq!(
        parse(json!({ "worktree": { "servicePorts": ports } })),
        json!({ "worktree": { "setup": [], "teardown": [], "servicePorts": ports } })
    );
}

#[test]
fn defaults_the_preview_backend_mode_to_shared_and_reads_an_explicit_per_client_mode() {
    assert_eq!(
        parse(json!({ "preview": {} })),
        json!({ "preview": { "backendMode": "shared" } })
    );
    assert_eq!(
        parse(json!({ "preview": { "backendMode": "per-client" } })),
        json!({ "preview": { "backendMode": "per-client" } })
    );
}

#[test]
fn rejects_an_unknown_preview_backend_mode() {
    rejects(
        &PASEO_CONFIG_RAW_SCHEMA,
        json!({ "preview": { "backendMode": "isolated" } }),
    );
}

#[test]
fn rejects_invalid_service_port_ranges() {
    // Validation reports the failing rule, not zod's message, so this checks the refusal.
    rejects(
        &PASEO_CONFIG_RAW_SCHEMA,
        json!({ "worktree": { "servicePorts": { "range": "4000-3000" } } }),
    );
}

#[test]
fn normalizes_partial_worktree_lifecycle_config_without_dropping_present_commands() {
    assert_eq!(
        parse(json!({ "worktree": { "setup": "echo \"setup ran\" > setup.log" } })),
        json!({ "worktree": { "setup": ["echo \"setup ran\" > setup.log"], "teardown": [] } })
    );
    assert_eq!(
        parse(json!({ "worktree": { "teardown": ["npm run clean"] } })),
        json!({ "worktree": { "setup": [], "teardown": ["npm run clean"] } })
    );
}

#[test]
fn parses_all_metadata_generation_instruction_entries() {
    let config = json!({
        "metadataGeneration": {
            "title": { "instructions": "Keep titles to a few words." },
            "branchName": { "instructions": "Prefix branches with feat/." },
            "commitMessage": { "instructions": "Use imperative mood." },
            "pullRequest": { "instructions": "Include risk notes." },
        },
    });
    assert_eq!(parse(config.clone()), config);
}

#[test]
fn parses_partial_metadata_generation_instructions_with_missing_entries_undefined() {
    let parsed = parse(json!({
        "metadataGeneration": { "branchName": { "instructions": "Keep it short." } },
    }));
    let generation = &parsed["metadataGeneration"];
    assert_eq!(
        *generation,
        json!({ "branchName": { "instructions": "Keep it short." } })
    );
    assert!(generation.get("commitMessage").is_none());
    assert!(generation.get("pullRequest").is_none());
}

#[test]
fn preserves_legacy_agent_title_metadata_instructions_as_passthrough() {
    let config = json!({
        "metadataGeneration": { "agentTitle": { "instructions": "Use concise titles." } },
    });
    assert_eq!(parse(config.clone()), config);
}

#[test]
fn passes_through_unknown_metadata_generation_fields() {
    let config = json!({ "metadataGeneration": { "futureField": 42 } });
    assert_eq!(parse(config.clone()), config);
}

#[test]
fn passes_through_unknown_metadata_generator_entry_fields() {
    let config = json!({
        "metadataGeneration": {
            "branchName": { "instructions": "Use concise titles.", "model": "haiku" },
        },
    });
    assert_eq!(parse(config.clone()), config);
}

#[test]
fn falls_back_to_an_empty_metadata_generator_entry_when_instructions_has_an_invalid_type() {
    assert_eq!(
        parse(json!({ "metadataGeneration": { "branchName": { "instructions": 42 } } })),
        json!({ "metadataGeneration": { "branchName": {} } })
    );
}

#[test]
fn raw_schema_preserves_old_style_config_while_accepting_legacy_agent_title() {
    let config = json!({
        "worktree": { "setup": "npm install", "teardown": ["npm run clean"] },
        "scripts": { "dev": { "type": "service", "command": "npm run dev" } },
        "metadataGeneration": {
            "agentTitle": { "instructions": "Use concise titles." },
            "branchName": { "instructions": "Use concise branches." },
        },
    });
    assert_eq!(raw(config.clone()), config);
}

#[test]
fn raw_schema_falls_back_to_an_empty_metadata_generator_entry_when_instructions_has_an_invalid_type(
) {
    assert_eq!(
        raw(json!({ "metadataGeneration": { "branchName": { "instructions": 42 } } })),
        json!({ "metadataGeneration": { "branchName": {} } })
    );
}
