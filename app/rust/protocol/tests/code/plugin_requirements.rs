//! `src/plugin-requirements.test.ts`. The `describe.each` cases run for both runtimes.

use amble_protocol::logic::code::plugin_requirements::{
    assert_plugin_compatibility, compatible_plugin_catalog, validate_plugin_requirements,
    PluginCompatibility, PluginRuntime,
};
use serde_json::{json, Value};

const RUNTIMES: [PluginRuntime; 2] = [PluginRuntime::Daemon, PluginRuntime::App];

fn assert_compatible(
    id: &str,
    requirements: Option<&Value>,
    version: Option<&str>,
    runtime: PluginRuntime,
    product_version: Option<&str>,
    capabilities: &[&str],
) -> Result<(), String> {
    assert_plugin_compatibility(&PluginCompatibility {
        id,
        requirements,
        version,
        runtime,
        product_version,
        capabilities,
    })
}

fn check(
    requirements: Option<&Value>,
    version: Option<&str>,
    runtime: PluginRuntime,
) -> Result<(), String> {
    assert_compatible("test", requirements, version, runtime, None, &[])
}

fn message(result: Result<(), String>) -> String {
    result.expect_err("expected an error")
}

fn assert_message(result: Result<(), String>, part: &str) {
    let message = message(result);
    assert!(message.contains(part), "{message:?} lacks {part:?}");
}

/// TS: provides topic help for rejected runtime %s
#[test]
fn rejected_runtimes_point_at_help() {
    let requirements = json!({ "paseo": ">=0.9.0" });
    for runtime in RUNTIMES {
        for version in [None, Some("0.7.2"), Some("0.8.0")] {
            assert_message(
                check(Some(&requirements), version, runtime),
                "https://www.amblecode.com/docs/troubleshooting.html#plugin-compatibility",
            );
        }
    }
}

/// TS: rejects legacy manifests on the first breaking release with migration instructions
#[test]
fn legacy_manifests_get_migration_instructions() {
    for runtime in RUNTIMES {
        let message = message(assert_compatible(
            "legacy",
            None,
            Some("0.8.0"),
            runtime,
            None,
            &[],
        ));
        // /legacy.*<0\.8\.0.*0\.8\.0.*declare a compatible requirements\.paseo range/
        let mut rest = message.as_str();
        for part in [
            "legacy",
            "<0.8.0",
            "0.8.0",
            "declare a compatible requirements.paseo range",
        ] {
            let at = rest
                .find(part)
                .unwrap_or_else(|| panic!("{message:?} lacks {part:?}"));
            rest = &rest[at + part.len()..];
        }
    }
}

/// TS: accepts %s on %s
#[test]
fn accepts_versions_in_range() {
    for runtime in RUNTIMES {
        for (paseo, version) in [
            (None, "0.7.2"),
            (Some(">=0.8.0"), "0.8.0"),
            (Some(">=0.8.0"), "0.8.0-beta.1"),
            (Some(">=0.8.0"), "1.0.0"),
            (Some("^0.8.0"), "0.8.4"),
            (Some(">=0.8.0-beta.1"), "0.8.0-beta.2"),
            (Some(">=0.8.0-beta.1"), "0.8.0-beta.1"),
            (Some(">=0.8.0-beta.1"), "0.8.0"),
            (Some("^0.8.0 || ^0.9.0"), "0.9.2+build.42"),
        ] {
            let requirements = paseo.map(|range| json!({ "paseo": range }));
            assert_eq!(
                check(requirements.as_ref(), Some(version), runtime),
                Ok(()),
                "{paseo:?} on {version}"
            );
        }
    }
}

/// TS: rejects %s on %s
#[test]
fn rejects_versions_out_of_range() {
    for runtime in RUNTIMES {
        for (paseo, version) in [
            (None, "0.8.0-beta.1"),
            (None, "0.9.0"),
            (Some(">=0.8.0"), "0.7.2"),
            (Some("^0.8.0"), "0.9.0"),
            (Some("<0.8.0"), "0.8.0-beta.1"),
        ] {
            let requirements = paseo.map(|range| json!({ "paseo": range }));
            assert_message(
                check(requirements.as_ref(), Some(version), runtime),
                &format!("Your {} is {version}", runtime.name()),
            );
        }
    }
}

/// TS: rejects malformed range %s
#[test]
fn rejects_malformed_ranges() {
    for _ in RUNTIMES {
        for paseo in ["", "   ", "latest", ">=potato", "0.8.0 nonsense"] {
            assert_message(
                validate_plugin_requirements(Some(&json!({ "paseo": paseo }))),
                "Invalid requirements.paseo",
            );
        }
    }
}

/// TS: accepts requirements.amble as the Amble spelling of requirements.paseo
#[test]
fn accepts_the_amble_spelling() {
    let requirements = json!({ "amble": ">=0.11.2 <0.12.0" });
    for runtime in RUNTIMES {
        assert_eq!(check(Some(&requirements), Some("0.11.5"), runtime), Ok(()));
        assert_message(
            check(Some(&requirements), Some("0.16.1"), runtime),
            "requires runtime >=0.11.2 <0.12.0",
        );
    }
}

/// TS: prefers requirements.amble over requirements.paseo when both are present
#[test]
fn prefers_the_amble_range() {
    let requirements = json!({ "amble": ">=0.16.0", "paseo": "<0.9.0" });
    for runtime in RUNTIMES {
        assert_eq!(check(Some(&requirements), Some("0.16.1"), runtime), Ok(()));
    }
}

/// TS: rejects a requirements.amble value that is not a semver range
#[test]
fn rejects_an_amble_value_that_is_no_range() {
    for _ in RUNTIMES {
        assert_message(
            validate_plugin_requirements(Some(&json!({ "amble": "latest" }))),
            "Invalid requirements.amble",
        );
    }
}

/// TS: fails closed when the runtime version is %s
#[test]
fn unknown_runtime_versions_fail_closed() {
    let requirements = json!({ "paseo": "*" });
    for runtime in RUNTIMES {
        for version in [None, Some("unknown")] {
            assert_message(
                check(Some(&requirements), version, runtime),
                &format!("{} version is unknown", runtime.name()),
            );
        }
    }
}

/// TS: keeps SDK, product and capability checks independent
#[test]
fn sdk_product_and_capability_checks_are_independent() {
    let requirements = json!({
        "paseo": ">=0.11.0-beta.3", "lyre": ">=0.1.7 <0.2.0",
        "capabilities": ["teams-storage-v1"],
    });
    let base = |product: Option<&str>, capabilities: &[&str]| {
        assert_compatible(
            "amble-teams",
            Some(&requirements),
            Some("0.11.0-beta.3"),
            PluginRuntime::Daemon,
            product,
            capabilities,
        )
    };
    assert_eq!(base(Some("0.1.7"), &["teams-storage-v1"]), Ok(()));
    for product in [
        None,
        Some("0.1.6"),
        Some("0.1.7-beta.1"),
        Some("0.11.0-beta.3"),
    ] {
        assert_message(
            base(product, &["teams-storage-v1"]),
            "PLUGIN_PRODUCT_INCOMPATIBLE",
        );
    }
    assert_message(base(Some("0.1.7"), &[]), "PLUGIN_CAPABILITY_UNAVAILABLE");
    assert_message(
        validate_plugin_requirements(Some(&json!({ "lyre": "latest" }))),
        "PLUGIN_PRODUCT_REQUIREMENTS_INVALID",
    );
}

/// TS: accepts a prerelease product build inside the declared range
#[test]
fn accepts_a_prerelease_product_build_in_range() {
    let requirements = json!({ "paseo": ">=0.11.2 <0.12.0", "lyre": ">=0.1.9 <0.3.0" });
    let base = |product: &str| {
        assert_compatible(
            "video-editor",
            Some(&requirements),
            Some("0.11.2"),
            PluginRuntime::Daemon,
            Some(product),
            &[],
        )
    };
    for product in ["0.1.11-test", "0.2.0-test", "0.1.9"] {
        assert_eq!(base(product), Ok(()), "{product}");
    }
    for product in ["0.1.9-test", "0.1.8", "0.3.0", "0.3.0-test", "0.3.0-0"] {
        assert_message(base(product), "PLUGIN_PRODUCT_INCOMPATIBLE");
    }
}

fn filtered<'a>(
    catalog: &'a [Value],
    product: Option<&str>,
    capabilities: &[&str],
) -> Vec<&'a Value> {
    compatible_plugin_catalog(catalog, product, capabilities)
}

fn entry(id: &str, range: &str, capabilities: &[&str]) -> Value {
    json!({ "id": id, "requirements": { "lyre": range, "capabilities": capabilities } })
}

/// TS: withholds new extension code from old or unknown clients and preserves ordinary plugins
#[test]
fn old_or_unknown_clients_keep_ordinary_plugins_only() {
    let catalog = [
        json!({ "id": "ordinary" }),
        entry("teams", ">=0.1.7 <0.2.0", &["teams-storage-v1"]),
    ];
    let storage: &[&str] = &["teams-storage-v1"];
    assert_eq!(filtered(&catalog, Some("0.1.6"), storage), [&catalog[0]]);
    assert_eq!(filtered(&catalog, None, storage), [&catalog[0]]);
    assert_eq!(filtered(&catalog, Some("0.1.7"), &[]), [&catalog[0]]);
    assert_eq!(
        filtered(&catalog, Some("0.1.7"), storage),
        catalog.iter().collect::<Vec<_>>()
    );
}

/// TS: requires actual capabilities from same-product-version peers for v0.1.6 extensions
#[test]
fn same_version_peers_need_the_capabilities() {
    let catalog = [
        json!({ "id": "ordinary" }),
        entry("teams", ">=0.1.6 <0.2.0", &["teams-storage-v1"]),
        entry("context", ">=0.1.6 <0.2.0", &["context-links-v1"]),
    ];
    let both: &[&str] = &["teams-storage-v1", "context-links-v1"];
    assert_eq!(filtered(&catalog, Some("0.1.6"), &[]), [&catalog[0]]);
    assert_eq!(
        filtered(&catalog, Some("0.1.6"), &["teams-storage-v1"]),
        [&catalog[0], &catalog[1]]
    );
    assert_eq!(
        filtered(&catalog, Some("0.1.6"), both),
        catalog.iter().collect::<Vec<_>>()
    );
    assert_eq!(filtered(&catalog, Some("0.1.5"), both), [&catalog[0]]);
}

/// TS: does not infer People support from beta.100 Teams and Context support
#[test]
fn people_support_is_not_inferred() {
    let catalog = [entry(
        "amble-teams",
        ">=0.1.6 <0.2.0",
        &["teams-storage-v1", "teams-people-v1"],
    )];
    let people: &[&str] = &["teams-storage-v1", "teams-people-v1"];
    assert!(filtered(
        &catalog,
        Some("0.1.6"),
        &["teams-storage-v1", "context-links-v1"]
    )
    .is_empty());
    assert_eq!(filtered(&catalog, Some("0.1.6"), people), [&catalog[0]]);
    assert!(filtered(&catalog, Some("0.1.5"), people).is_empty());
}

fn app_requirements() -> Value {
    json!({ "paseo": ">=0.18.2", "app": ">=0.10.0" })
}

/// TS: is the range the app checks when both keys are set
#[test]
fn the_app_checks_its_own_range() {
    let requirements = app_requirements();
    let app = |version| check(Some(&requirements), Some(version), PluginRuntime::App);
    assert_eq!(app("0.10.0"), Ok(()));
    assert_message(
        app("0.9.0"),
        "Plugin \"test\" requires app runtime >=0.10.0. Your app is 0.9.0.",
    );
}

/// TS: is ignored by the daemon, which checks requirements.paseo
#[test]
fn the_daemon_ignores_the_app_range() {
    let requirements = app_requirements();
    let daemon = |version| check(Some(&requirements), Some(version), PluginRuntime::Daemon);
    assert_eq!(daemon("0.18.2"), Ok(()));
    assert_message(
        daemon("0.10.0"),
        "requires runtime >=0.18.2. Your daemon is 0.10.0.",
    );
}

/// TS: reports the Amble productVersion instead of the internal foundation version in runtime errors
#[test]
fn runtime_errors_name_the_product_version() {
    assert_message(
        assert_compatible(
            "video-editor",
            Some(&json!({ "paseo": ">=0.11.2 <0.12.0" })),
            Some("0.19.0-beta.1"),
            PluginRuntime::Daemon,
            Some("0.2.5"),
            &[],
        ),
        "Your daemon is 0.2.5.",
    );
}

/// TS: rejects a malformed range
#[test]
fn rejects_a_malformed_app_range() {
    assert_message(
        validate_plugin_requirements(Some(&json!({ "paseo": ">=0.8.0", "app": "latest" }))),
        "Invalid requirements.app",
    );
}
