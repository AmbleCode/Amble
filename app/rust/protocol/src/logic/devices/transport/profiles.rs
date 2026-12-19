//! `terminal-profiles.ts`: terminal launch profiles and the prompt placeholder.

use std::borrow::Cow;
use std::sync::LazyLock;

use crate::generated::terminal_profile::TerminalProfile;

/// Marks where a typed prompt goes inside a profile's `command` or `args`.
pub const PROMPT_SENTINEL: &str = "{{{prompt}}}";

/// `provider-icon-names.ts`: built in, ACP, then terminal profile icons.
const KNOWN_PROVIDER_ICON_NAMES: &[&str] = &[
    "antigravity",
    "claude",
    "codex",
    "copilot",
    "kiro",
    "minimax",
    "omp",
    "opencode",
    "pi",
    "amp-acp",
    "auggie",
    "autohand",
    "cline",
    "codebuddy-code",
    "codewhale",
    "cortex-code",
    "corust-agent",
    "crow-cli",
    "cursor",
    "deepagents",
    "devin",
    "dimcode",
    "dirac",
    "factory-droid",
    "fast-agent",
    "fx",
    "gemini",
    "gjc",
    "glm-acp-agent",
    "goose",
    "grok",
    "hermes",
    "hoplite",
    "junie",
    "kilo",
    "kimi",
    "minimax-code",
    "minion-code",
    "mistral-vibe",
    "nova",
    "poolside",
    "qoder",
    "qwen-code",
    "sigit",
    "stakpak",
    "traecli",
    "vtcode",
    "agy",
];

/// CLIs whose binary is not named after their icon.
const COMMAND_ICON_ALIASES: &[(&str, &str)] = &[("cursor-agent", "cursor")];

fn default_profile(id: &str, name: &str, arg: String) -> TerminalProfile {
    TerminalProfile {
        id: id.to_owned(),
        name: name.to_owned(),
        command: id.to_owned(),
        args: Some(vec![arg]),
        icon: Some(id.to_owned()),
        extra: serde_json::Map::new(),
    }
}

pub static DEFAULT_TERMINAL_PROFILES: LazyLock<Vec<TerminalProfile>> = LazyLock::new(|| {
    let sentinel = || PROMPT_SENTINEL.to_owned();
    vec![
        default_profile("claude", "Claude Code", sentinel()),
        default_profile("codex", "Codex", sentinel()),
        // opencode's positional is the project directory, so its prompt is a flag.
        default_profile(
            "opencode",
            "OpenCode",
            format!("--prompt={PROMPT_SENTINEL}"),
        ),
        default_profile("pi", "Pi", sentinel()),
    ]
});

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct ResolvedCommand {
    pub command: String,
    pub args: Vec<String>,
}

/// True when the placeholder appears anywhere in `command` or an argument.
pub fn profile_takes_prompt(command: &str, args: Option<&[String]>) -> bool {
    command.contains(PROMPT_SENTINEL)
        || args
            .unwrap_or_default()
            .iter()
            .any(|arg| arg.contains(PROMPT_SENTINEL))
}

/// An argument that exists only to carry a prompt: alone, or as an option's whole value.
fn is_prompt_only_arg(arg: &str) -> bool {
    arg == PROMPT_SENTINEL
        || arg
            .split_once('=')
            .is_some_and(|(option, value)| !option.is_empty() && value == PROMPT_SENTINEL)
}

/// Replaces every placeholder, dropping prompt-only arguments when there is no prompt.
pub fn substitute_prompt(command: &str, args: Option<&[String]>, prompt: &str) -> ResolvedCommand {
    ResolvedCommand {
        command: command.replace(PROMPT_SENTINEL, prompt),
        args: args
            .unwrap_or_default()
            .iter()
            .filter(|arg| !(prompt.is_empty() && is_prompt_only_arg(arg)))
            .map(|arg| arg.replace(PROMPT_SENTINEL, prompt))
            .collect(),
    }
}

/// Human-readable preview of the resolved command.
pub fn format_resolved_command(resolved: &ResolvedCommand) -> String {
    std::iter::once(&resolved.command)
        .chain(&resolved.args)
        .map(String::as_str)
        .collect::<Vec<_>>()
        .join(" ")
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct TerminalProfileLaunch {
    pub name: String,
    pub command: String,
    pub args: Vec<String>,
}

/// What to spawn for a profile.
pub fn resolve_terminal_profile_launch(
    profile: &TerminalProfile,
    prompt: &str,
) -> TerminalProfileLaunch {
    let resolved = substitute_prompt(&profile.command, profile.args.as_deref(), prompt);
    TerminalProfileLaunch {
        name: profile.name.clone(),
        command: resolved.command,
        args: resolved.args,
    }
}

fn command_base_name(command: &str) -> String {
    let start = command.rfind(['/', '\\']).map_or(0, |index| index + 1);
    let mut base = command[start..].to_lowercase();
    if let Some(dot) = base.find('.').filter(|dot| *dot > 0) {
        base.truncate(dot);
    }
    base
}

pub fn guess_terminal_profile_icon(command: &str) -> Option<&'static str> {
    let base = command_base_name(command);
    let alias = COMMAND_ICON_ALIASES
        .iter()
        .find(|(name, _)| *name == base)
        .map(|(_, icon)| *icon);
    alias.or_else(|| {
        KNOWN_PROVIDER_ICON_NAMES
            .iter()
            .copied()
            .find(|name| *name == base)
    })
}

pub fn terminal_profile_icon(profile: &TerminalProfile) -> Option<&str> {
    profile
        .icon
        .as_deref()
        .or_else(|| guess_terminal_profile_icon(&profile.command))
}

/// Global options of each shipped CLI whose next argument is a value, not a positional.
fn options_with_values(command: &str) -> &'static str {
    match command {
        "claude" => {
            "--add-dir --agent --agents --allowed-tools --allowedTools --append-system-prompt \
             --betas --debug-file --disallowed-tools --disallowedTools --effort --fallback-model \
             --file --input-format --json-schema --max-budget-usd --mcp-config --model --name \
             --output-format --permission-mode --plugin-dir --plugin-url \
             --remote-control-session-name-prefix --settings --system-prompt \
             --system-prompt-file --tools -n"
        }
        "codex" => {
            "--add-dir --ask-for-approval --cd --config --disable --enable --image \
             --local-provider --model --profile --remote --remote-auth-token-env --sandbox -C -a \
             -c -i -m -p -s"
        }
        "opencode" => {
            "--agent --cors --hostname --log-level --mdns-domain --model --port --prompt \
             --replay-limit --session -m -s"
        }
        "pi" => {
            "--api-key --append-system-prompt --exclude-tools --export --extension --fork --mode \
             --model --models --name --prompt-template --provider --session --session-dir \
             --session-id --skill --system-prompt --theme --thinking --tools -e -n -t -xt"
        }
        _ => "",
    }
}

fn has_positional_arg(command: &str, args: &[String]) -> bool {
    let options = options_with_values(command);
    let mut expects_value = false;
    for arg in args {
        if expects_value {
            expects_value = false;
            continue;
        }
        if arg == "--" || !arg.starts_with('-') {
            return true;
        }
        expects_value =
            !arg.contains('=') && options.split_whitespace().any(|option| option == arg);
    }
    false
}

/// Profiles saved before the placeholder existed gain it on read.
fn adopt_prompt_sentinel(profile: &TerminalProfile) -> Cow<'_, TerminalProfile> {
    let command = command_base_name(&profile.command);
    let prompt_args: Vec<&String> = DEFAULT_TERMINAL_PROFILES
        .iter()
        .filter(|default| command_base_name(&default.command) == command)
        .flat_map(|default| default.args.iter().flatten())
        .filter(|arg| arg.contains(PROMPT_SENTINEL))
        .collect();
    let args = profile.args.as_deref().unwrap_or_default();
    if prompt_args.is_empty()
        || profile_takes_prompt(&profile.command, Some(args))
        || has_positional_arg(&command, args)
    {
        return Cow::Borrowed(profile);
    }
    let mut adopted = profile.clone();
    adopted.args = Some(args.iter().chain(prompt_args).cloned().collect());
    Cow::Owned(adopted)
}

/// An unchanged profile is returned borrowed.
pub fn resolve_terminal_profiles(
    terminal_profiles: Option<&[TerminalProfile]>,
) -> Vec<Cow<'_, TerminalProfile>> {
    match terminal_profiles {
        None => DEFAULT_TERMINAL_PROFILES
            .iter()
            .map(Cow::Borrowed)
            .collect(),
        Some(profiles) => profiles.iter().map(adopt_prompt_sentinel).collect(),
    }
}
