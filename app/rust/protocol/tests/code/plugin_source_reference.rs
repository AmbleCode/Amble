//! `src/plugin-source-reference.test.ts`.

use amble_protocol::logic::code::plugin_registry::{
    parse_plugin_registry_reference, PluginRegistryIdentity,
};
use amble_protocol::logic::code::plugin_source_reference::{
    parse_plugin_source_reference, PluginSourceKind, PluginSourceReference,
};

fn reference(
    kind: PluginSourceKind,
    source: &str,
    plugin_path: Option<&str>,
) -> PluginSourceReference {
    PluginSourceReference {
        kind,
        source: source.to_owned(),
        plugin_path: plugin_path.map(str::to_owned),
    }
}

/// TS: recognizes the explicit directory %s by shape
#[test]
fn recognizes_explicit_directories() {
    for source in [
        ".",
        "..",
        "./owner/slug",
        "../owner/slug",
        "/owner/slug",
        "~/owner/slug",
        "~",
        "C:\\",
        "C:/",
        "D:\\plugins\\repository",
        "D:/plugins/repository",
        "\\\\server\\share",
        "\\\\server\\share\\plugins\\review",
        ".\\plugins\\review",
        "..\\plugins\\review",
    ] {
        assert_eq!(
            parse_plugin_source_reference(source).unwrap(),
            reference(PluginSourceKind::Directory, source, None),
            "{source}"
        );
        assert_eq!(
            parse_plugin_source_reference(&format!("{source}:plugins/review")).unwrap(),
            reference(PluginSourceKind::Directory, source, Some("plugins/review")),
            "{source}"
        );
    }
}

/// TS: parses %s
#[test]
fn parses_managed_references() {
    for (input, source, plugin_path) in [
        (
            "npm:review@1.2.0:nested",
            "npm:review@1.2.0",
            Some("nested"),
        ),
        ("npm:review@^1.2.0", "npm:review@^1.2.0", None),
        (
            "npm:@team/review@next:plugins/main",
            "npm:@team/review@next",
            Some("plugins/main"),
        ),
        ("github:owner/repository", "github:owner/repository", None),
        (
            "git:git@example.test:owner/repository.git",
            "git:git@example.test:owner/repository.git",
            None,
        ),
        (
            "git:file:///repo:plugins/main",
            "git:file:///repo",
            Some("plugins/main"),
        ),
        (
            "plugins.example.com:8443/owner/slug",
            "plugins.example.com:8443/owner/slug",
            None,
        ),
        ("owner/repository", "owner/repository", None),
        ("plugins/foo", "plugins/foo", None),
        (
            "owner/repository:plugins/review",
            "owner/repository",
            Some("plugins/review"),
        ),
        (
            "https://example.test:8443/owner/repository.git",
            "https://example.test:8443/owner/repository.git",
            None,
        ),
        (
            "https://example.test:8443/owner/repository.git:plugins/review",
            "https://example.test:8443/owner/repository.git",
            Some("plugins/review"),
        ),
        (
            "git@example.test:owner/repository.git",
            "git@example.test:owner/repository.git",
            None,
        ),
        (
            "git@example.test:owner/repository.git:plugins/review",
            "git@example.test:owner/repository.git",
            Some("plugins/review"),
        ),
        (
            "file:///D:/plugins/repository",
            "file:///D:/plugins/repository",
            None,
        ),
        (
            "file:///D:/plugins/repository:plugins/review",
            "file:///D:/plugins/repository",
            Some("plugins/review"),
        ),
    ] {
        assert_eq!(
            parse_plugin_source_reference(input).unwrap(),
            reference(PluginSourceKind::Managed, source, plugin_path),
            "{input}"
        );
    }
}

/// TS: addresses default and private registries without treating explicit sources as registry IDs
#[test]
fn addresses_registries() {
    let parse = |source, default| parse_plugin_registry_reference(source, default).unwrap();
    let identity = |url: &str| PluginRegistryIdentity {
        url: url.to_owned(),
        id: "acme/plugin".to_owned(),
    };
    // Shorthand resolves against the registry the person configured. Amble has no default one, so
    // without it (or with a blank one) nothing resolves.
    assert_eq!(parse("omercnet/dracula", None), None);
    assert_eq!(parse("omercnet/dracula", Some("  ")), None);
    assert_eq!(
        parse("acme/plugin", Some("https://internal.example/registry/")),
        Some(identity("https://internal.example/registry"))
    );
    assert_eq!(
        parse("internal.example:8443/acme/plugin", None),
        Some(identity("https://internal.example:8443"))
    );
    assert_eq!(parse("github:acme/plugin", None), None);
    assert_eq!(parse("npm:@acme/plugin", None), None);
}
