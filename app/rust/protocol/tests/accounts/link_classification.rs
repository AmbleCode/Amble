use amble_protocol::logic::accounts::{
    classify_link, normalize_persisted_external_protocol, InternalLinkTarget, LinkBlockReason,
    LinkClassification,
};

fn blocked(protocol: &str, reason: LinkBlockReason) -> LinkClassification {
    LinkClassification::Block {
        protocol: Some(protocol.into()),
        reason,
    }
}

#[test]
fn classifies_http_and_https_urls_as_web() {
    for (input, protocol, url) in [
        (
            "http://example.com/path",
            "http:",
            "http://example.com/path",
        ),
        (
            "HTTPS://example.com/docs#top",
            "https:",
            "https://example.com/docs#top",
        ),
    ] {
        assert_eq!(
            classify_link(Some(input)),
            LinkClassification::Web {
                protocol: protocol.into(),
                url: url.into()
            }
        );
    }
}

#[test]
fn classifies_navigable_paseo_urls_as_internal() {
    for (url, target) in [
        (
            "paseo://h/server-1/agent/agent-2",
            InternalLinkTarget::Agent {
                server_id: "server-1".into(),
                agent_id: "agent-2".into(),
            },
        ),
        (
            "paseo://h/server-1/workspace/ws-9",
            InternalLinkTarget::Workspace {
                server_id: "server-1".into(),
                workspace_id: "ws-9".into(),
            },
        ),
        (
            "paseo://settings/general",
            InternalLinkTarget::Route {
                route: "/settings/general".into(),
            },
        ),
    ] {
        assert_eq!(
            classify_link(Some(url)),
            LinkClassification::Internal {
                url: url.into(),
                target
            }
        );
    }
}

#[test]
fn classifies_the_apps_own_lyre_links_as_internal_never_external() {
    assert!(matches!(
        classify_link(Some("lyre://h/server-1/agent/agent-2")),
        LinkClassification::Internal { .. }
    ));
    assert_eq!(
        classify_link(Some("lyre://pair#offer=secret")),
        blocked("lyre:", LinkBlockReason::UnroutableInternal)
    );
}

#[test]
fn blocks_unroutable_or_sensitive_paseo_urls_without_falling_through() {
    for candidate in [
        "paseo://app/chat",
        "paseo://pair#offer=secret",
        "paseo://pair#connect=secret",
        "paseo://agent/abc",
        "paseo://unknown",
        "PASEO://settings/not-a-section",
    ] {
        assert_eq!(
            classify_link(Some(candidate)),
            blocked("paseo:", LinkBlockReason::UnroutableInternal),
            "{candidate}"
        );
    }
}

#[test]
fn hard_blocks_dangerous_schemes_across_desktop_web_and_mobile() {
    for candidate in [
        "javascript:alert(1)",
        "JAVASCRIPT:alert(1)",
        "vbscript:msgbox(1)",
        "data:text/html,<h1>hi</h1>",
        "blob:https://example.com/123",
        "about:blank",
        "about:srcdoc",
        "file:///etc/passwd",
        "FILE://server/share/run.exe",
        "smb://attacker/share/payload.exe",
        "afp://attacker/share",
        "nfs://attacker/export",
        "ms-msdt:/id%20PCWDiagnostic",
        "MS-MSDT:/id%20PCWDiagnostic",
        "search-ms:query=test",
        "ms-appinstaller:?source=https://evil.example/app.msix",
        "mhtml:https://example.com/page.mht!file.html",
        "intent://scan/#Intent;scheme=zxing;package=com.google.zxing.client.android;end",
        "content://com.android.contacts/contacts/1",
        "android-app://com.example.app/https/example.com",
    ] {
        match classify_link(Some(candidate)) {
            LinkClassification::Block { reason, .. } => {
                assert_eq!(reason, LinkBlockReason::BlockedScheme, "{candidate}");
            }
            other => panic!("expected block for {candidate}: {other:?}"),
        }
    }
}

#[test]
fn blocks_invalid_or_relative_values() {
    // `None` stands for TypeScript's null, undefined and non-strings.
    for candidate in [
        Some("/relative/path"),
        Some("not a url"),
        Some("C:/work/notes.md"),
        Some("d:\\tools\\run.exe"),
        Some(""),
        None,
    ] {
        assert_eq!(
            classify_link(candidate),
            LinkClassification::Block {
                protocol: None,
                reason: LinkBlockReason::Invalid
            },
            "{candidate:?}"
        );
    }
}

#[test]
fn classifies_custom_app_schemes_as_external_protocol_with_lowercase_protocol() {
    for (input, protocol, url) in [
        (
            "VSCODE://vscode-remote/ssh-remote+box/home/user/app",
            "vscode:",
            "vscode://vscode-remote/ssh-remote+box/home/user/app",
        ),
        (
            "cursor://file/tmp/a.ts:10:2",
            "cursor:",
            "cursor://file/tmp/a.ts:10:2",
        ),
        (
            "obsidian://open?vault=notes",
            "obsidian:",
            "obsidian://open?vault=notes",
        ),
        (
            "mailto:dev@example.com",
            "mailto:",
            "mailto:dev@example.com",
        ),
    ] {
        assert_eq!(
            classify_link(Some(input)),
            LinkClassification::ExternalProtocol {
                protocol: protocol.into(),
                url: url.into()
            }
        );
    }
}

#[test]
fn validates_persisted_external_protocols_strictly() {
    for (raw, protocol) in [
        (" VSCODE: ", "vscode:"),
        ("custom+app-1.0:", "custom+app-1.0:"),
    ] {
        assert_eq!(
            normalize_persisted_external_protocol(raw).as_deref(),
            Some(protocol)
        );
    }
    for invalid in [
        "http:",
        "https:",
        "paseo:",
        "lyre:",
        "amble:",
        "file:",
        "javascript:",
        "ms-msdt:",
        "intent:",
        "content:",
        "android-app:",
        "bad scheme",
        "vscode",
        "",
    ] {
        assert_eq!(
            normalize_persisted_external_protocol(invalid),
            None,
            "{invalid}"
        );
    }
}
