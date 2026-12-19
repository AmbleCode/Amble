//! `src/plugin-requirements.ts`: whether a plugin may run on this host.
//!
//! `requirements` is the wire object of `PluginRequirementsSchema`; errors carry TypeScript's
//! messages.

use serde_json::Value;

use super::js::trim;
use super::semver::{satisfies, Range, Version};

const HELP: &str = "Help: https://www.amblecode.com/docs/troubleshooting.html#plugin-compatibility";

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum PluginRuntime {
    Daemon,
    App,
}

impl PluginRuntime {
    pub fn name(self) -> &'static str {
        match self {
            Self::Daemon => "daemon",
            Self::App => "app",
        }
    }
}

#[derive(Debug, Clone, Copy)]
pub struct PluginCompatibility<'a> {
    pub id: &'a str,
    pub requirements: Option<&'a Value>,
    pub version: Option<&'a str>,
    pub runtime: PluginRuntime,
    pub product_version: Option<&'a str>,
    pub capabilities: &'a [&'a str],
}

fn range_of<'a>(requirements: Option<&'a Value>, key: &str) -> Option<&'a str> {
    requirements?[key].as_str()
}

fn is_range(range: &str) -> bool {
    !trim(range).is_empty() && Range::parse(range, false).is_some()
}

pub fn validate_plugin_requirements(requirements: Option<&Value>) -> Result<(), String> {
    if range_of(requirements, "lyre").is_some_and(|range| !is_range(range)) {
        return Err(
            "PLUGIN_PRODUCT_REQUIREMENTS_INVALID: requirements.lyre must be an npm semver range."
                .to_owned(),
        );
    }
    for key in ["paseo", "amble", "app"] {
        if let Some(range) = range_of(requirements, key).filter(|range| !is_range(range)) {
            let quoted = Value::from(range);
            return Err(format!(
                "Invalid requirements.{key}: {quoted}. Use an npm semver range such as \">=0.8.0\". {HELP}"
            ));
        }
    }
    Ok(())
}

pub fn assert_plugin_compatibility(input: &PluginCompatibility<'_>) -> Result<(), String> {
    validate_plugin_requirements(input.requirements)?;
    assert_plugin_product_compatibility(
        input.id,
        input.requirements,
        input.product_version,
        input.capabilities,
    )?;
    // `requirements.app` splits the requirements: `paseo` then applies to the daemon only.
    let app_range = match input.runtime {
        PluginRuntime::App => range_of(input.requirements, "app"),
        PluginRuntime::Daemon => None,
    };
    let declared = app_range
        .or_else(|| range_of(input.requirements, "amble"))
        .or_else(|| range_of(input.requirements, "paseo"));
    let range = declared.unwrap_or("<0.8.0");
    let (id, runtime) = (input.id, input.runtime.name());
    let Some(version) = input.version.and_then(Version::parse) else {
        return Err(format!(
            "Cannot check plugin \"{id}\" requirements: {runtime} version is unknown. Update the {runtime}. {HELP}"
        ));
    };
    if satisfies(&version, range, false) || satisfies(&version.stable_core(), range, false) {
        return Ok(());
    }
    let action = if declared.is_none() {
        "This plugin has no requirements.paseo and targets the foundation before 0.8. Ask its author to migrate it and declare a compatible requirements.paseo range.".to_owned()
    } else {
        format!("Use a compatible plugin version or update the {runtime}.")
    };
    let display = input
        .product_version
        .map(trim)
        .filter(|version| !version.is_empty())
        .or(input.version)
        .unwrap_or_default();
    let kind = if app_range.is_none() {
        "runtime"
    } else {
        "app runtime"
    };
    Err(format!(
        "Plugin \"{id}\" requires {kind} {range}. Your {runtime} is {display}. {action} {HELP}"
    ))
}

/// A prerelease must match the range as written or have a stable core inside it.
fn product_in_range(version: &str, range: &str) -> bool {
    let Some(parsed) = Version::parse(version) else {
        return false;
    };
    satisfies(&parsed, range, false)
        || (satisfies(&parsed, range, true) && satisfies(&parsed.stable_core(), range, false))
}

/// Product gates never use the foundation's stable-core prerelease fallback.
pub fn assert_plugin_product_compatibility(
    id: &str,
    requirements: Option<&Value>,
    product_version: Option<&str>,
    capabilities: &[&str],
) -> Result<(), String> {
    if let Some(range) = range_of(requirements, "lyre") {
        if !product_version.is_some_and(|version| product_in_range(version, range)) {
            return Err(format!(
                "PLUGIN_PRODUCT_INCOMPATIBLE: Plugin \"{id}\" requires Amble {range}."
            ));
        }
    }
    let required = requirements.and_then(|all| all["capabilities"].as_array());
    let missing = required.is_some_and(|required| {
        required.iter().any(|capability| {
            !capability
                .as_str()
                .is_some_and(|capability| capabilities.contains(&capability))
        })
    });
    if missing {
        return Err(format!(
            "PLUGIN_CAPABILITY_UNAVAILABLE: Plugin \"{id}\" requires unsupported host capabilities."
        ));
    }
    Ok(())
}

/// The catalog entries (`{ id, requirements? }`) whose product gates this host passes.
pub fn compatible_plugin_catalog<'a>(
    catalog: &'a [Value],
    product_version: Option<&str>,
    capabilities: &[&str],
) -> Vec<&'a Value> {
    catalog
        .iter()
        .filter(|entry| {
            assert_plugin_product_compatibility(
                entry["id"].as_str().unwrap_or_default(),
                entry.get("requirements"),
                product_version,
                capabilities,
            )
            .is_ok()
        })
        .collect()
}
