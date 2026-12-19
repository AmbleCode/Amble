//! Counterpart of `native-cli-accounts.test.ts`.

use amble_protocol::logic::devices::screen::{
    distinct_switching_providers, native_account_group_label, provider_switching_source,
    SwitchableProvider,
};

fn source(cli: &str, service: Option<&str>) -> Option<String> {
    provider_switching_source(Some(&SwitchableProvider {
        cli_account_source: Some(cli),
        cli_account_service: service,
        ..Default::default()
    }))
}

#[test]
fn native_multi_service_accounts_require_an_explicit_valid_service_and_never_mix_pools() {
    assert_eq!(source("codex", None).as_deref(), Some("cli:codex"));
    assert_eq!(source("copilot", None).as_deref(), Some("cli:copilot"));
    assert_eq!(source("gemini", None).as_deref(), Some("cli:gemini"));
    assert_eq!(
        native_account_group_label("cli:gemini"),
        "Gemini CLI accounts"
    );
    for cli in ["pi", "omp", "opencode"] {
        assert_eq!(source(cli, None), None);
        assert_eq!(source(cli, Some("../private")), None);
        let first = source(cli, Some("anthropic"));
        assert_eq!(first, Some(format!("cli:{cli}:anthropic")));
        assert_ne!(first, source(cli, Some("openai-codex")));
        let direct = SwitchableProvider {
            direct_key_source: Some("anthropic"),
            ..Default::default()
        };
        assert_ne!(first, provider_switching_source(Some(&direct)));
    }
}

#[test]
fn native_service_groups_keep_provider_identity_and_collapse_duplicate_login_homes() {
    for (input, label) in [
        ("cli:omp:anthropic", "Oh My Pi · anthropic accounts"),
        ("cli:copilot", "Copilot accounts"),
        ("connections:opencode:opencode-go", "OpenCode Go accounts"),
        ("connections:opencode:opencode", "OpenCode Zen accounts"),
        ("cli:opencode:openai", "OpenCode · openai accounts"),
    ] {
        assert_eq!(native_account_group_label(input), label);
    }
    let providers = [
        ("work", "original"),
        ("alias", "original"),
        ("personal", "separate"),
    ];
    let ids: Vec<&str> = distinct_switching_providers(&providers, |entry| Some(entry.1))
        .into_iter()
        .map(|entry| entry.0)
        .collect();
    assert_eq!(ids, ["work", "personal"]);
}
