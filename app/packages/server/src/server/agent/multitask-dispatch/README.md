# Managed dispatch policy

The existing tool catalog composes this public entry before managed child
creation and before a loaded idle child's `send_agent_prompt` dispatch.

An exact `provider/model` remains the per-task choice. An agent-scoped provider
ID selects from that provider's saved helpers only when orchestration is enabled.
Omitting provider selects across enabled saved helpers. When no helpers are
enabled/configured, an omitted or same-provider request inherits the registered
caller's current provider and model. Runtime-reported model takes precedence over
an explicit configured launch model; if neither identifies a model, dispatch
fails with the existing saved-model-unavailable diagnostic. The selected provider
identity is preserved exactly, including account-specific CLI provider IDs.
Ties retain saved order; running, initializing and permission-blocked workers,
including pending creates in other tool sessions, contribute to model load.
Provider discovery, create validation, workspace placement and grants retain their
existing owners. A configured helper unavailable under its existing host owner,
or a provider-only request outside the enabled helper selection, fails rather
than guessing another provider/model. Top-level creation still needs an explicit
pair. Disabled saved helpers remain saved and unselected.

Managed dispatch has no default worker-count or concurrency cap. An explicit
`orchestration.maxConcurrentWorkers` limits active managed children of the caller;
null means unlimited. If the new field is absent, an explicitly saved legacy
`maxWorkers` remains effective. The parent's `amble.dispatch.max-workers` label
can lower the effective limit; a child cannot raise it through create labels.
Positive safe integers are accepted without a product ceiling. Idle/error/closed
workers release capacity unless they still have pending permissions; running-child
follow-ups add no worker. Configured saturation still returns the existing
dispatch-limit diagnostic; this policy does not persist a queue of assignments.

Settings advertises the new control only with `multitaskUnlimitedConcurrency`.
Legacy wire values retain the 1–10 shape for older clients, and an old client's
explicit limit edit updates the new effective limit too. See ADR-0065 and
`docs/implementation/multitask-execution-20261009.md` in the repository root.

For a safe targeted follow-up, pass `activeTurnBehavior: "steer"` to
`send_agent_prompt`. The existing host uses native multitask steering and never
replaces the active turn or clears pending input. Unsupported steering and pending
questions return their existing diagnostic; idle agents start normally. Omitted
behavior and explicit `"interrupt"` retain interruption/replacement. This tool does
not queue a follow-up.

`amble.dispatch.ownership` contains a JSON array of `{kind,value}` claims:
`file`, `worktree`, `process` or `port`. File/worktree values resolve lexically
from the dispatch cwd and conflict with matching or enclosing path claims.
Process/port values are exact host-wide identifiers. Stored labels make the claim
reviewable; pending reservations prevent concurrent tool calls from accepting an
overlap. Claims expire for scheduling when the worker becomes inactive.

Claims are cooperation metadata. They do not sandbox files, allocate ports,
create worktrees, terminate processes, inspect actual resource use or change
permission modes. Symlink aliases are not resolved. For legacy create-worktree
requests, relative claims use the pre-creation cwd; use an explicit already-created
workspace to claim its exact checkout. Provider-native children, direct session
starts and an unloaded persisted worker's resume retain their existing owners
and are outside this tool policy. Host-wide enforcement needs composition in
the root-owned run admission owner; do not claim it from these tool checks.
