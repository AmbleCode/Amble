//! Compares Rust with TypeScript on generated inputs, for every exported schema.
//! Needs Node and a built `@getpaseo/protocol`. `--nocapture` shows the coverage report.

use std::collections::{BTreeMap, HashSet};
use std::fs::File;
use std::io::{BufRead, BufReader};
use std::path::Path;
use std::process::Command;

use amble_protocol::generated::ROOTS;
use amble_protocol::{hook_ids, ported_hooks, Failure};
use serde_json::Value;

/// JSON equality as JavaScript sees it: `1` and `1.0` are the same number.
fn same(a: &Value, b: &Value) -> bool {
    match (a, b) {
        (Value::Number(a), Value::Number(b)) => a.as_f64() == b.as_f64(),
        (Value::Array(a), Value::Array(b)) => {
            a.len() == b.len() && a.iter().zip(b).all(|(a, b)| same(a, b))
        }
        (Value::Object(a), Value::Object(b)) => {
            a.len() == b.len() && a.iter().all(|(k, v)| b.get(k).is_some_and(|w| same(v, w)))
        }
        _ => a == b,
    }
}

fn short(value: &Value) -> String {
    let text = value.to_string();
    text.chars().take(300).collect()
}

fn run_node(script: &str, args: &[&Path]) {
    let status = Command::new("node")
        .arg(Path::new(env!("CARGO_MANIFEST_DIR")).join(script))
        .args(args)
        .status()
        .expect("node is installed");
    assert!(status.success(), "{script} failed");
}

#[test]
fn every_hook_port_belongs_to_a_current_rule() {
    let known: HashSet<_> = hook_ids().iter().copied().collect();
    let mut seen = HashSet::new();
    for hook in ported_hooks() {
        assert!(known.contains(hook.id), "stale hook port {}", hook.id);
        assert!(seen.insert(hook.id), "hook {} is ported twice", hook.id);
    }
    println!("hooks ported: {} of {}", seen.len(), known.len());
}

#[derive(Default)]
struct Tally {
    matched: usize,
    mismatched: usize,
    blocked: usize,
    no_valid_sample: usize,
    blocked_but_never_hit: usize,
    blocked_without_valid_sample: usize,
    without_rejected_sample: usize,
    cases: usize,
    case_blocked: usize,
    case_mismatched: usize,
    accepted: usize,
}

#[test]
fn rust_agrees_with_typescript() {
    let samples = Path::new(env!("CARGO_TARGET_TMPDIR")).join("protocol-samples.jsonl");
    run_node("differential.mjs", &[&samples]);

    let roots: BTreeMap<_, _> = ROOTS.iter().map(|root| (root.name, root)).collect();
    let filter = std::env::var("PROTOCOL_DIFF").unwrap_or_default();
    let mut total = Tally::default();
    let mut tested = 0;
    let mut mismatches = Vec::new();
    let mut lossy = BTreeMap::new();
    let mut unsampled = Vec::new();

    let mut lines = BufReader::new(File::open(&samples).expect("samples"))
        .lines()
        .map(|line| serde_json::from_str::<Value>(&line.expect("line")).expect("JSON line"))
        .peekable();
    while let Some(header) = lines.next() {
        let name = header["root"].as_str().expect("root name");
        let root = roots
            .get(name)
            .unwrap_or_else(|| panic!("{name} is not generated; run generate.mjs"));
        tested += 1;
        if let Some(error) = header["samplerError"].as_str() {
            println!("sampler failed: {name}: {error}");
        }
        let (mut wrong, mut hit, mut valid, mut rejected) = (false, false, false, false);
        while let Some(case) = lines.next_if(Value::is_array) {
            if !name.contains(&filter) {
                continue;
            }
            let (input, expected_ok, expected) = (&case[0], &case[1], &case[2]);
            let expected_ok = expected_ok.as_bool().expect("verdict");
            total.cases += 1;
            valid |= expected_ok;
            rejected |= !expected_ok;
            let actual = (root.validate)(input);
            let agrees = match &actual {
                Ok(output) => expected_ok && same(output, expected),
                Err(Failure::Invalid(_)) => !expected_ok,
                Err(Failure::Unported(_)) => {
                    hit = true;
                    total.case_blocked += 1;
                    continue;
                }
            };
            total.accepted += usize::from(expected_ok);
            if !agrees {
                if !wrong {
                    let rust = match &actual {
                        Ok(output) => format!("accepts {}", short(output)),
                        Err(error) => format!("rejects: {error}"),
                    };
                    mismatches.push(format!(
                        "{name}\n    input {}\n    TypeScript {}\n    Rust {rust}",
                        short(input),
                        if expected_ok {
                            format!("accepts {}", short(expected))
                        } else {
                            "rejects".to_owned()
                        },
                    ));
                }
                wrong = true;
                total.case_mismatched += 1;
            }
            if let Ok(output) = actual {
                match (root.roundtrip)(output.clone()) {
                    Ok(back) if same(&back, &output) => {}
                    other => {
                        lossy.entry(name.to_owned()).or_insert_with(|| {
                            format!("{} -> {:?}", short(&output), other.map(|v| short(&v)))
                        });
                    }
                }
            }
        }
        if !name.contains(&filter) {
            continue;
        }
        total.without_rejected_sample += usize::from(!rejected);
        // A schema is only a match when nothing it can reach is missing.
        if wrong {
            total.mismatched += 1;
        } else if hit || !(root.unported_hooks)().is_empty() {
            total.blocked += 1;
            total.blocked_but_never_hit += usize::from(!hit);
            total.blocked_without_valid_sample += usize::from(!valid);
        } else if !valid {
            total.no_valid_sample += 1;
            unsampled.push(name.to_owned());
        } else {
            total.matched += 1;
        }
    }

    println!("exported schemas: {}", ROOTS.len());
    println!("  match:           {}", total.matched);
    println!("  mismatch:        {}", total.mismatched);
    println!("  blocked on hook: {}", total.blocked);
    println!("  no valid sample: {}", total.no_valid_sample);
    println!(
        "of the blocked, {} never hit the hook in a sample and {} have no valid sample",
        total.blocked_but_never_hit, total.blocked_without_valid_sample
    );
    println!(
        "schemas where TypeScript rejected no sample: {}",
        total.without_rejected_sample
    );
    println!(
        "cases: {} ({} accepted by TypeScript and decided by Rust, {} blocked, {} mismatched)",
        total.cases, total.accepted, total.case_blocked, total.case_mismatched
    );
    println!("typed round trip fails for {} schemas", lossy.len());
    for name in &unsampled {
        println!("no valid sample: {name}");
    }
    for (name, why) in &lossy {
        println!("round trip: {name}: {why}");
    }
    assert_eq!(
        tested,
        ROOTS.len(),
        "TypeScript and Rust list different schemas"
    );
    assert!(mismatches.is_empty(), "\n{}", mismatches.join("\n"));
    assert!(
        lossy.is_empty(),
        "typed round trip lost data; see the list above"
    );
}
