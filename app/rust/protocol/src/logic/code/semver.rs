//! The part of node-semver that plugin requirements use: strict versions and npm ranges.

use std::cmp::Ordering;

use super::js::{is_space, trim};

const MAX_SAFE_INTEGER: u64 = (1 << 53) - 1;
const MAX_LENGTH: usize = 256;

#[derive(Debug, Clone, PartialEq, Eq, PartialOrd, Ord)]
enum Identifier {
    // Numbers sort below words, which is the order of the variants.
    Number(u64),
    Word(String),
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Version {
    pub major: u64,
    pub minor: u64,
    pub patch: u64,
    prerelease: Vec<Identifier>,
}

impl Version {
    /// `semver/functions/parse`: `None` where it returns `null`.
    pub fn parse(text: &str) -> Option<Self> {
        if text.encode_utf16().count() > MAX_LENGTH {
            return None;
        }
        let text = trim(text);
        let text = text.strip_prefix('v').unwrap_or(text);
        let partial = Partial::parse(text)?;
        let number = |part: Option<&str>| strict_number(part?);
        Some(Self {
            major: number(Some(partial.major))?,
            minor: number(partial.minor)?,
            patch: number(partial.patch)?,
            prerelease: partial.prerelease.map_or_else(Vec::new, identifiers),
        })
    }

    /// The version without its prerelease and build.
    pub fn stable_core(&self) -> Self {
        Self {
            prerelease: Vec::new(),
            ..self.clone()
        }
    }

    fn triple(&self) -> (u64, u64, u64) {
        (self.major, self.minor, self.patch)
    }

    fn compare(&self, other: &Self) -> Ordering {
        self.triple().cmp(&other.triple()).then_with(|| {
            // A release sorts above all of its prereleases.
            match (self.prerelease.is_empty(), other.prerelease.is_empty()) {
                (true, true) => Ordering::Equal,
                (true, false) => Ordering::Greater,
                (false, true) => Ordering::Less,
                (false, false) => self.prerelease.cmp(&other.prerelease),
            }
        })
    }
}

fn identifiers(text: &str) -> Vec<Identifier> {
    text.split('.')
        .map(|part| match part.parse() {
            Ok(number) if part.bytes().all(|b| b.is_ascii_digit()) && number < MAX_SAFE_INTEGER => {
                Identifier::Number(number)
            }
            _ => Identifier::Word(part.to_owned()),
        })
        .collect()
}

/// `0|[1-9]\d*`, as far as a safe integer.
fn strict_number(text: &str) -> Option<u64> {
    if !is_numeric_identifier(text) {
        return None;
    }
    text.parse().ok().filter(|n| *n <= MAX_SAFE_INTEGER)
}

fn is_numeric_identifier(text: &str) -> bool {
    !text.is_empty()
        && text.bytes().all(|b| b.is_ascii_digit())
        && (text == "0" || !text.starts_with('0'))
}

fn is_word(text: &str) -> bool {
    !text.is_empty() && text.bytes().all(|b| b.is_ascii_alphanumeric() || b == b'-')
}

/// `M(.m(.p(-pre)?(+build)?)?)?`, where each number may be a wildcard.
struct Partial<'a> {
    major: &'a str,
    minor: Option<&'a str>,
    patch: Option<&'a str>,
    prerelease: Option<&'a str>,
}

impl<'a> Partial<'a> {
    fn parse(text: &'a str) -> Option<Self> {
        let component = |part: &str| matches!(part, "x" | "X" | "*") || is_numeric_identifier(part);
        let mut parts = text.splitn(3, '.');
        let major = parts.next().filter(|part| component(part))?;
        let minor = match parts.next() {
            Some(part) => Some(Some(part).filter(|part| component(part))?),
            None => None,
        };
        let (mut patch, mut prerelease) = (None, None);
        if let Some(rest) = parts.next() {
            let (rest, build) = match rest.split_once('+') {
                Some((rest, build)) => (rest, Some(build)),
                None => (rest, None),
            };
            let (number, pre) = match rest.split_once('-') {
                Some((number, pre)) => (number, Some(pre)),
                None => (rest, None),
            };
            let prerelease_ok = |pre: &str| {
                pre.split('.').all(|part| {
                    is_word(part)
                        && (is_numeric_identifier(part)
                            || !part.bytes().all(|b| b.is_ascii_digit()))
                })
            };
            if !component(number)
                || !pre.is_none_or(prerelease_ok)
                || !build.is_none_or(|build| build.split('.').all(is_word))
            {
                return None;
            }
            (patch, prerelease) = (Some(number), pre);
        }
        Some(Self {
            major,
            minor,
            patch,
            prerelease,
        })
    }

    /// A partial behind any run of `v`, `=` and spaces.
    fn parse_prefixed(text: &'a str) -> Option<Self> {
        Self::parse(text.trim_start_matches(|c| c == 'v' || c == '=' || is_space(c)))
    }
}

fn is_wildcard(part: Option<&str>) -> bool {
    matches!(part, None | Some("x" | "X" | "*"))
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
enum Operator {
    Equal,
    Less,
    LessOrEqual,
    Greater,
    GreaterOrEqual,
}

/// `None` is node-semver's `ANY`.
#[derive(Debug, Clone, PartialEq, Eq)]
struct Comparator(Option<(Operator, Version)>);

impl Comparator {
    fn parse(text: &str) -> Option<Self> {
        if text.is_empty() {
            return Some(Self(None));
        }
        let (operator, rest) = [
            (">=", Operator::GreaterOrEqual),
            ("<=", Operator::LessOrEqual),
            (">", Operator::Greater),
            ("<", Operator::Less),
            ("=", Operator::Equal),
        ]
        .into_iter()
        .find_map(|(sign, operator)| Some((operator, text.strip_prefix(sign)?)))
        .unwrap_or((Operator::Equal, text));
        Some(Self(Some((operator, Version::parse(trim(rest))?))))
    }

    fn matches(&self, version: &Version) -> bool {
        let Some((operator, bound)) = &self.0 else {
            return true;
        };
        let order = version.compare(bound);
        match operator {
            Operator::Equal => order.is_eq(),
            Operator::Less => order.is_lt(),
            Operator::LessOrEqual => order.is_le(),
            Operator::Greater => order.is_gt(),
            Operator::GreaterOrEqual => order.is_ge(),
        }
    }
}

/// A parsed npm range: alternatives of comparators that must all hold.
#[derive(Debug, Clone)]
pub struct Range {
    alternatives: Vec<Vec<Comparator>>,
    include_prerelease: bool,
}

impl Range {
    /// `new Range(text)`; `None` where it throws, which is where `validRange` returns `null`.
    pub fn parse(text: &str, include_prerelease: bool) -> Option<Self> {
        let normalized = text.split(is_space).filter(|part| !part.is_empty());
        let normalized = normalized.collect::<Vec<_>>().join(" ");
        let mut alternatives = normalized
            .split("||")
            .map(|part| parse_alternative(trim(part), include_prerelease))
            .collect::<Option<Vec<_>>>()?;
        // An alternative that allows anything replaces the others, prerelease rules included.
        if let Some(any) = alternatives
            .iter()
            .find(|all| all.iter().all(|comparator| comparator.0.is_none()))
        {
            alternatives = vec![any.clone()];
        }
        Some(Self {
            alternatives,
            include_prerelease,
        })
    }

    pub fn matches(&self, version: &Version) -> bool {
        self.alternatives.iter().any(|all| {
            all.iter().all(|comparator| comparator.matches(version))
                && (version.prerelease.is_empty()
                    || self.include_prerelease
                    || all.iter().any(|comparator| {
                        comparator.0.as_ref().is_some_and(|(_, bound)| {
                            !bound.prerelease.is_empty() && bound.triple() == version.triple()
                        })
                    }))
        })
    }
}

fn parse_alternative(text: &str, include_prerelease: bool) -> Option<Vec<Comparator>> {
    let text = strip_builds(text);
    let text = replace_hyphen(&text, include_prerelease).unwrap_or(text);
    let mut tokens: Vec<String> = Vec::new();
    for token in text.split(' ') {
        match tokens.last_mut() {
            Some(last) if joins(last, token) => last.push_str(token),
            _ => tokens.push(token.to_owned()),
        }
    }
    let replaced = tokens
        .iter()
        .map(|token| replace_token(token, include_prerelease))
        .collect::<Vec<_>>()
        .join(" ");
    let any_version = if include_prerelease {
        ">=0.0.0-0"
    } else {
        ">=0.0.0"
    };
    replaced
        .split(' ')
        .map(|token| Comparator::parse(if token == any_version { "" } else { token }))
        .collect()
}

/// Whether the space between two tokens is one that node-semver trims away.
fn joins(last: &str, next: &str) -> bool {
    let operator = matches!(last, "<" | ">" | "<=" | ">=" | "=")
        && next
            .trim_start_matches(['v', '='])
            .starts_with(|c: char| c.is_ascii_digit() || matches!(c, 'x' | 'X' | '*'));
    let tilde_or_caret = last.ends_with('~') || last.ends_with("~>") || last.ends_with('^');
    operator || (tilde_or_caret && !next.is_empty())
}

/// Removes every `+build.metadata`.
fn strip_builds(text: &str) -> String {
    let mut out = String::new();
    let mut rest = text;
    while let Some(at) = rest.find('+') {
        out.push_str(&rest[..at]);
        let tail = &rest[at + 1..];
        let mut end = tail
            .find(|c: char| !(c.is_ascii_alphanumeric() || c == '-' || c == '.'))
            .unwrap_or(tail.len());
        // Only whole dot-separated identifiers belong to the build.
        let mut length = 0;
        for part in tail[..end].split('.') {
            if part.is_empty() {
                break;
            }
            length += part.len() + usize::from(length > 0);
        }
        end = length;
        if end == 0 {
            out.push('+');
        }
        rest = &tail[end..];
    }
    out.push_str(rest);
    out
}

/// `A - B`; `None` when the alternative is not a hyphen range.
fn replace_hyphen(text: &str, include_prerelease: bool) -> Option<String> {
    let (from, to) = text.split_once(" - ")?;
    let (from, to) = (trim(from), trim(to));
    let low = Partial::parse_prefixed(from)?;
    let high = Partial::parse_prefixed(to)?;
    let pre = if include_prerelease { "-0" } else { "" };
    let number = |part: &str| part.parse::<u64>().unwrap_or(MAX_SAFE_INTEGER);
    let low = if is_wildcard(Some(low.major)) {
        String::new()
    } else if is_wildcard(low.minor) {
        format!(">={}.0.0{pre}", low.major)
    } else if is_wildcard(low.patch) {
        format!(">={}.{}.0{pre}", low.major, low.minor?)
    } else if low.prerelease.is_some() {
        format!(">={from}")
    } else {
        format!(">={from}{pre}")
    };
    let high = if is_wildcard(Some(high.major)) {
        String::new()
    } else if is_wildcard(high.minor) {
        format!("<{}.0.0-0", number(high.major).saturating_add(1))
    } else if is_wildcard(high.patch) {
        let minor = number(high.minor?).saturating_add(1);
        format!("<{}.{minor}.0-0", high.major)
    } else if let Some(prerelease) = high.prerelease {
        format!(
            "<={}.{}.{}-{prerelease}",
            high.major, high.minor?, high.patch?
        )
    } else if include_prerelease {
        let patch = number(high.patch?).saturating_add(1);
        format!("<{}.{}.{patch}-0", high.major, high.minor?)
    } else {
        format!("<={to}")
    };
    Some(trim(&format!("{low} {high}")).to_owned())
}

/// Expands one caret, tilde, x-range or star token into primitive comparators.
fn replace_token(token: &str, include_prerelease: bool) -> String {
    let z = if include_prerelease { "-0" } else { "" };
    if let Some(partial) = token.strip_prefix('^').and_then(Partial::parse_prefixed) {
        return expand(&partial, Expansion::Caret, z);
    }
    let tilde = token
        .strip_prefix("~>")
        .or_else(|| token.strip_prefix('~'))
        .and_then(Partial::parse_prefixed);
    if let Some(partial) = tilde {
        return expand(&partial, Expansion::Tilde, z);
    }
    let sign_length = {
        let angle = usize::from(token.starts_with(['<', '>']));
        angle + usize::from(token[angle..].starts_with('='))
    };
    let (sign, rest) = token.split_at(sign_length);
    if let Some(partial) = Partial::parse_prefixed(rest) {
        if let Some(replaced) = x_range(sign, &partial, include_prerelease) {
            return replaced;
        }
    }
    strip_star(token)
}

#[derive(PartialEq)]
enum Expansion {
    Caret,
    Tilde,
}

fn expand(partial: &Partial<'_>, kind: Expansion, z: &str) -> String {
    let number = |part: &str| part.parse::<u64>().unwrap_or(MAX_SAFE_INTEGER);
    let next = |part: &str| number(part).saturating_add(1);
    let major = partial.major;
    if is_wildcard(Some(major)) {
        return String::new();
    }
    if is_wildcard(partial.minor) {
        return format!(">={major}.0.0{z} <{}.0.0-0", next(major));
    }
    let minor = partial.minor.unwrap_or("0");
    let caret = kind == Expansion::Caret;
    if is_wildcard(partial.patch) {
        return if !caret || major == "0" {
            format!(">={major}.{minor}.0{z} <{major}.{}.0-0", next(minor))
        } else {
            format!(">={major}.{minor}.0{z} <{}.0.0-0", next(major))
        };
    }
    let patch = partial.patch.unwrap_or("0");
    let pre = partial
        .prerelease
        .map_or_else(String::new, |pre| format!("-{pre}"));
    let upper = if !caret || (major == "0" && minor != "0") {
        format!("{major}.{}.0-0", next(minor))
    } else if major == "0" {
        format!("{major}.{minor}.{}-0", next(patch))
    } else {
        format!("{}.0.0-0", next(major))
    };
    format!(">={major}.{minor}.{patch}{pre} <{upper}")
}

/// `None` leaves the token as it was.
fn x_range(sign: &str, partial: &Partial<'_>, include_prerelease: bool) -> Option<String> {
    let x_major = is_wildcard(Some(partial.major));
    // A number may not follow a wildcard.
    if (x_major && !is_wildcard(partial.minor))
        || (is_wildcard(partial.minor) && !is_wildcard(partial.patch))
    {
        return None;
    }
    let x_minor = x_major || is_wildcard(partial.minor);
    let any = x_minor || is_wildcard(partial.patch);
    let sign = if sign == "=" && any { "" } else { sign };
    let z = if include_prerelease { "-0" } else { "" };
    if x_major {
        return Some(if sign == ">" || sign == "<" {
            "<0.0.0-0".to_owned()
        } else {
            "*".to_owned()
        })
        .map(|out| if out == "*" { String::new() } else { out });
    }
    let number = |part: &str| part.parse::<u64>().unwrap_or(MAX_SAFE_INTEGER);
    let mut major = number(partial.major);
    let mut minor = if x_minor {
        0
    } else {
        number(partial.minor.unwrap_or("0"))
    };
    if !any {
        return None;
    }
    if sign.is_empty() {
        return Some(if x_minor {
            format!(">={major}.0.0{z} <{}.0.0-0", major.saturating_add(1))
        } else {
            format!(
                ">={major}.{minor}.0{z} <{major}.{}.0-0",
                minor.saturating_add(1)
            )
        });
    }
    let mut sign = sign;
    if sign == ">" || sign == "<=" {
        sign = if sign == ">" { ">=" } else { "<" };
        if x_minor {
            major = major.saturating_add(1);
        } else {
            minor = minor.saturating_add(1);
        }
    }
    let z = if sign == "<" { "-0" } else { z };
    Some(format!("{sign}{major}.{minor}.0{z}"))
}

/// Removes the first `(<|>)?=?\s*\*`.
fn strip_star(token: &str) -> String {
    let Some(star) = token.find('*') else {
        return token.to_owned();
    };
    let head = &token[..star];
    let head = head.strip_suffix('=').unwrap_or(head);
    let head = head.strip_suffix(['<', '>']).unwrap_or(head);
    format!("{head}{}", &token[star + 1..])
}

/// `satisfies(version, range, { includePrerelease })`: false for an invalid range.
pub fn satisfies(version: &Version, range: &str, include_prerelease: bool) -> bool {
    Range::parse(range, include_prerelease).is_some_and(|range| range.matches(version))
}
