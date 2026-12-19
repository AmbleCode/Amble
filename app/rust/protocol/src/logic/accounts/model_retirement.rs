//! `model-retirement.ts`, and the catalogue normalisation it relies on from `agent-types.ts`.
//! Catalogue models are the wire objects.

use std::borrow::Cow;
use std::collections::HashSet;

use serde_json::Value;

use super::{iso_millis, js_trim};

pub const LYRE_UPKEEP_MODEL_LABEL: &str = "lyre.upkeep.model";
const MAX_REPLACEMENT_HOPS: usize = 5;

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct ModelRetirement {
    /// The model that was asked for.
    pub from: String,
    /// What takes its place now; `None` when nothing usable does.
    pub to: Option<String>,
    pub retires_at: String,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct UpkeepModel {
    pub provider: String,
    pub model: String,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct ResolvedUpkeepModel {
    pub model: String,
    pub remapped_from: Option<String>,
}

/// Drops catalogue fields a provider sent in an unusable shape, and fills the default
/// thinking option. Borrows the input when nothing needs fixing.
pub fn normalize_agent_model_definition(model: &Value) -> Cow<'_, Value> {
    let mut next = model.clone();
    let Some(fields) = next.as_object_mut() else {
        return Cow::Borrowed(model);
    };
    if fields
        .get("costTier")
        .is_some_and(|tier| !matches!(tier.as_str(), Some("low" | "standard" | "high")))
    {
        fields.shift_remove("costTier");
    }
    if fields
        .get("retiresAt")
        .is_some_and(|at| at.as_str().and_then(iso_millis).is_none())
    {
        fields.shift_remove("retiresAt");
    }
    if let Some(replacement) = fields.get("replacement") {
        let target = js_trim(replacement.as_str().unwrap_or_default()).to_owned();
        if target.is_empty() || model["id"] == target.as_str() {
            fields.shift_remove("replacement");
        } else {
            fields.insert("replacement".into(), target.into());
        }
    }
    if fields
        .get("defaultThinkingOptionId")
        .is_none_or(Value::is_null)
    {
        let default = model["thinkingOptions"]
            .as_array()
            .and_then(|options| options.iter().find(|o| o["isDefault"] == true))
            .and_then(|option| option["id"].as_str())
            .filter(|id| !id.is_empty());
        if let Some(default) = default {
            fields.insert("defaultThinkingOptionId".into(), default.into());
        }
    }
    if next == *model {
        Cow::Borrowed(model)
    } else {
        Cow::Owned(next)
    }
}

fn find<'a>(models: &'a [Value], id: &str) -> Option<&'a Value> {
    models.iter().find(|model| {
        model["id"] == id
            || model["aliases"]
                .as_array()
                .is_some_and(|aliases| aliases.iter().any(|alias| alias == id))
    })
}

fn id_of(model: &Value) -> &str {
    model["id"].as_str().unwrap_or_default()
}

/// True once a model's retirement time has passed. A missing or unreadable time never retires it.
pub fn is_model_retired(model: &Value, now_millis: i64) -> bool {
    model["retiresAt"]
        .as_str()
        .and_then(iso_millis)
        .is_some_and(|at| at <= now_millis)
}

/// Where a saved model reference goes once its model retires. Follows `replacement` links and
/// stops at a model the catalogue does not list.
pub fn resolve_model_retirement(
    models: Option<&[Value]>,
    model_id: Option<&str>,
    now_millis: i64,
) -> Option<ModelRetirement> {
    let id = js_trim(model_id?);
    let models = models?;
    if id.is_empty() {
        return None;
    }
    let first = find(models, id).filter(|model| is_model_retired(model, now_millis))?;
    let retirement = |to: Option<&str>| ModelRetirement {
        from: id_of(first).to_owned(),
        to: to.map(str::to_owned),
        retires_at: first["retiresAt"].as_str().unwrap_or_default().to_owned(),
    };
    let mut seen = HashSet::from([id_of(first)]);
    let mut current = first;
    for _ in 0..MAX_REPLACEMENT_HOPS {
        let next = current["replacement"]
            .as_str()
            .filter(|id| !id.is_empty())
            .and_then(|id| find(models, id))
            .filter(|next| !seen.contains(id_of(next)) && next["isSelectable"] != false);
        let Some(next) = next else {
            break;
        };
        if !is_model_retired(next, now_millis) {
            return Some(retirement(Some(id_of(next))));
        }
        seen.insert(id_of(next));
        current = next;
    }
    Some(retirement(None))
}

/// `provider/model` from a Bot's upkeep label; `None` when unset or malformed.
pub fn parse_upkeep_model(value: Option<&str>) -> Option<UpkeepModel> {
    let text = js_trim(value?);
    if text.is_empty() || text.encode_utf16().count() > 300 {
        return None;
    }
    let (provider, model) = text.split_once('/')?;
    (!provider.is_empty() && !model.is_empty()).then(|| UpkeepModel {
        provider: provider.to_owned(),
        model: model.to_owned(),
    })
}

/// The model upkeep turns should use for a Bot running on `provider`, after any retirement
/// remap. Upkeep never moves to another provider.
pub fn resolve_upkeep_model(
    label: Option<&str>,
    provider: &str,
    models: Option<&[Value]>,
    now_millis: i64,
) -> Option<ResolvedUpkeepModel> {
    let parsed = parse_upkeep_model(label).filter(|parsed| parsed.provider == provider)?;
    match resolve_model_retirement(models, Some(&parsed.model), now_millis) {
        None => {
            if models.is_some_and(|models| find(models, &parsed.model).is_none()) {
                return None;
            }
            Some(ResolvedUpkeepModel {
                model: parsed.model,
                remapped_from: None,
            })
        }
        Some(retirement) => retirement.to.map(|model| ResolvedUpkeepModel {
            model,
            remapped_from: Some(retirement.from),
        }),
    }
}
