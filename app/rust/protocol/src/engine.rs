//! Runs the generated node table with zod 4's parsing rules. `None` stands for `undefined`.

use std::collections::{BTreeSet, HashMap};
use std::sync::OnceLock;

use fancy_regex::Regex;
use serde_json::{Map, Value};

use crate::generated::table::{HOOK_IDS, NODES, PATTERNS};
use crate::HookImpl;

/// Deeper than `serde_json` will parse; JavaScript would also run out of stack eventually.
const MAX_DEPTH: u32 = 512;
const MAX_SAFE_INTEGER: f64 = 9_007_199_254_740_991.0;

#[derive(Debug, Clone, PartialEq, Eq)]
pub enum Failure {
    /// TypeScript would reject this input too.
    Invalid(String),
    /// The answer depends on a hook that has no Rust port yet.
    Unported(&'static str),
}

impl std::fmt::Display for Failure {
    fn fmt(&self, formatter: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        match self {
            Self::Invalid(why) => formatter.write_str(why),
            Self::Unported(id) => write!(formatter, "rule not ported to Rust yet: {id}"),
        }
    }
}

impl std::error::Error for Failure {}

/// zod's `optin`: what a missing object key means to a schema.
#[derive(Clone, Copy, PartialEq, Eq)]
pub(crate) enum OptIn {
    Required,
    Optional,
    Defaulted,
}

pub(crate) struct Node {
    optin: OptIn,
    optout: bool,
    checks: &'static [Check],
    kind: Kind,
}

pub(crate) const fn n(optin: OptIn, optout: bool, checks: &'static [Check], kind: Kind) -> Node {
    Node {
        optin,
        optout,
        checks,
        kind,
    }
}

#[allow(dead_code)] // The table only uses the variants the TypeScript currently needs.
pub(crate) enum Check {
    MinLen(usize),
    MaxLen(usize),
    Len(usize),
    Gt(f64),
    Gte(f64),
    Lt(f64),
    Lte(f64),
    SafeInt,
    Trim,
    Url,
    StartsWith(&'static str),
    Regex(usize),
    Hook(usize),
}

pub(crate) enum Catchall {
    Strip,
    Strict,
    Extra(u32),
}

/// A literal value. `Undefined` stands for a missing value.
#[allow(dead_code)]
pub(crate) enum Scalar {
    Undefined,
    Null,
    Bool(bool),
    Num(f64),
    Str(&'static str),
}

#[allow(dead_code)]
pub(crate) enum Kind {
    String,
    Number,
    Boolean,
    Null,
    Undefined,
    Unknown,
    Never,
    Literal(&'static [Scalar]),
    Object(&'static [(&'static str, u32)], Catchall),
    Array(u32),
    Record {
        key: u32,
        value: u32,
        keys: Option<&'static [&'static str]>,
        partial: bool,
        loose: bool,
    },
    Union(&'static [u32]),
    Tagged(&'static str, &'static [(Scalar, u32)]),
    Intersection(u32, u32),
    Optional(u32),
    Nullable(u32),
    Default(u32, Option<&'static str>),
    Prefault(u32, Option<&'static str>),
    Catch(u32, Option<&'static str>),
    Pipe(u32, u32),
    Lazy(u32),
    /// A transform or unsupported construct: the hook is the whole schema.
    Hooked(usize),
    /// `z.custom`: the value passes through if the hook accepts it.
    Custom(usize),
}

type Parsed = Result<Option<Value>, Failure>;

pub(crate) fn parse(node: u32, input: &Value) -> Result<Value, Failure> {
    Ok(run(node, Some(input.clone()), 0)?.unwrap_or(Value::Null))
}

/// The hooks a schema can reach that have no port, whether or not an input would get there.
pub(crate) fn unported_hooks(node: u32) -> Vec<&'static str> {
    let mut seen = vec![false; NODES.len()];
    let mut stack = vec![node];
    let mut found = BTreeSet::new();
    while let Some(id) = stack.pop() {
        if std::mem::replace(&mut seen[id as usize], true) {
            continue;
        }
        let node = &NODES[id as usize];
        let mut used: Vec<usize> = node
            .checks
            .iter()
            .filter_map(|check| match check {
                Check::Hook(index) => Some(*index),
                _ => None,
            })
            .collect();
        match &node.kind {
            Kind::Object(fields, catchall) => {
                stack.extend(fields.iter().map(|(_, child)| *child));
                if let Catchall::Extra(child) = catchall {
                    stack.push(*child);
                }
            }
            Kind::Record { key, value, .. } => stack.extend([*key, *value]),
            Kind::Union(options) => stack.extend(options.iter().copied()),
            Kind::Tagged(_, tags) => stack.extend(tags.iter().map(|(_, child)| *child)),
            Kind::Intersection(a, b) | Kind::Pipe(a, b) => stack.extend([*a, *b]),
            Kind::Array(child)
            | Kind::Optional(child)
            | Kind::Nullable(child)
            | Kind::Default(child, _)
            | Kind::Prefault(child, _)
            | Kind::Catch(child, _)
            | Kind::Lazy(child) => stack.push(*child),
            Kind::Hooked(index) | Kind::Custom(index) => used.push(*index),
            _ => {}
        }
        found.extend(
            used.into_iter()
                .filter(|index| hook(*index).is_none())
                .map(|index| HOOK_IDS[index]),
        );
    }
    found.into_iter().collect()
}

fn invalid<T>(why: impl Into<String>) -> Result<T, Failure> {
    Err(Failure::Invalid(why.into()))
}

fn literal(text: &str) -> Value {
    serde_json::from_str(text).expect("generated default is JSON")
}

fn same_scalar(scalar: &Scalar, value: Option<&Value>) -> bool {
    match (scalar, value) {
        (Scalar::Undefined, None) | (Scalar::Null, Some(Value::Null)) => true,
        (Scalar::Bool(a), Some(Value::Bool(b))) => a == b,
        (Scalar::Num(a), Some(Value::Number(b))) => b.as_f64() == Some(*a),
        (Scalar::Str(a), Some(Value::String(b))) => a == b,
        _ => false,
    }
}

fn hook(index: usize) -> Option<&'static HookImpl> {
    static HOOKS: OnceLock<HashMap<&'static str, &'static HookImpl>> = OnceLock::new();
    HOOKS
        .get_or_init(|| crate::ported_hooks().map(|h| (h.id, &h.run)).collect())
        .get(HOOK_IDS[index])
        .copied()
}

fn pattern(index: usize) -> &'static Regex {
    static COMPILED: OnceLock<Vec<OnceLock<Regex>>> = OnceLock::new();
    COMPILED.get_or_init(|| PATTERNS.iter().map(|_| OnceLock::new()).collect())[index]
        .get_or_init(|| Regex::new(PATTERNS[index]).expect("generated pattern compiles"))
}

/// Keeps the worst outcome seen so far: a definite rejection outranks "not ported".
fn worst(current: &mut Option<Failure>, next: Failure) {
    if !matches!(current, Some(Failure::Invalid(_))) {
        *current = Some(next);
    }
}

fn run(id: u32, input: Option<Value>, depth: u32) -> Parsed {
    let node = &NODES[id as usize];
    if depth > MAX_DEPTH {
        return invalid("nested too deeply");
    }
    let value = run_kind(node, input, depth + 1)?;
    run_checks(node.checks, value)
}

fn run_kind(node: &Node, input: Option<Value>, depth: u32) -> Parsed {
    match &node.kind {
        Kind::String => match input {
            Some(Value::String(_)) => Ok(input),
            _ => invalid("expected a string"),
        },
        Kind::Number => match input {
            Some(Value::Number(ref n)) if n.as_f64().is_some_and(f64::is_finite) => Ok(input),
            _ => invalid("expected a number"),
        },
        Kind::Boolean => match input {
            Some(Value::Bool(_)) => Ok(input),
            _ => invalid("expected a boolean"),
        },
        Kind::Null => match input {
            Some(Value::Null) => Ok(input),
            _ => invalid("expected null"),
        },
        Kind::Undefined => match input {
            None => Ok(None),
            _ => invalid("expected undefined"),
        },
        Kind::Unknown => Ok(input),
        Kind::Never => invalid("no value is allowed"),
        Kind::Literal(values) => {
            if values.iter().any(|v| same_scalar(v, input.as_ref())) {
                Ok(input)
            } else {
                invalid("not one of the allowed values")
            }
        }
        Kind::Object(fields, catchall) => object(fields, catchall, input, depth),
        Kind::Array(element) => {
            let Some(Value::Array(items)) = input else {
                return invalid("expected an array");
            };
            let mut failure = None;
            let mut output = Vec::with_capacity(items.len());
            for item in items {
                match run(*element, Some(item), depth) {
                    Ok(value) => output.push(value.unwrap_or(Value::Null)),
                    Err(error) => worst(&mut failure, error),
                }
            }
            failure.map_or(Ok(Some(Value::Array(output))), Err)
        }
        Kind::Record {
            key,
            value,
            keys,
            partial,
            loose,
        } => {
            let Some(Value::Object(map)) = input else {
                return invalid("expected an object");
            };
            match keys {
                Some(keys) if !partial => exhaustive_record(*value, keys, *loose, map, depth),
                _ => record(*key, *value, keys.is_some(), *loose, map, depth),
            }
        }
        Kind::Union(options) => union(options, input, depth),
        Kind::Tagged(key, tags) => {
            let Some(Value::Object(ref map)) = input else {
                return invalid("expected an object");
            };
            let tag = map.get(*key);
            match tags.iter().find(|(scalar, _)| same_scalar(scalar, tag)) {
                Some((_, option)) => run(*option, input, depth),
                None => invalid(format!("no union member for this \"{key}\"")),
            }
        }
        Kind::Intersection(left, right) => {
            let a = run(*left, input.clone(), depth);
            let b = run(*right, input, depth);
            match (a, b) {
                (Ok(a), Ok(b)) => merge(a, b),
                (Err(a), Err(b)) => {
                    let mut failure = Some(a);
                    worst(&mut failure, b);
                    Err(failure.expect("set above"))
                }
                (Err(error), _) | (_, Err(error)) => Err(error),
            }
        }
        Kind::Optional(inner) => match input {
            None if NODES[*inner as usize].optin != OptIn::Defaulted => Ok(None),
            None => match run(*inner, None, depth) {
                Err(Failure::Invalid(_)) => Ok(None),
                other => other,
            },
            some => run(*inner, some, depth),
        },
        Kind::Nullable(inner) => match input {
            Some(Value::Null) => Ok(input),
            _ => run(*inner, input, depth),
        },
        Kind::Default(inner, fallback) => match input {
            None => Ok(fallback.map(literal)),
            some => Ok(run(*inner, some, depth)?.or_else(|| fallback.map(literal))),
        },
        Kind::Prefault(inner, fallback) => {
            run(*inner, input.or_else(|| fallback.map(literal)), depth)
        }
        Kind::Catch(inner, fallback) => match run(*inner, input, depth) {
            Err(Failure::Invalid(_)) => Ok(fallback.map(literal)),
            other => other,
        },
        Kind::Pipe(first, second) => run(*second, run(*first, input, depth)?, depth),
        Kind::Lazy(inner) => run(*inner, input, depth),
        Kind::Hooked(index) => match hook(*index) {
            Some(HookImpl::Transform(transform)) => transform(input).map_err(Failure::Invalid),
            Some(_) => invalid(format!("{} must be a transform", HOOK_IDS[*index])),
            None => Err(Failure::Unported(HOOK_IDS[*index])),
        },
        Kind::Custom(index) => {
            let mut value = input;
            refine(*index, &mut value)?;
            Ok(value)
        }
    }
}

fn object(
    fields: &'static [(&'static str, u32)],
    catchall: &Catchall,
    input: Option<Value>,
    depth: u32,
) -> Parsed {
    let Some(Value::Object(mut map)) = input else {
        return invalid("expected an object");
    };
    let mut output = Map::new();
    let mut failure = None;
    for (key, id) in fields {
        let node = &NODES[*id as usize];
        // What is left in the map afterwards is exactly the unknown keys.
        let taken = map.remove(*key);
        let present = taken.is_some();
        if !present && node.optout && node.optin == OptIn::Optional {
            continue;
        }
        match run(*id, taken, depth) {
            Ok(Some(value)) if present || node.optin != OptIn::Required => {
                output.insert((*key).to_owned(), value);
            }
            Ok(None) if present || node.optin != OptIn::Required => {}
            Ok(_) => worst(&mut failure, Failure::Invalid(format!("missing \"{key}\""))),
            Err(Failure::Invalid(why)) => {
                if present || !node.optout || node.optin == OptIn::Required {
                    worst(&mut failure, Failure::Invalid(format!("{key}: {why}")));
                }
            }
            Err(unported) => worst(&mut failure, unported),
        }
    }
    match catchall {
        Catchall::Strip => {}
        // zod drops an own "__proto__" key, but a strict object still reports it.
        Catchall::Strict => {
            if let Some(key) = map.keys().next() {
                worst(
                    &mut failure,
                    Failure::Invalid(format!("unrecognized key \"{key}\"")),
                );
            }
        }
        Catchall::Extra(id) => {
            for (key, value) in map {
                if key == "__proto__" {
                    continue;
                }
                match run(*id, Some(value), depth) {
                    Ok(Some(value)) => {
                        output.insert(key, value);
                    }
                    Ok(None) => {}
                    Err(error) => worst(&mut failure, error),
                }
            }
        }
    }
    failure.map_or(Ok(Some(Value::Object(output))), Err)
}

/// A record keyed by an enum: every key is required unless the value schema allows `undefined`.
fn exhaustive_record(
    value: u32,
    keys: &[&str],
    loose: bool,
    mut map: Map<String, Value>,
    depth: u32,
) -> Parsed {
    let mut output = Map::new();
    let mut failure = None;
    for key in keys {
        match run(value, map.get(*key).cloned(), depth) {
            Ok(Some(parsed)) => {
                output.insert((*key).to_owned(), parsed);
            }
            Ok(None) => {}
            Err(error) => worst(&mut failure, error),
        }
    }
    map.retain(|key, _| !keys.contains(&key.as_str()));
    for (key, extra) in map {
        if !loose {
            worst(
                &mut failure,
                Failure::Invalid(format!("unrecognized key \"{key}\"")),
            );
        } else if key != "__proto__" {
            output.insert(key, extra);
        }
    }
    failure.map_or(Ok(Some(Value::Object(output))), Err)
}

fn record(
    key_node: u32,
    value_node: u32,
    enumerated: bool,
    loose: bool,
    map: Map<String, Value>,
    depth: u32,
) -> Parsed {
    let mut output = Map::new();
    let mut failure = None;
    for (key, value) in map {
        if key == "__proto__" {
            continue;
        }
        let out_key = match run(key_node, Some(Value::String(key.clone())), depth) {
            Ok(Some(Value::String(parsed))) => parsed,
            Ok(_) => key,
            Err(Failure::Invalid(why)) => {
                if loose {
                    output.insert(key, value);
                } else {
                    // zod reports unknown enum keys and malformed keys as failures alike.
                    let what = if enumerated {
                        "unrecognized"
                    } else {
                        "invalid"
                    };
                    worst(
                        &mut failure,
                        Failure::Invalid(format!("{what} key \"{key}\": {why}")),
                    );
                }
                continue;
            }
            Err(unported) => {
                worst(&mut failure, unported);
                continue;
            }
        };
        if out_key == "__proto__" {
            continue;
        }
        match run(value_node, Some(value), depth) {
            Ok(Some(parsed)) => {
                output.insert(out_key, parsed);
            }
            Ok(None) => {}
            Err(error) => worst(&mut failure, error),
        }
    }
    failure.map_or(Ok(Some(Value::Object(output))), Err)
}

/// The first member that accepts wins. An unported member ahead of it leaves the answer open.
fn union(options: &[u32], input: Option<Value>, depth: u32) -> Parsed {
    let mut failure = None;
    for option in options {
        match run(*option, input.clone(), depth) {
            Ok(value) if failure.is_none() => return Ok(value),
            Ok(_) => break,
            Err(Failure::Unported(id)) => failure = Some(Failure::Unported(id)),
            Err(Failure::Invalid(_)) => {}
        }
    }
    Err(failure.unwrap_or_else(|| Failure::Invalid("no union member accepts this".into())))
}

fn merge(a: Option<Value>, b: Option<Value>) -> Parsed {
    match (a, b) {
        (a, b) if a == b => Ok(a),
        (Some(Value::Object(mut a)), Some(Value::Object(b))) => {
            for (key, value) in b {
                let merged = match a.get(&key) {
                    Some(existing) => merge(Some(existing.clone()), Some(value))?,
                    None => Some(value),
                };
                a.insert(key, merged.unwrap_or(Value::Null));
            }
            Ok(Some(Value::Object(a)))
        }
        (Some(Value::Array(a)), Some(Value::Array(b))) if a.len() == b.len() => {
            let items = a
                .into_iter()
                .zip(b)
                .map(|(a, b)| Ok(merge(Some(a), Some(b))?.unwrap_or(Value::Null)))
                .collect::<Result<_, Failure>>()?;
            Ok(Some(Value::Array(items)))
        }
        _ => invalid("intersection results cannot be merged"),
    }
}

/// Runs a refinement hook on `value`, leaving it untouched when the hook is not ported.
fn refine(index: usize, value: &mut Option<Value>) -> Result<(), Failure> {
    let Some(implementation) = hook(index) else {
        return Err(Failure::Unported(HOOK_IDS[index]));
    };
    let accepted = match implementation {
        HookImpl::Refine(check) => check(value.as_ref().unwrap_or(&Value::Null)),
        HookImpl::Check(check) => check(value.get_or_insert(Value::Null)),
        HookImpl::Transform(transform) => {
            *value = transform(value.take()).map_err(Failure::Invalid)?;
            true
        }
    };
    if accepted {
        Ok(())
    } else {
        invalid(format!("rejected by {}", HOOK_IDS[index]))
    }
}

/// JavaScript's `String.prototype.trim` set, which differs from Rust's `char::is_whitespace`.
fn js_whitespace(c: char) -> bool {
    matches!(c, '\t'..='\r' | ' ' | '\u{a0}' | '\u{1680}' | '\u{2000}'..='\u{200a}'
        | '\u{2028}' | '\u{2029}' | '\u{202f}' | '\u{205f}' | '\u{3000}' | '\u{feff}')
}

/// zod 4.6 counts strings in code points and arrays in items.
fn length(value: &Value) -> Option<usize> {
    match value {
        Value::String(text) => Some(text.chars().count()),
        Value::Array(items) => Some(items.len()),
        _ => None,
    }
}

fn run_checks(checks: &[Check], mut value: Option<Value>) -> Parsed {
    let mut unported = None;
    for check in checks {
        let number = value.as_ref().and_then(Value::as_f64);
        let size = value.as_ref().and_then(length);
        let passed = match check {
            Check::MinLen(min) => size.is_none_or(|size| size >= *min),
            Check::MaxLen(max) => size.is_none_or(|size| size <= *max),
            Check::Len(len) => size.is_none_or(|size| size == *len),
            Check::Gt(bound) => number.is_some_and(|n| n > *bound),
            Check::Gte(bound) => number.is_some_and(|n| n >= *bound),
            Check::Lt(bound) => number.is_some_and(|n| n < *bound),
            Check::Lte(bound) => number.is_some_and(|n| n <= *bound),
            Check::SafeInt => {
                number.is_some_and(|n| n.fract() == 0.0 && n.abs() <= MAX_SAFE_INTEGER)
            }
            Check::Trim => {
                if let Some(Value::String(text)) = &mut value {
                    *text = text.trim_matches(js_whitespace).to_owned();
                }
                true
            }
            Check::Url => match &mut value {
                Some(Value::String(text)) => {
                    let trimmed = text.trim_matches(js_whitespace);
                    let parses = url::Url::parse(trimmed).is_ok();
                    if parses {
                        *text = trimmed.replace(['\t', '\n', '\r'], "");
                    }
                    parses
                }
                _ => false,
            },
            Check::StartsWith(prefix) => value
                .as_ref()
                .and_then(Value::as_str)
                .is_some_and(|text| text.starts_with(prefix)),
            Check::Regex(index) => value
                .as_ref()
                .and_then(Value::as_str)
                // A backtracking limit error rejects.
                .is_some_and(|text| pattern(*index).is_match(text).unwrap_or(false)),
            Check::Hook(index) => {
                match refine(*index, &mut value) {
                    Ok(()) => {}
                    // Later built-in checks can still reject definitively.
                    Err(Failure::Unported(id)) => unported = Some(id),
                    Err(invalid) => return Err(invalid),
                }
                true
            }
        };
        if !passed {
            return invalid("failed a schema check");
        }
    }
    match unported {
        Some(id) => Err(Failure::Unported(id)),
        None => Ok(value),
    }
}
