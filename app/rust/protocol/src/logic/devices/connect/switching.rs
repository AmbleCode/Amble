//! `connection-switching.ts`, with the pieces of `provider-switching.ts`,
//! `automatic-key-selection.ts` and `direct-key-sources.ts` it needs.

use serde_json::{Map, Value};

use super::direct_keys::DIRECT_KEY_SOURCES;

/// `AutomaticKeySelection`: source name to an array of provider ids.
pub type KeySelection = Map<String, Value>;

/// The `selection` argument, telling `null` (invalid metadata) from `undefined` (none saved).
#[derive(Debug, Clone, Copy)]
pub enum Selection<'a> {
    Missing,
    Invalid,
    Saved(&'a KeySelection),
}

#[derive(Debug, Clone, Default, PartialEq, Eq)]
pub struct Provider {
    pub id: String,
    pub direct_key_source: Option<String>,
    pub cli_account_source: Option<String>,
    pub cli_account_service: Option<String>,
}

impl Provider {
    fn account_source(&self) -> Option<&str> {
        self.cli_account_source.as_deref().filter(|s| !s.is_empty())
    }
}

fn requires_native_account_service(provider: &str) -> bool {
    matches!(provider, "pi" | "omp" | "opencode")
}

/// `/^[a-z0-9][a-z0-9._-]{0,99}$/`.
fn is_service_name(text: &str) -> bool {
    let alnum = |b: u8| b.is_ascii_lowercase() || b.is_ascii_digit();
    text.len() <= 100
        && text.bytes().next().is_some_and(alnum)
        && text.bytes().all(|b| alnum(b) || b"._-".contains(&b))
}

/// `providerSwitchingSource`.
pub fn provider_switching_source(provider: &Provider) -> Option<String> {
    let Some(source) = provider.account_source() else {
        return provider.direct_key_source.clone();
    };
    if !requires_native_account_service(source) {
        return Some(format!("cli:{source}"));
    }
    let service = provider.cli_account_service.as_deref()?;
    is_service_name(service).then(|| format!("cli:{source}:{service}"))
}

/// `connectionSwitchingSource`.
pub fn connection_switching_source(provider: &Provider) -> Option<String> {
    let legacy = provider_switching_source(provider).filter(|s| !s.is_empty())?;
    if provider.account_source().is_some() {
        return Some(format!("connections:{}", &legacy["cli:".len()..]));
    }
    let key = DIRECT_KEY_SOURCES
        .iter()
        .find(|(id, ..)| Some(*id) == provider.direct_key_source.as_deref());
    Some(match key {
        None => legacy,
        Some((_, agent, service)) if requires_native_account_service(agent) => {
            format!("connections:{agent}:{service}")
        }
        Some((_, agent, _)) => format!("connections:{agent}"),
    })
}

/// `activeConnectionSwitchingSource`.
pub fn active_connection_switching_source(
    provider: &Provider,
    selection: Selection,
) -> Option<String> {
    match (connection_switching_source(provider), selection) {
        (Some(combined), Selection::Saved(saved)) if saved.contains_key(&combined) => {
            Some(combined)
        }
        _ => provider_switching_source(provider),
    }
}

fn includes(ids: &Value, id: &str) -> bool {
    ids.as_array()
        .is_some_and(|ids| ids.iter().any(|entry| entry.as_str() == Some(id)))
}

fn select_automatic_keys<'a>(
    keys: &[&'a Provider],
    source: &str,
    selection: Selection,
) -> Vec<&'a Provider> {
    let ids = match selection {
        Selection::Invalid => return Vec::new(),
        Selection::Missing => None,
        Selection::Saved(saved) => saved.get(source),
    };
    keys.iter()
        .filter(|key| ids.is_none_or(|ids| includes(ids, &key.id)))
        .copied()
        .collect()
}

/// `selectConnectionSwitchingProviders`.
pub fn select_connection_switching_providers<'a>(
    providers: &'a [Provider],
    source: &str,
    selection: Selection,
    preferred_legacy_source: Option<&str>,
) -> Vec<&'a Provider> {
    if matches!(selection, Selection::Invalid) {
        return Vec::new();
    }
    let candidates: Vec<&Provider> = providers
        .iter()
        .filter(|p| connection_switching_source(p).as_deref() == Some(source))
        .collect();
    if matches!(selection, Selection::Saved(saved) if saved.contains_key(source)) {
        return select_automatic_keys(&candidates, source, selection);
    }
    let legacy = preferred_legacy_source.map(str::to_owned).or_else(|| {
        let account = candidates.iter().find(|p| p.account_source().is_some());
        provider_switching_source(account.or(candidates.first())?)
    });
    let Some(legacy) = legacy.filter(|s| !s.is_empty()) else {
        return Vec::new();
    };
    let pool: Vec<&Provider> = candidates
        .into_iter()
        .filter(|p| provider_switching_source(p).as_deref() == Some(&legacy))
        .collect();
    select_automatic_keys(&pool, &legacy, selection)
}

/// `withConnectionSwitchingSelection`; `None` stands for a missing or invalid selection.
pub fn with_connection_switching_selection(
    selection: Option<&KeySelection>,
    source: &str,
    ids: &Value,
) -> KeySelection {
    let mut next = selection.cloned().unwrap_or_default();
    next.insert(source.to_owned(), ids.clone());
    let Some(adapter) = source.strip_prefix("connections:") else {
        return next;
    };
    next.insert(format!("cli:{adapter}"), ids.clone());
    for (id, ..) in DIRECT_KEY_SOURCES {
        let provider = Provider {
            direct_key_source: Some((*id).to_owned()),
            ..Provider::default()
        };
        if connection_switching_source(&provider).as_deref() == Some(source) {
            next.insert((*id).to_owned(), ids.clone());
        }
    }
    next
}

/// `reconcileConnectionSwitchingSelection`.
pub fn reconcile_connection_switching_selection(
    previous: Option<&KeySelection>,
    next: &KeySelection,
    providers: &[Provider],
) -> KeySelection {
    let mut result = next.clone();
    let before = |key: &str| previous.and_then(|p| p.get(key));
    for (source, ids) in next
        .iter()
        .filter(|(source, _)| source.starts_with("connections:"))
    {
        if before(source) != Some(ids) {
            result = with_connection_switching_selection(Some(&result), source, ids);
            continue;
        }
        let candidates: Vec<(&Provider, String)> = providers
            .iter()
            .filter(|p| connection_switching_source(p).as_deref() == Some(source))
            .filter_map(|p| Some((p, provider_switching_source(p)?)))
            .collect();
        if candidates
            .iter()
            .all(|(_, legacy)| before(legacy) == next.get(legacy))
        {
            continue;
        }
        let included: Vec<Value> = candidates
            .iter()
            .filter(|(p, legacy)| includes(next.get(legacy).unwrap_or(ids), &p.id))
            .map(|(p, _)| Value::String(p.id.clone()))
            .collect();
        result = with_connection_switching_selection(Some(&result), source, &included.into());
    }
    result
}
