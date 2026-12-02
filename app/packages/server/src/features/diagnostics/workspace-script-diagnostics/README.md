# Workspace script execution diagnostics

`WorkspaceScriptRuntimeStore` assigns a fresh opaque `executionId` when a configured
script starts. `worktree-bootstrap` attaches terminal output before sending that
script's command. The daemon retains the most recent 20 runs per workspace and
script, with a 200-run host-wide ceiling and a 64 KiB UTF-8 tail per run. A
terminal write fence captures the last output chunk after shell command
completion; an exited terminal is released after a bounded timeout. The record
contains timestamps, exit status, two safe lifecycle events, and explicit
transcript availability and truncation. It does not retain the process or the
terminal session after completion. History is in memory and disappears when the
daemon restarts or the workspace is removed.

Terminal kill/kill-and-wait operations mark internal shutdown intent before
signaling the process. The worker and launcher carry that intent to the runtime
store, which uses a null current status code for a requested shutdown while
retaining the raw OS exit code in exact-run history. Ordinary nonzero exits stay
failures. An unconfirmed kill retains its existing error and retry behavior.
This adds no public field or permission. See the
[exit-status record](../../../../../../docs/implementation/script-exit-status-20261017.md).

The additive `workspace.script.execution.list/get` RPCs are advertised through
`server_info.features.workspaceScriptExecutions`. The client supplies both the
workspace and script identity; `get` checks the exact execution ID against
them. Both operations require `workspace.read`. A developer session additionally
requires an approved workspace and configured service, and the response hides
the terminal ID. An app-only viewer has no `workspace.read` grant. Revocation
disposes the developer session before any delayed response can be delivered.

Older hosts omit the feature bit and execution ID. Older clients continue to
parse script status because the new field is optional; the new RPCs are only
sent by capable clients to capable hosts.
