# Remote models

This feature routes bounded model inference between authorized Amble hosts. The
broker pins each request to the selected source server, provider, and model. A
route is retired when its grant, source connection, or broker lifetime ends.
`host-features.ts` is what the host advertises (`remoteModels`, and
`remoteModelTerminalTools` when the terminal owner is composed). Without it every
client says to update the computer; `host-advertisement.test.ts` covers it on a real daemon.
The execution host requires `daemon.manage` to save selections or register
routes. A source host admits an Owner or, when its models policy allows it, a
Developer for discovery and inference only. Developer discovery never returns
the source host's own saved selections.
The source host applies its model grant to Developer catalogue replies, agent
creation and model changes as well as source inference. An exact-model entry
admits that model; a whole-provider entry admits its current and future models.
An omitted model requires a whole-provider entry. Owners are unrestricted.
The lending service owns per-principal concurrent and lender-local-day request
limits, active requests, Stop, and metadata-only history. A daily-limit failure
uses `REMOTE_MODEL_LIMIT_REACHED` only when the client advertised support;
older clients receive `REMOTE_MODEL_DENIED`. Grant removal is rechecked during
inference, and pairing removal cancels active work.
For a normal source completion, the host waits up to 10 seconds for that
subscription's queued outbound authorization before releasing it. This keeps
an asynchronously filtered Developer result from being discarded by immediate
teardown. The wait is a delivery-ordering barrier, not a receipt from the
borrower. Explicit cancellation, disconnect, and revocation still release the
subscription immediately and discard queued output.

The execution host stores a managed provider and an optional native OpenCode
provider per source computer. The app sends each
computer's display label with the selection, so the provider is named after that
computer; a selection without a label falls back to the server id. Every model
selected from that computer is a model of the provider, and a session binds the
exact ref it asked for. Per-model records saved by older hosts are still read.
An active agent can switch among that computer's selected models between turns.
The managed execution host validates the new model and rebinds the pinned route before
reporting the change. A failed or revoked route leaves the displayed model
unchanged. Switching during a turn is rejected so one turn cannot mix sources.
When two source providers use the same model ID, the picker distinguishes them
by provider; the first keeps its saved ID for existing agents.

Source inference is admitted for enabled `opencode` and `claude` providers and
provider definitions derived from either. Current Owner authority additionally
admits enabled `codex` providers and their derived profiles. This admission uses
the source session's live `daemon.manage`, not its saved model selection or a
Developer grant. A separately installed Ollama model
saved through Add local model is detected from its saved OpenCode-derived profile
and uses one direct streaming OpenAI-compatible chat completion per turn. It does
not start an OpenCode agent. Its endpoint, model ID, and optional API key come
only from the source computer's saved profile. With advertised project tools,
Ollama, LM Studio and llama.cpp requests send their schemas through the OpenAI-compatible native
function-call interface. The source assembles bounded streamed function-call
data and returns it as the existing remote-model output; only the execution
host validates, approves and runs those tools. The source supplies no tool
implementation. For tool-free Ollama and LM Studio requests, a native `json_schema`
`response_format` derived from the protocol output schema still requests a
bounded JSON answer with zero calls. OpenCode's response format is narrowed to
the tool names advertised for each request. The execution host still handles
unsupported calls, and a schema-shaped response alone does not prove a tool ran
or that an answer is correct. An explicit saved model `capabilities.tools` value
overrides that native-tool default. Other compatible providers keep the existing
prompt-only request unless the source saved native-tool support. The source bounds
the whole local turn to 170 seconds and streamed output inactivity to 30 seconds.
Its saved context
length is limited to 8192 for the Ollama runtime request hint, but Ollama ignores
`options.num_ctx` on `/v1/chat/completions`; this path cannot enforce a server
context cap. Other compatible endpoints receive no context option because there
is no common OpenAI-compatible setting for it. Optional source provider environment
settings `AMBLE_LOCAL_MODEL_TEMPERATURE` (0â€“2) and
`AMBLE_LOCAL_MODEL_MAX_OUTPUT_TOKENS` (integer 1â€“32768) control generation on the
direct compatible path. Unset values preserve provider defaults; invalid values
deny configuration. Borrowing requests cannot override them. The direct stream requests
provider usage and records safe token counts in lending history only when a
final usage chunk supplies them; absent or invalid counts stay absent. Codex-derived
profiles with an explicit OpenAI API key and the first-party endpoint use the
OpenAI Responses API directly, without starting a Codex agent or exporting its
CLI sign-in. The source worker validates the live model catalog. Native provider
sessions use a fresh non-persistent scratch session and dispose the session and
temporary directory after every request. Provider credentials stay on the source
host; the remote request carries model input and output only.

OpenCode source sessions are marked with the adapter-enforced `remoteInference`
flag, and the adapter fixes their permission rules to a wildcard deny followed by
exactly one response-serialization exception for OpenCode's `StructuredOutput`
tool. That tool is added by OpenCode for a `json_schema` response format; at
v1.18.32 its execution captures the model's final JSON and returns a fixed string,
so it performs no file, process, or network operation. The wildcard deny precedes
it because OpenCode selects the last matching rule, so every other tool â€”
including read, edit, bash, fetch, task and arbitrary names â€” stays denied. A
source session ignores the caller's own permission options and tool grants, and
the same rules are reapplied on resume. Ordinary sessions are unaffected and keep
the caller's rules.
When an OpenCode source turn returns invalid JSON or schema-invalid output,
the worker asks once more for the same response schema in that confined scratch
session. It does not use the rejected output or send its text in the correction
prompt. Both turns share one 120-second model deadline; cancellation, grant
revocation, permission requests, empty or oversized output, and provider errors
do not trigger correction. The second output still has to pass the same parser.
Valid token counts from both turns are added when both are present; incomplete
or overflowing totals remain absent from lending history.

Claude source sessions use the SDK's `tools: []` built-in tool disable, strict
empty MCP configuration, no settings sources or subagents, and default permission
mode. The worker also supplies an empty MCP configuration, rejects native
permission requests, and aborts on disconnect, revocation, cancellation, or
timeout. OpenAI API inference sends
`tools: []` and `tool_choice: "none"` to the fixed first-party endpoint, with
response storage disabled. It parses bounded structured output into destination
tool requests. Prompt wording is not treated as a tool boundary. Other adapters
remain unadvertised until their source-inference restrictions are verified.

## Owner account source inference (2026-10-12)

Owner/Account connections with current `daemon.manage` on both computers can use
signed-in Codex and Claude source accounts through the existing remote-model
bridge. Claude retains its existing source adapter, including Owner use of
accounts excluded from Developer lending. `ProviderSnapshotManager` accepts
`{ owner: true }` for native Codex source discovery and isolation;
`RemoteModelsSession` derives that flag from current authorization and repeats
source-provider admission before native work and before result delivery. A
Developer cannot use native Codex through a stale saved selection or grant.
Known restricted native Codex/Claude accounts retain the lending feature's live
Developer eligibility checks. No credential is transferred to the execution host.

`server/agent/providers/codex/index.ts` exports the restrictions owned by
`remote-inference.ts`. The native adapter applies them after caller options to
thread start/resume and turn start: `environments: []`, read-only sandbox,
approval policy `never`, and ephemeral new threads. Process launch overrides
disable inherited MCP, hooks, apps, goals, memories, multi-agent, shell/unified
execution and web search before initialization. Native command/file approvals,
permission grants and MCP elicitation are declined. Amble skips skill discovery,
but Codex can still load and read its source-account skills. This is an explicit
Owner-only exception to Developer no-tool lending; it is not a blanket native-tool
disable. Codex 0.156.0 or newer is required from `initialize.userAgent`; missing
or older version metadata fails with a readable update error before thread start.

The source worker accepts no caller provider options or launch environment for
Codex, marks its scratch session `remoteInference`, and passes the bounded native
response schema. Returned execution-host tool calls remain data for the existing
tool loop. Codex-derived explicit first-party OpenAI API-key profiles take
precedence and keep the tool-free Responses adapter. Protocol methods, schemas,
versions, pairing and model selections are unchanged. See
[ADR-0067](../../../../../../docs/adr/0067-owner-account-remote-inference.md) and
[the implementation record](../../../../../../docs/implementation/owner-account-remote-models-20261012.md).
Source checks and installed paired/live-provider acceptance are recorded separately.

Inputs and outputs use the protocol remote-model schemas. Messages, tools,
text, tool-call count, arguments, and total payloads are bounded. Tool-call
arguments are JSON encoded strings in the output contract.

Failed native provider requests share their actual error message and the
request's provider diagnostic with the borrower. Credentials and source-host
paths are redacted, and message/diagnostic lengths are capped at 4096/8192
characters. These details use the same owned completion and reply route as the
answer; revocation, cancellation and subscription ownership still govern
delivery. No separate daemon-log access is granted. Response parsing failures
carry their stage and reason without copying rejected model output. The optional
`failure` sibling leaves the existing strict result unchanged so older peers
strip it and retain their prior code-only behavior.

`gateway-create-file.ts` owns the one tool that needs more than a read or an
edit. The write gateway only edits a file that already exists, so a create is a
short sequence of existing gateway calls: create any missing parent directories
one segment at a time, create the file with an exclusive open so an existing
file is never overwritten, then fill it through the revision-checked write path
so the content is authorized again immediately before the rename. A failure
removes the file and any directory that call created, and a created directory is
only removed while it is still empty. The tool is named `write_file` because the
shared managed-provider policy classifies that name as a write, which is what
makes plan mode refuse it and build mode ask for approval. The execution host
also offers bounded literal `grep` over permitted project source. Search skips
symlinks and excluded paths, limits directories, file attempts, matches and
returned text, and marks partial results in the model-visible output.
`list_files` filters excluded names through the same Developer source policy.
The existing AgentManager project-instructions path passes only this project's
`Design.md` (realpath-contained and at most 64 KiB) as remote-session guidance;
it grants no authority. The remote provider prepends a brief project-agent
operating instruction before configured, project and daemon guidance: inspect
relevant files for project changes, use available tools to do the requested
work, verify when appropriate, and report denied or unavailable actions
honestly. It does not grant a tool or override the current mode or host
approvals. The execution host also offers session-owned terminal create, list,
input, capture and stop through
its existing TerminalManager when an agent has a stamped, active workspace and
current project authority. Build asks before create/input/stop, plan cannot
mutate, and auto uses the existing auto-accept policy. The host rechecks the
agent's current device principal and Developer project grant before each tool
operation. Terminal IDs from other sessions or workspaces are rejected; only
terminals created by this session are stopped on cancel, close or revocation.
The source host still has no native terminal or MCP tools. External MCP servers
remain unsupported by the managed adapter. Its direct terminal adapter remains
limited to session-owned terminals; Owner Amble catalog calls described below
retain the catalog's existing scope.
Configured host-wide MCP defaults are omitted only for remote launches, so
they cannot prevent its existing gateway tools from starting. An explicit
per-agent MCP request still fails as unsupported; other providers keep their
normal host MCP configuration.

For a newly created remote agent, the execution host stores completed user,
assistant and paired tool messages in a bounded, versioned private context file
under the agent-storage directory. The public agent record holds only the
provider's opaque session handle. A write is atomic; an interrupted turn keeps
known tool outcomes visible with a recovery notice, but never replays the turn
or its tool effects automatically. Reopen retains the same
agent ID, checks the current stored owner/workspace/project/cwd and source route,
and regenerates current project instructions instead of persisting a stale
system prompt. A Developer can inspect or continue only a conversation stamped
with that principal and still within an approved project; the host Owner keeps
Owner authority. During a Developer turn, the execution host rechecks the
current caller's live project grant before and after awaited model completion
and file actions. A revoked caller receives no late result after that check;
active cancellation after a grant change is asynchronous. Revoking the creator
does not remove the Owner's ability to reopen
the conversation. An archived agent can load history without running tools or
needing the old worktree. Missing, corrupt and pre-context remote records report
context unavailable rather than starting a new empty conversation. Deletion
removes the private file. Existing provider sessions are unchanged.

## Native OpenCode on the execution computer (0.1.7 worktree)

Saving selections also publishes `<source computer> Â· OpenCode` in the ordinary
New Agent model picker. `params.ambleRemoteExecutor: "opencode"` composes
`RemoteOpenCodeAgentClient` through the remote provider public entry. The original
computer provider and Orchestrate's Remote agent here retain the managed gateway
loop. Reading selections deduplicates both variants; removing a source selection
removes both profiles without changing existing agent records.

The native variant requires installed OpenCode, a stamped current agent/workspace,
live project authorization and execution-host Owner authority. Developer callers
continue to use the managed gateway. Native OpenCode uses its existing tools,
modes, approvals, explicitly configured MCP servers and existing on-disk settings;
this is not a project sandbox or automatic MCP grant. Source inference never
executes those tools. See [ADR-0054](../../../../../../docs/adr/0054-native-opencode-borrowed-inference.md).

`inference-server.ts` owns a session-only authenticated loopback endpoint. It checks
its random runtime capability before body parsing, accepts only the pinned model,
bounds messages/tools/payloads and returns validated native tool calls. The bearer
capability and endpoint stay in runtime configuration and are not saved in the agent
handle. Only broker messages cross the paired bridge; no desktop runner API is
exposed to the network. The endpoint translates bounded text parts and tool history;
media is denied. SSE delivery is a completed bounded response, rather than token
streaming from the source.

Native reopen preserves OpenCode's session ID, history, mode and native persistence metadata. Model
changes require a new native session. History-only opens cannot mutate or infer.
Interrupt cancels pending inference and keeps the endpoint paused until an explicit
authorized run/startTurn. Source route loss closes the listener and native runtime,
including late startup; reconnection never silently substitutes another source.
Canonical protocol messages strip local vendor/reasoning metadata while retaining
paired tool-call IDs in the managed path.

### Queued native inference and Amble tools (2026-10-13)

The native loopback endpoint admits at most eight requests and serializes source
inference in FIFO order. Overlapping foreground and auxiliary requests wait;
only overflow returns `REMOTE_MODEL_BUSY`. The 180-second request budget includes
body parsing, queued time and inference. Aborted or disconnected waiters leave
the queue, and authorization is checked again before source dispatch and result
delivery. A timed-out HTTP request finishes without waiting for a stalled body or
authorization callback. A source operation that ignores cancellation retains its
serial slot until it actually settles; its late output is discarded.

The native executor composes the existing OpenCode Amble bridge. Its plugin offers
`amble_tools` for paginated search and exact input schemas and `amble_call` for
execution through the same caller-filtered catalog. This keeps every permitted
Amble tool reachable within the unchanged 32-tool paired input bound. Native tool
approval uses the actual operation's permission name, and the host validates its
exact arguments. Ordinary OpenCode keeps its individual tool presentation, and
source inference keeps its existing tool boundary. Managed remote composition
is described in the subsequent section.

`tool-policy/index.ts` repairs the old generated native profile's unconditional
tool disable once and records `ambleRemoteToolsPolicyVersion: 1` in its existing
opaque params. Customized denials and later explicit disables survive reload and
selection resave. Custom remote profiles retain their existing policies. The
subsequent managed change extends generated-profile defaults as described below.
Source-only verification and the outstanding installed Mac acceptance are in
[the implementation record](../../../../../../docs/implementation/remote-model-queue-tools-20261013.md).

### Amble tools for both execution variants (2026-10-13)

Both `<source computer>` and `<source computer> Â· OpenCode` can reach the entire
permitted execution-host Amble catalog through `amble_tools` and `amble_call`.
The managed `RemoteAgentClient` now accepts the existing AgentManager caller
catalog through `supportsNativeAmbleTools`; its private `providers/remote/amble-tools.ts`
adapter searches or pages 20 tools at a time, returns exact schemas by name, and
executes through that catalog. The native variant retains the existing compact
OpenCode bridge. Two discovery/call schemas keep the full catalog reachable
within the unchanged 32-schema paired input bound; the managed provider retains
its file and session-terminal schemas alongside them.

Managed discovery and calls require a stamped current agent/workspace/project,
an enabled injected catalog, and execution-host Owner authority. A current
Developer turn cannot use that catalog even in an Owner-created conversation.
Context and Owner authority are checked before each operation and again after
an awaited catalog call, before its output is returned. Cancellation reaches
the catalog through the turn's signal. Catalog argument validation, disabled-tool
policy and operation scope retain their existing owners. Developers continue
to use the existing project gateway and session-terminal path.

Managed `amble_tools` is available in Plan. All managed `amble_call` operations
are conservatively treated as writes: Plan denies them, Build asks for approval
with the submitted tool name and arguments, and Auto uses the existing automatic
approval behavior. Native OpenCode retains its per-operation approvals and
explicitly configured MCP servers; managed execution still rejects external MCP.
The source receives schemas and tool-call data, never tool implementations or
execution-host authority.

New generated managed profiles now enable Amble tools. The same public
`tool-policy/index.ts` leaf repairs only the old generated managed disable:
`remote-<24 hex characters>`, extending `remote`, with no params and no
`disabledTools` list. It stamps `ambleRemoteToolsPolicyVersion: 1`; versioned
disables, customized denials and nongenerated profiles survive normalization and
selection resave. Native generated-policy migration remains unchanged.

This is a source change. Current checks and outstanding installed acceptance are
recorded in [the successor implementation record](../../../../../../docs/implementation/remote-model-both-tools-20261013.md).
The earlier native-only record remains evidence for its recorded inputs.

See the [implementation and acceptance record](../../../../../../docs/implementation/remote-local-model-v017-20261004.md)
for cheap-model probes and the remaining installed laptop/relay/compatibility gates.

The implementation has focused fake-provider unit coverage for admission,
catalog enforcement, permission denial, cancellation, late session cleanup,
sanitized failures, bounded structured output, and new-file creation. Physical-
device, deployed transport, mixed-version, and live-provider acceptance remain
separate verification work. The borrower's app must hold both authenticated
connections while the agent runs; the lender never connects back or receives
the borrower's project grant or provider credentials.

## Future paid borrowing policy (2026-10-13)

V1 remains Free. `RemoteModelsSession.authorizedBorrowing` reads the initiating
execution host's cross-host plan policy separately from Owner execution and
source/lending authority. Registered borrowing routes recheck it, and lease
changes retire those routes. A Free lender can still advertise and complete
source inference for an admitted paid initiator; saved profiles and grants are
retained. See [policy and activation](../../../../../../docs/implementation/cross-host-paid-policy-20261013.md).

## Provider registry seam

`provider-definition.ts` builds the registry entry for a provider override that
extends the `remote` sentinel (managed in-process or borrowed OpenCode) and returns
the same resolved shape the registry consumes. `server/agent/provider-registry.ts`
passes the derived-definition helper and provider contracts in, so the core file
keeps a call site rather than the construction logic.
