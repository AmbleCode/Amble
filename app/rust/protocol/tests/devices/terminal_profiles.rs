//! Counterpart of `terminal-profiles.test.ts`.

use std::borrow::Cow;

use amble_protocol::generated::terminal_profile::{TerminalProfile, TERMINAL_PROFILE_SCHEMA};
use amble_protocol::logic::devices::transport::profiles::*;
use serde_json::{json, Value};

fn profile(value: Value) -> TerminalProfile {
    TERMINAL_PROFILE_SCHEMA.parse(&value).unwrap()
}

fn named(id: &str, name: &str, command: &str, args: Option<&[&str]>) -> TerminalProfile {
    let mut value = json!({ "id": id, "name": name, "command": command });
    if let Some(args) = args {
        value["args"] = json!(args);
    }
    profile(value)
}

fn strings(values: &[&str]) -> Vec<String> {
    values.iter().map(|value| (*value).to_owned()).collect()
}

/// TypeScript's `toBe`: the input itself came back.
#[allow(clippy::ptr_arg)] // The variant is what is being checked.
fn unchanged(resolved: &Cow<'_, TerminalProfile>, input: &TerminalProfile) -> bool {
    matches!(resolved, Cow::Borrowed(found) if std::ptr::eq(*found, input))
}

fn first_args(input: &[TerminalProfile]) -> Option<Vec<String>> {
    resolve_terminal_profiles(Some(input))[0].args.clone()
}

fn default_by_id(id: &str) -> Option<&'static TerminalProfile> {
    DEFAULT_TERMINAL_PROFILES
        .iter()
        .find(|profile| profile.id == id)
}

fn substituted(command: &str, args: &[&str], prompt: &str) -> ResolvedCommand {
    substitute_prompt(command, Some(&strings(args)), prompt)
}

fn resolved(command: &str, args: &[&str]) -> ResolvedCommand {
    ResolvedCommand {
        command: command.into(),
        args: strings(args),
    }
}

#[test]
fn returns_defaults_when_undefined() {
    let result = resolve_terminal_profiles(None);
    assert_eq!(result.len(), DEFAULT_TERMINAL_PROFILES.len());
    for (found, default) in result.iter().zip(DEFAULT_TERMINAL_PROFILES.iter()) {
        assert!(unchanged(found, default));
    }
}

#[test]
fn returns_an_empty_array_as_is_when_defined_as_empty() {
    assert!(resolve_terminal_profiles(Some(&[])).is_empty());
}

#[test]
fn appends_the_sentinel_to_a_bare_shipped_default() {
    let persisted = [profile(json!({
        "id": "claude", "name": "Claude Code", "command": "claude", "icon": "claude",
    }))];
    let result = resolve_terminal_profiles(Some(&persisted));
    assert_eq!(
        *result[0],
        profile(json!({
            "id": "claude",
            "name": "Claude Code",
            "command": "claude",
            "icon": "claude",
            "args": [PROMPT_SENTINEL],
        }))
    );
}

#[test]
fn appends_the_sentinel_for_a_generated_id_keying_on_the_command_instead() {
    let persisted = [named(
        "profile_1739308800000_a1b2c3",
        "Codex",
        "codex",
        Some(&["--yolo"]),
    )];
    assert_eq!(
        first_args(&persisted),
        Some(strings(&["--yolo", PROMPT_SENTINEL]))
    );
}

#[test]
fn appends_the_sentinel_after_the_users_own_args_preserving_them() {
    let persisted = [named("codex", "Codex", "codex", Some(&["--yolo"]))];
    assert_eq!(
        first_args(&persisted),
        Some(strings(&["--yolo", PROMPT_SENTINEL]))
    );
}

#[test]
fn appends_the_sentinel_for_an_absolute_path_to_a_known_agent() {
    let persisted = [named(
        "profile_1739308800001_d4e5f6",
        "Codex",
        "/usr/local/bin/codex",
        None,
    )];
    assert_eq!(first_args(&persisted), Some(strings(&[PROMPT_SENTINEL])));
}

#[test]
fn appends_the_sentinel_for_a_windows_shaped_command_with_an_extension() {
    let persisted = [named(
        "profile_1739308800002_g7h8i9",
        "Claude Code",
        "C:\\Program Files\\nodejs\\claude.cmd",
        None,
    )];
    assert_eq!(first_args(&persisted), Some(strings(&[PROMPT_SENTINEL])));
}

#[test]
fn does_not_append_when_the_profile_already_carries_a_sentinel() {
    let persisted = [named(
        "codex",
        "Codex",
        "codex",
        Some(&[PROMPT_SENTINEL, "--yolo"]),
    )];
    let result = resolve_terminal_profiles(Some(&persisted));
    assert!(unchanged(&result[0], &persisted[0]));
}

#[test]
fn leaves_a_command_that_is_not_a_known_agent_untouched_whatever_its_id() {
    let persisted = [
        named("zsh-custom", "Zsh", "zsh", None),
        named("claude", "Gemini", "gemini", None),
    ];
    let result = resolve_terminal_profiles(Some(&persisted));
    assert!(unchanged(&result[0], &persisted[0]));
    assert!(unchanged(&result[1], &persisted[1]));
}

#[test]
fn migrates_only_the_matching_entries_in_a_mixed_list_preserving_the_rest_by_reference() {
    let persisted = [
        named("claude", "Claude Code", "claude", None),
        named("profile_1739308800003_j1k2l3", "Gemini", "gemini", None),
    ];
    let result = resolve_terminal_profiles(Some(&persisted));
    assert_eq!(result[0].args, Some(strings(&[PROMPT_SENTINEL])));
    assert!(unchanged(&result[1], &persisted[1]));
}

#[test]
fn default_profiles_include_claude_codex_opencode() {
    for id in ["claude", "codex", "opencode"] {
        assert!(default_by_id(id).is_some(), "{id}");
    }
}

#[test]
fn claude_profile_has_the_correct_icon() {
    assert_eq!(
        default_by_id("claude").unwrap().icon.as_deref(),
        Some("claude")
    );
}

#[test]
fn every_default_profile_takes_a_prompt_and_drops_the_arg_entirely_without_one() {
    for profile in DEFAULT_TERMINAL_PROFILES.iter() {
        assert!(profile_takes_prompt(
            &profile.command,
            profile.args.as_deref()
        ));
        assert_eq!(
            substitute_prompt(&profile.command, profile.args.as_deref(), ""),
            resolved(&profile.command, &[])
        );
    }
}

#[test]
fn ships_the_prompt_form_each_cli_actually_accepts() {
    for id in ["claude", "codex", "pi"] {
        assert_eq!(
            default_by_id(id).unwrap().args,
            Some(strings(&["{{{prompt}}}"]))
        );
    }
    assert_eq!(
        default_by_id("opencode").unwrap().args,
        Some(strings(&["--prompt={{{prompt}}}"]))
    );
}

#[test]
fn adopts_the_right_prompt_form_per_command_not_a_blanket_trailing_positional() {
    let opencode = [named("profile_generated", "OpenCode", "opencode", None)];
    assert_eq!(
        first_args(&opencode),
        Some(strings(&["--prompt={{{prompt}}}"]))
    );

    let pi = [named(
        "profile_generated",
        "Pi",
        "pi",
        Some(&["--thinking", "high"]),
    )];
    assert_eq!(
        first_args(&pi),
        Some(strings(&["--thinking", "high", "{{{prompt}}}"]))
    );
}

#[test]
fn does_not_adopt_when_a_subcommand_follows_global_options() {
    let rows: [(&str, &[&str]); 2] = [
        ("codex", &["--profile", "work", "login"]),
        ("opencode", &["--model", "anthropic/claude", "run"]),
    ];
    for (command, args) in rows {
        let persisted = [named("profile_generated", command, command, Some(args))];
        let result = resolve_terminal_profiles(Some(&persisted));
        assert!(unchanged(&result[0], &persisted[0]), "{command}");
    }
}

#[test]
fn adopts_when_global_options_are_the_only_existing_args() {
    let rows: [(&str, &[&str]); 3] = [
        ("codex", &["--profile", "work"]),
        ("opencode", &["--model", "anthropic/claude"]),
        ("pi", &["--thinking", "high"]),
    ];
    for (command, args) in rows {
        let persisted = [named("profile_generated", command, command, Some(args))];
        let found = first_args(&persisted).unwrap();
        assert_eq!(found.len(), args.len() + 1, "{command}");
        assert_eq!(found[..args.len()], strings(args), "{command}");
        assert!(found[args.len()].contains("{{{prompt}}}"), "{command}");
    }
}

#[test]
fn codex_profile_has_the_correct_icon() {
    assert_eq!(
        default_by_id("codex").unwrap().icon.as_deref(),
        Some("codex")
    );
}

#[test]
fn opencode_profile_has_the_correct_icon() {
    assert_eq!(
        default_by_id("opencode").unwrap().icon.as_deref(),
        Some("opencode")
    );
}

#[test]
fn guesses_the_icon_from_the_command() {
    for (command, expected) in [
        ("claude", "claude"),
        ("codex", "codex"),
        ("opencode", "opencode"),
        ("copilot", "copilot"),
        ("kiro", "kiro"),
        ("omp", "omp"),
        ("pi", "pi"),
        ("gemini", "gemini"),
        ("cursor", "cursor"),
        ("goose", "goose"),
        ("grok", "grok"),
        ("kimi", "kimi"),
        ("Claude", "claude"),
        ("CODEX", "codex"),
        ("/usr/local/bin/claude", "claude"),
        ("C:\\\\Program Files\\\\Codex\\\\codex.exe", "codex"),
        ("/usr/local/bin/gemini", "gemini"),
        ("agy", "agy"),
        ("/usr/local/bin/agy", "agy"),
        ("cursor-agent", "cursor"),
        ("/usr/local/bin/cursor-agent", "cursor"),
    ] {
        assert_eq!(
            guess_terminal_profile_icon(command),
            Some(expected),
            "{command}"
        );
    }
}

#[test]
fn returns_undefined_for_unknown_commands() {
    for command in ["zsh", "bash", "fish", "", "/usr/bin/foo", "cursor-tool"] {
        assert_eq!(guess_terminal_profile_icon(command), None, "{command}");
    }
}

fn icon_of(command: &str, icon: Option<&str>) -> Option<String> {
    let mut value = json!({ "id": "1", "name": "Foo", "command": command });
    if let Some(icon) = icon {
        value["icon"] = json!(icon);
    }
    terminal_profile_icon(&profile(value)).map(str::to_owned)
}

#[test]
fn returns_the_explicit_icon_when_set() {
    assert_eq!(icon_of("zsh", Some("claude")).as_deref(), Some("claude"));
}

#[test]
fn guesses_the_icon_when_none_is_set() {
    assert_eq!(icon_of("claude", None).as_deref(), Some("claude"));
}

#[test]
fn shows_the_cursor_icon_for_a_profile_created_in_settings_with_the_cursor_cli() {
    let cursor = named(
        "profile_1",
        "Cursor",
        "cursor-agent",
        Some(&[PROMPT_SENTINEL]),
    );
    assert_eq!(terminal_profile_icon(&cursor), Some("cursor"));
}

#[test]
fn keeps_an_explicit_icon_over_the_cursor_cli_guess() {
    assert_eq!(
        icon_of("cursor-agent", Some("claude")).as_deref(),
        Some("claude")
    );
}

#[test]
fn returns_undefined_when_no_icon_is_set_and_command_is_unknown() {
    assert_eq!(icon_of("zsh", None), None);
}

#[test]
fn is_true_when_the_sentinel_is_a_standalone_arg() {
    assert!(profile_takes_prompt(
        "claude",
        Some(&strings(&[PROMPT_SENTINEL]))
    ));
}

#[test]
fn is_true_when_the_sentinel_is_embedded_inside_a_larger_arg() {
    let args = strings(&["-c", &format!("echo {PROMPT_SENTINEL}")]);
    assert!(profile_takes_prompt("sh", Some(&args)));
}

#[test]
fn is_true_when_the_sentinel_is_in_the_command() {
    assert!(profile_takes_prompt(
        &format!("run {PROMPT_SENTINEL}"),
        None
    ));
}

#[test]
fn is_false_with_no_sentinel_anywhere_including_with_args_omitted() {
    assert!(!profile_takes_prompt(
        "claude",
        Some(&strings(&["--continue"]))
    ));
    assert!(!profile_takes_prompt("zsh", None));
}

#[test]
fn replaces_a_standalone_sentinel_arg_with_the_prompt() {
    assert_eq!(
        substituted("claude", &[PROMPT_SENTINEL], "fix the bug"),
        resolved("claude", &["fix the bug"])
    );
}

#[test]
fn drops_a_sentinel_only_arg_when_the_prompt_is_empty_so_a_bare_command_still_launches() {
    assert_eq!(
        substituted("claude", &[PROMPT_SENTINEL], ""),
        resolved("claude", &[])
    );
}

#[test]
fn substitutes_into_an_embedded_sentinel_rather_than_dropping_the_arg_even_when_empty() {
    let embedded = format!("echo {PROMPT_SENTINEL}");
    assert_eq!(
        substituted("sh", &["-c", &embedded], ""),
        resolved("sh", &["-c", "echo "])
    );
}

#[test]
fn replaces_every_occurrence_in_the_command_and_in_the_args() {
    let command = format!("{PROMPT_SENTINEL}-run");
    let arg = format!("{PROMPT_SENTINEL}/{PROMPT_SENTINEL}");
    assert_eq!(
        substituted(&command, &[&arg], "x"),
        resolved("x-run", &["x/x"])
    );
}

#[test]
fn passes_the_prompt_through_verbatim_with_no_quoting_or_escaping() {
    let prompt = "a \"quoted\" $var; rm -rf";
    assert_eq!(
        substituted("sh", &[PROMPT_SENTINEL], prompt),
        resolved("sh", &[prompt])
    );
}

#[test]
fn normalizes_absent_args_to_an_empty_list() {
    assert_eq!(
        substitute_prompt("zsh", None, "ignored"),
        resolved("zsh", &[])
    );
}

#[test]
fn turns_an_empty_prompt_profile_into_a_spawnable_command_with_no_prompt_argument() {
    let agent = named("agent", "Agent", "agent-cli", Some(&[PROMPT_SENTINEL]));
    assert_eq!(
        resolve_terminal_profile_launch(&agent, ""),
        TerminalProfileLaunch {
            name: "Agent".into(),
            command: "agent-cli".into(),
            args: vec![],
        }
    );
}

#[test]
fn joins_the_command_and_its_args_with_spaces() {
    assert_eq!(
        format_resolved_command(&resolved("/bin/sh", &["-c", "echo hi"])),
        "/bin/sh -c echo hi"
    );
}

#[test]
fn is_just_the_command_when_there_are_no_args() {
    assert_eq!(format_resolved_command(&resolved("zsh", &[])), "zsh");
}
