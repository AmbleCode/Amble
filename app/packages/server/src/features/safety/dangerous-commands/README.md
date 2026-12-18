# Dangerous-command floor

Reads a shell command the way a shell would and sorts it into `hardline` (no recovery path: always asks,
in every mode, one-time answers only) or `dangerous` (a warning in the prompt). It never blocks. Decision and
limits: ADR-0230.

- `shell-parse.ts`, `wrappers.ts`: quoting, chains, substitutions, wrapper peeling, `sh -c` payloads.
- `classify.ts`: the rule tables (`ruleId` is what the owner exempts).
- `floor.ts`: owner policy (`dangerous-commands.json` in the Amble home, or `AMBLE_DANGEROUS_COMMAND_FLOOR=off`),
  request annotation, response clamp, and the Settings snapshot/save (`inspectFloorPolicy`, `saveFloorMode`).
  A save keeps `allowRules` and unknown keys, writes atomically, and refuses an unreadable file.
- `apply.ts`: the seam `AgentManager.onStreamPermissionRequested` calls. `claude-hook.ts`, `is-floored.ts`: the Claude
  provider seams (Bash `PreToolUse` `ask`, no auto-approve in bypass mode). `AgentManager.respondToPermission` calls
  `clampResponse`.
- `settings.ts`: the `dangerous.commands.get_policy.*` / `set_policy.*` seam that `HostSettingsSession` (a core
  file) dispatches to. Owner only, next to the other host settings; no agent tool reaches it.

OpenCode names a shell command only in the request's `patterns`, so the floor reads it from there. In
OpenCode's auto-accept mode the adapter answers requests itself; `isFlooredRequest` keeps a floored command
for a person.

A heredoc body that is piped on into a shell (`cat <<EOF | bash`) is classified as that shell's script.
Not covered: a heredoc opened inside a subshell or brace group (`(cat <<EOF) | bash`), and a pipe that
ends the line before the body (`cat <<EOF |`, body, then `bash`).

Tests: `piped-heredoc.test.ts`, `classify.test.ts` (including quoting, env-prefix, wrapper and chaining bypasses), `floor.test.ts`
(policy, the Settings snapshot/save, annotation, clamp, Claude seams).
