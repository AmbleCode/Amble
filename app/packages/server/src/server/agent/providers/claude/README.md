# Claude native accounts and continuation

`index.ts` exposes the adapter and native account identity/continuation seams to
provider composition. `continuation.ts` accepts only host-known configuration
homes and retained managed account directories. It validates an opaque home
digest, session UUID, canonical directory/file containment and exact project cwd
in bounded native JSONL records. Client account inputs cannot supply a path.

Managed profiles get separate `CLAUDE_CONFIG_DIR` values and suppress inherited
API/token/cloud routing variables. Existing setup owns `auth status` and `auth login`.
The native CLI owns all credentials, including configuration-specific macOS Keychain
entries; Amble neither reads nor copies them into client state.

The selected adapter resumes the checked original transcript path with its own
runtime environment. Claude continues writing that origin transcript, so persistence
retains its original home identity until a new native session is created. Parent and
sidechain history use the same native origin. Switching starts no query and replays
no failed prompt. Quota/auth failures remain recognizable to the existing manager's
separate account pool. Cross-account failure messages redact paths and stderr;
missing native history keeps the original handle and history available for recovery.

Conversation rewind uses the existing SDK's native fork operation in an isolated
Node process with the checked origin configuration directory and project. It never
changes the daemon's ambient environment. The fork's identity/project are checked
before rebinding the session, history and persistence to that origin. File rewind
continues through the selected native query. Source history remains intact.

`continuation.test.ts` covers known-home/project/identity denial, linked-directory
escape, alternate authentication, exact history, native query binding and safe recovery.
The adjacent `claude-account-continuation.local.e2e.test.ts` drives a real CLI with
synthetic history and a local slash command, isolated homes and a loopback-only fake
API endpoint. Its native result has zero model turns, API duration and cost. It proves
native parsing/writing on Windows; it does not prove real OAuth, inference, macOS or
installed-client acceptance.

## Idle runtime release

`ClaudeAgentSession.getIdleRuntimeReleaseSafety()` supplies provider evidence to the
host's 24-hour idle policy. It starts no query and changes no lifecycle state. A safe
runtime needs an authoritative `session_state_changed: idle`, complete root Stop-hook
snapshots with no background tasks or session cron watches, settled task/tool/command
observations, no native active goal, and the latest primary assistant UUID in a complete
native transcript write. Pending permissions, steers, interruption, compaction and SDK
control operations retain ownership. Tracking includes tasks hidden from the subagent UI:
background Bash, Monitor, workflows, nested children and `skip_transcript` tasks.

Observations belong to one query and reset on query recreation; old hook/pump callbacks
cannot complete the replacement query's safety state. Hooks remain observation-only.
Cancelled foreground work stays unsafe until native terminal evidence arrives; UI
cancellation is insufficient. Native persistence is checked read-only within a 1 MiB tail;
missing, stale, partial, malformed or unreadable evidence returns `unknown`. Ephemeral
sessions and inference-only sessions with disabled hooks retain their existing behavior.
Older CLIs missing the Stop fields or runtime idle signal also retain their runtime.

History-purpose resumes list cached or adapter-known commands (initially `rewind`)
without creating a query. An explicit prompt enables ordinary interactive behavior.
Replay buffers do not count as live background work; saved chat remains available.
Named account sessions use the shared provider wrapper's bound safety-method forwarding.
The host owns admission/release coordination, managed goals/children, timer and cleanup
failure policy. Provider fixtures do not establish installed or physical-device acceptance.

## Configured command version probes

Model version gates trust a `x.y.z (Claude Code)` banner from the configured command.
A wrapper's own version uses the existing unknown-version catalog fallback, preserving
curated models and explicit selections. The shared parser and model manifest retain their
existing owners. Probe execution still uses the configured launcher, environment, timeout
and cancellation. The owning agent/model tests use isolated Node fixtures; they do not
establish installed wrapper, provider inference or release acceptance.
