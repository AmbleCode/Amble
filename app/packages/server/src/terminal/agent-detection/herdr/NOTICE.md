# Herdr agent-detection material

## Source

Herdr — https://github.com/herdrdev/herdr — release `v0.9.5`
(commit `2ecf19a92fc3a7fff75b6ce3655ef04f4625ec01`, 2026-10-14).

Herdr is licensed under the Apache License, Version 2.0. The licence text is
copied unchanged to `LICENSE-Apache-2.0` beside this notice. Herdr was
relicensed to Apache-2.0 on 2026-07-22 (commit `cd5ea1be`); only material from
`v0.9.5`, after that relicense, is used here.

## Copied files

These files are copied from `v0.9.5` and keep the upstream rule data unchanged.
Each carries a provenance header comment.

- `../manifests/amp.toml` ← `src/detect/manifests/amp.toml`
- `../manifests/antigravity.toml` ← `src/detect/manifests/antigravity.toml`
- `../manifests/claude.toml` ← `src/detect/manifests/claude.toml`
- `../manifests/cline.toml` ← `src/detect/manifests/cline.toml`
- `../manifests/codex.toml` ← `src/detect/manifests/codex.toml`
- `../manifests/cursor.toml` ← `src/detect/manifests/cursor.toml`
- `../manifests/devin.toml` ← `src/detect/manifests/devin.toml`
- `../manifests/droid.toml` ← `src/detect/manifests/droid.toml`
- `../manifests/gemini.toml` ← `src/detect/manifests/gemini.toml`
- `../manifests/github-copilot.toml` ← `src/detect/manifests/github-copilot.toml`
- `../manifests/grok.toml` ← `src/detect/manifests/grok.toml`
- `../manifests/hermes.toml` ← `src/detect/manifests/hermes.toml`
- `../manifests/kilo.toml` ← `src/detect/manifests/kilo.toml`
- `../manifests/kimi.toml` ← `src/detect/manifests/kimi.toml`
- `../manifests/kiro.toml` ← `src/detect/manifests/kiro.toml`
- `../manifests/letta.toml` ← `src/detect/manifests/letta.toml`
- `../manifests/maki.toml` ← `src/detect/manifests/maki.toml`
- `../manifests/muse.toml` ← `src/detect/manifests/muse.toml`
- `../manifests/opencode.toml` ← `src/detect/manifests/opencode.toml`
- `../manifests/pi.toml` ← `src/detect/manifests/pi.toml`
- `../manifests/qodercli.toml` ← `src/detect/manifests/qodercli.toml`
- `../manifests/qwen.toml` ← `src/detect/manifests/qwen.toml`
- `LICENSE-Apache-2.0` ← `LICENSE`

`../bundled-manifests.ts` is generated from the copied TOML files so the
terminal worker bundle carries them without filesystem access at runtime.

## Adapted material

These files adapt the named Herdr modules or assets for Amble. Each changed or
new file carries the Amble Contributors change notice where the format allows
a comment.

- `../manifest-parser.ts` and `../manifest-engine.ts` adapt
  `src/detect/manifest.rs` (rule evaluation, matcher gates, screen regions,
  `explain` output shape and `osc_title`/`osc_progress` inputs). Amble uses a
  small TOML subset parser instead of `serde`, JavaScript regular expressions
  with Rust inline flags and `\A`/`\z` / `\x{...}` translated, and
  case-insensitive `contains` matching.
- `../agents.ts` adapts agent labels, aliases and wrapped-process recognition
  from `src/detect/mod.rs` (`identify_agent`, Muse's versioned `muse-bin-*`
  binary, Node/Bun/Python wrappers). Amble keeps the 24-agent vocabulary and
  the 22 screen-manifest agents.
- `../agent-process.ts` adapts the foreground process/job lookup idea from
  `src/platform/` to Amble's node-pty shell processes, with one shared
  process-table snapshot per terminal host.
- `../terminal-agent-detector.ts` adapts the live terminal-tail polling model
  from `src/detect/mod.rs` to Amble's `TerminalActivityTracker`: `working` maps
  to `working`, `blocked` maps to `attention`/`needs_input`, `idle` maps to
  `idle` (which records finished attention after a working turn), and
  `skip_state_update` leaves the state unchanged.
- `../../terminal/agent-hooks/grok/grok.ts` adapts the Grok hook integration
  from `src/integration/targets.rs` (`install_grok`) and
  `src/integration/assets/grok/herdr-agent-state.{sh,ps1}`. The self-contained
  `~/.grok/hooks/*.json` layout and Claude-compatible hook shape are kept;
  Herdr's session-id socket report is replaced by Amble's `hooks grok <event>`
  terminal-activity command, gated on Amble terminal environment variables and
  installed only when the existing opt-in terminal agent hook setting is on.

The Apache-2.0 notice and attribution apply to the copied and adapted Herdr
material listed here. Amble's own changes remain under the Apache-2.0 licence
of this repository.
