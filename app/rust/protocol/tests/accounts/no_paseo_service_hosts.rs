use std::fs;
use std::path::Path;

/// Amble runs its own relay, app, plugin registry and Hub, so product source must not default
/// to a service another project operates.
const ROOTS: [&str; 8] = [
    "packages/protocol/src",
    "packages/server/src",
    "packages/cli/src",
    "packages/client/src",
    "packages/relay/src",
    "packages/desktop/src",
    "packages/app/src",
    // The Rust product sources.
    "rust",
];
const SKIP_DIRS: [&str; 5] = ["node_modules", "dist", ".artifacts", "fixtures", "target"];
/// Third-party notices name an upstream registry as attribution; nothing connects to it.
const ATTRIBUTION_ONLY: &str = "legal-text.generated.ts";
const ALLOWED_LINES: [(&str, &str); 2] = [
    (
        "packages/protocol/src/connection-offer-wire.ts",
        " * Parse a pairing-offer URL of the form `https://app.paseo.sh/#offer=<base64url>`.",
    ),
    (
        "packages/server/src/server/plugins/managed-source/registry.ts",
        "    return host === \"paseo.sh\" || host.endsWith(\".paseo.sh\");",
    ),
];

/// `/\b(?:[a-z0-9-]+\.)?paseo\.sh\b/`
fn names_a_forbidden_host(text: &str) -> bool {
    let word = |c: char| c.is_ascii_alphanumeric() || c == '_';
    // Split so this file does not match itself.
    let host = concat!("paseo", ".sh");
    text.match_indices(host)
        .any(|(at, _)| !text[..at].ends_with(word) && !text[at + host.len()..].starts_with(word))
}

fn source_files(dir: &Path, found: &mut Vec<std::path::PathBuf>) {
    for entry in fs::read_dir(dir).expect("source folder") {
        let entry = entry.expect("entry");
        let name = entry.file_name().to_string_lossy().into_owned();
        let path = entry.path();
        if SKIP_DIRS.contains(&name.as_str()) {
            continue;
        }
        if entry.file_type().expect("file type").is_dir() {
            // Rust tests sit beside sources and, like TypeScript tests, are not product code.
            if name != "tests" || !path.to_string_lossy().contains("rust") {
                source_files(&path, found);
            }
            continue;
        }
        let script = [".ts", ".tsx", ".mjs", ".cjs", ".js", ".rs"]
            .iter()
            .any(|extension| name.ends_with(extension));
        if script && !name.contains(".test.") && !name.contains(".spec.") {
            found.push(path);
        }
    }
}

#[test]
fn no_product_source_defaults_to_an_outside_service_host() {
    let app = Path::new(env!("CARGO_MANIFEST_DIR")).join("../..");
    let mut offenders = Vec::new();
    for root in ROOTS {
        let mut files = Vec::new();
        source_files(&app.join(root), &mut files);
        assert!(!files.is_empty(), "{root}");
        for file in files {
            if file.ends_with(ATTRIBUTION_ONLY) {
                continue;
            }
            let relative = file
                .strip_prefix(&app)
                .expect("inside app")
                .to_string_lossy()
                .replace('\\', "/");
            let text = String::from_utf8_lossy(&fs::read(&file).expect("source")).into_owned();
            let allowed = ALLOWED_LINES
                .iter()
                .find(|(path, _)| *path == relative)
                .map(|(_, line)| *line);
            let lines: Vec<&str> = text.lines().collect();
            let remaining: Vec<&str> = lines
                .iter()
                .copied()
                .filter(|line| Some(*line) != allowed)
                .collect();
            if allowed.is_some() {
                assert_eq!(lines.len() - remaining.len(), 1, "{relative}");
            }
            if names_a_forbidden_host(&remaining.join("\n")) {
                offenders.push(relative);
            }
        }
    }
    assert_eq!(offenders, Vec::<String>::new());
}
