# Provider instruction delivery

The public `index.ts` exposes native Copilot instruction, AGY history and Grok Build
ACP session-meta preparation with a small runtime transport report. Copilot and Grok
consume the existing runtime-only `systemPrompt` and `daemonAppendSystemPrompt` fields;
AGY consumes only `accountForkContext`. The caller retains document
validation, current host guidance, capability/runtime map composition and project
authorization. No optional skill is required by this transport.

Native Grok Build CLI launches (`grok agent ... stdio`) receive the exact combined
`systemPrompt` and `daemonAppendSystemPrompt` in the documented ACP session
`_meta.rules` field on `session/new`, `session/load` and `session/resume`. The rules
append to Grok's own system prompt and never enter user prompts, workspace files or
the environment. Wrappers, scripts and non-native commands remain unsupported. The
runtime report uses `channel: "native-session-meta"`; as with every channel, native
model consumption and same-turn compaction remain explicitly `unverified`. MCP servers
are still delivered on the same ACP session request (`session/new`, `session/load`
or `session/resume`) in the standard ACP `mcpServers` array, including HTTP header and
stdio environment arrays for strict Grok validation.

Copilot's default/append launch receives an exclusive session-owned temporary
`AGENTS.md` through `COPILOT_CUSTOM_INSTRUCTIONS_DIRS`. Existing instruction
directories and selected-account environment survive. This uses the native
custom-instruction file contract, not an ACP system field, metadata extension or
user prompt prefix. It does not write a project, account home, saved settings or
native history. Each create/load/resume prepares current text separately.
Availability/catalog probes do not prepare files. `--no-custom-instructions`
and arbitrary replacement commands retain their behavior and report unsupported
delivery; no alternate prompt injection is attempted.

Native Antigravity commands (`agy`/`agy.exe`, case-insensitive basename, with an
`acp` argument) receive a session-owned `--add-dir` directory for saved-history
handoffs. `history.md` preserves the complete supplied context. `AGENTS.md`
contains it verbatim up to 22,000 UTF-8 bytes; larger contexts retain the preamble,
an absolute pointer to `history.md` and the newest whole history lines that fit.
AGY truncates each rule file at 24,000 bytes from the head and has a 20,000-token
aggregate rules budget. If the context contains `@[label](path)` include syntax,
only the preamble and pointer enter `AGENTS.md`, preventing history from expanding
rule-file includes. History is never escaped or rewritten. Other system/daemon
guidance is not delivered to AGY. With no handoff, or for arbitrary wrappers,
delivery remains unsupported and creates no directory or launch arguments.

ACP owns disposal after the provider's `close` event, when its streams have
closed. Spawn/initialize failure cleans the owned directory. A kill/stream-close
timeout retains the file and child ownership for a later close retry. Preparation
errors are bounded, carry `PROVIDER_INSTRUCTIONS_PREPARATION_FAILED` and omit
underlying source/path details. Temporary paths and contents do not enter status
or persistence. A host crash may leave a temporary directory; this module does
not sweep other sessions' files.

`AgentRuntimeInfo.extra["amble.instructionDelivery"]` reports version 1 and session
scope. `configured` means that the native instruction file and launch overlay
were prepared; `provider-owned` means that prepared text was supplied through the
plugin `session.open.config.systemPrompt` boundary. Generic ACP remains unsupported
apart from the narrowly selected native AGY history channel.
After a successful provider continuation, AgentManager keeps the ordinary
"Continued on …" notice and adds a warning only when the new session explicitly
reports `unsupported`: the connection starts without earlier messages, while the
full history remains saved in the chat. Configured delivery or an absent report
adds no warning. This reads the registered runtime snapshot without a new probe.
Neither plugin configuration, `_meta._amble`, first-user-message prefixes,
compaction events nor a provider version establish native consumption, stronger
instruction authority or same-turn retention. Native consumption and same-turn
compaction are explicitly `unverified`. Keep current permission, native history,
mode, account and MCP owners; guidance grants no authority.

Copilot's file channel is scoped to its configured root session. Provider-owned
subagents do not universally inherit additional directories. Amble-managed child
sessions retain their own preparation. Generic ACP/plugin users can use existing
Amble tools that are actually registered and the feature's exact app entry point;
an unsupported instruction channel does not justify switching providers, changing
permissions, modifying user instruction files or fabricating an execution API.

Qualification: pinned server ACP SDK 0.17.1 has no standard system field. The
managed Copilot recipe pins 1.0.83; that installed package's static native help
documents the comma-separated environment variable. No inference was run. Its
separately auto-updated executable was not identified from package metadata.
GitHub's [custom-instruction contract](https://docs.github.com/en/copilot/how-tos/copilot-cli/customize-copilot/add-custom-instructions)
documents additional directories, native file merging without general precedence,
and normal process restart/resume for refresh. The [CLI reference](https://docs.github.com/en/copilot/reference/copilot-cli-reference/cli-command-reference)
documents the disable flag and native-child limits. This establishes a supported
configuration path; current native load, compliance and same-turn compaction need
separate provider-specific acceptance. No live paid run is part of these checks.

Tests exercise exact text/env isolation, refresh, filesystem failure, actual
in-memory ACP NDJSON, unchanged user requests and MCP/account configuration,
explicit permission denial, initialization cleanup and shutdown timeout recovery.
The existing generic ACP negative qualification remains. Plugin tests qualify
only the trusted plugin boundary, without upgrading bundled first-turn prefix or
ACP metadata behavior to system semantics.

`agy-instructions.real.e2e.test.ts` is an opt-in live qualification guard against
an AGY release that stops loading rules from added directories. It prepares a
unique codeword in fake fork history and uses raw ACP JSON-RPC stdio to compare
one session with `--add-dir` against a fresh control without it. Both prompts
forbid tools; permission requests are cancelled. Each child is terminated and its
streams closed before instruction cleanup. The test uses the existing
`~/.gemini/antigravity-amble` profile only if that directory exists, otherwise the
default AGY profile. It requires `agy` on PATH and `AMBLE_LIVE_AGY=1`, and makes
**two real model requests using your own AGY sign-in**. Without either prerequisite
it skips with a reason and makes no model request. The `.real.e2e.test.ts` name
excludes it from the default e2e command and includes it in
`npm run test:integration:real`. To run only this file from `app/packages/server`
in PowerShell:

```powershell
$env:AMBLE_LIVE_AGY = '1'
npx vitest run src/features/providers/provider-instruction-delivery/agy-instructions.real.e2e.test.ts --bail=1
Remove-Item Env:AMBLE_LIVE_AGY
```

Copilot native instruction files can interpret `@path` imports. No pinned inert-file or
precise import grammar is qualified. This implementation conservatively reports
`PROVIDER_INSTRUCTIONS_FILE_SYNTAX_UNSUPPORTED` for **any raw `@` character** in
the prepared text, including email addresses, inline/bulleted/quoted references
and CRLF content. Copilot preparation creates no instruction directory/overlay and preserves the
original configuration without escaping or rewriting it. This guard deliberately
prefers an unsupported result; it does not prove general native read confinement.
