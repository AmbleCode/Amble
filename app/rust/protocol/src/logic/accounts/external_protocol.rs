//! `external-protocol-policy.ts`: consent for links that open another application.
//!
//! The TypeScript policy queues promises; this one blocks the calling thread. Prompts are
//! shown one at a time and storage is read and written under one lock.

use std::collections::{BTreeSet, HashSet};
use std::sync::atomic::{AtomicU64, Ordering};
use std::sync::{Mutex, MutexGuard, PoisonError};

use serde_json::{json, Value};

use super::{classify_link, normalize_persisted_external_protocol, LinkClassification};
use crate::generated::external_protocol_policy::PERSISTED_EXTERNAL_PROTOCOLS_SCHEMA;

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct ExternalProtocolPromptRequest<C> {
    /// Lowercase protocol with its colon, such as `vscode:`.
    pub protocol: String,
    /// Full canonical destination URL.
    pub url: String,
    pub context: C,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct ExternalProtocolPromptResult {
    pub allowed: bool,
    pub always_allow: bool,
}

pub trait ExternalProtocolStorage {
    fn load(&self) -> Result<Vec<String>, String>;
    fn save(&self, protocols: &[String]) -> Result<(), String>;
}

fn normalized<'a>(entries: impl IntoIterator<Item = &'a str>) -> BTreeSet<String> {
    entries
        .into_iter()
        .filter_map(normalize_persisted_external_protocol)
        .collect()
}

/// Reads a saved allow list, dropping entries that may no longer be allowed.
pub fn parse_persisted_external_protocols(raw_json: &str) -> Result<Vec<String>, String> {
    let json: Value = serde_json::from_str(raw_json).map_err(|error| error.to_string())?;
    let parsed = PERSISTED_EXTERNAL_PROTOCOLS_SCHEMA
        .validate(&json)
        .map_err(|error| error.to_string())?;
    let entries = parsed["allowedProtocols"].as_array().into_iter().flatten();
    Ok(normalized(entries.filter_map(Value::as_str))
        .into_iter()
        .collect())
}

pub fn serialize_persisted_external_protocols(protocols: &[&str]) -> String {
    let payload = json!({
        "version": 1,
        "allowedProtocols": normalized(protocols.iter().copied()),
    });
    format!("{payload:#}\n")
}

fn lock<T>(mutex: &Mutex<T>) -> MutexGuard<'_, T> {
    mutex.lock().unwrap_or_else(PoisonError::into_inner)
}

type Prompter<'a, C> = Box<
    dyn Fn(ExternalProtocolPromptRequest<C>) -> Result<ExternalProtocolPromptResult, String>
        + Send
        + Sync
        + 'a,
>;

type ErrorReporter<'a> = Box<dyn Fn(&str) + Send + Sync + 'a>;

pub struct ExternalProtocolPolicy<'a, C, S> {
    storage: S,
    prompt: Prompter<'a, C>,
    on_storage_error: Option<ErrorReporter<'a>>,
    /// The loaded allow list; holding the lock is the storage queue.
    cache: Mutex<Option<BTreeSet<String>>>,
    prompt_queue: Mutex<()>,
    reset_generation: AtomicU64,
    in_flight: Mutex<HashSet<String>>,
}

impl<'a, C, S: ExternalProtocolStorage> ExternalProtocolPolicy<'a, C, S> {
    pub fn new(
        storage: S,
        prompt: impl Fn(ExternalProtocolPromptRequest<C>) -> Result<ExternalProtocolPromptResult, String>
            + Send
            + Sync
            + 'a,
    ) -> Self {
        Self {
            storage,
            prompt: Box::new(prompt),
            on_storage_error: None,
            cache: Mutex::new(None),
            prompt_queue: Mutex::new(()),
            reset_generation: AtomicU64::new(0),
            in_flight: Mutex::new(HashSet::new()),
        }
    }

    pub fn on_storage_error(mut self, report: impl Fn(&str) + Send + Sync + 'a) -> Self {
        self.on_storage_error = Some(Box::new(report));
        self
    }

    pub fn storage(&self) -> &S {
        &self.storage
    }

    fn report(&self, error: &str) {
        if let Some(report) = &self.on_storage_error {
            report(error);
        }
    }

    fn loaded<'c>(&self, cache: &'c mut Option<BTreeSet<String>>) -> &'c mut BTreeSet<String> {
        cache.get_or_insert_with(|| match self.storage.load() {
            Ok(entries) => normalized(entries.iter().map(String::as_str)),
            Err(error) => {
                self.report(&error);
                BTreeSet::new()
            }
        })
    }

    fn save(
        &self,
        cache: &mut Option<BTreeSet<String>>,
        allowed: BTreeSet<String>,
    ) -> Result<(), String> {
        let sorted: Vec<String> = allowed.iter().cloned().collect();
        self.storage
            .save(&sorted)
            .inspect_err(|error| self.report(error))?;
        *cache = Some(allowed);
        Ok(())
    }

    /// Whether the link may be opened, asking the person when needed.
    pub fn authorize(&self, raw_url: Option<&str>, context: C) -> bool {
        let (protocol, url) = match classify_link(raw_url) {
            LinkClassification::Web { .. } => return true,
            LinkClassification::ExternalProtocol { protocol, url } => (protocol, url),
            // Internal links are routed in the app, never authorized as external links.
            _ => return false,
        };
        // A busy lock means a load or save is in progress; the queued check below covers it.
        if let Ok(cache) = self.cache.try_lock() {
            if cache.as_ref().is_some_and(|set| set.contains(&protocol)) {
                return true;
            }
        }
        if !lock(&self.in_flight).insert(url.clone()) {
            return false;
        }
        let allowed = self.ask(protocol, url.clone(), context);
        lock(&self.in_flight).remove(&url);
        allowed
    }

    fn ask(&self, protocol: String, url: String, context: C) -> bool {
        let _turn = lock(&self.prompt_queue);
        if self.loaded(&mut lock(&self.cache)).contains(&protocol) {
            return true;
        }
        let generation = self.reset_generation.load(Ordering::SeqCst);
        let request = ExternalProtocolPromptRequest {
            protocol: protocol.clone(),
            url,
            context,
        };
        let Ok(result) = (self.prompt)(request) else {
            return false;
        };
        if !result.allowed {
            return false;
        }
        if result.always_allow {
            let mut cache = lock(&self.cache);
            if self.reset_generation.load(Ordering::SeqCst) == generation {
                let mut next = self.loaded(&mut cache).clone();
                if next.insert(protocol) {
                    // The person approved this open; the failure was already reported.
                    let _ = self.save(&mut cache, next);
                }
            }
        }
        true
    }

    pub fn list_allowed_protocols(&self) -> Vec<String> {
        self.loaded(&mut lock(&self.cache))
            .iter()
            .cloned()
            .collect()
    }

    pub fn reset_allowed_protocols(&self) -> Result<(), String> {
        self.reset_generation.fetch_add(1, Ordering::SeqCst);
        self.save(&mut lock(&self.cache), BTreeSet::new())
    }
}
