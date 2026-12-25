# Agent runtime inspection

The October 23 native hooks addition queries `hooks/list` once for an already-live
Codex transport/session and observes root `hook/started` / `hook/completed` frames.
`components.hooks` distinguishes reported, unsupported and unknown discovery;
entries preserve enablement and safe source labels. Per-trigger outcomes retain
their source and fixed failure diagnostic. Commands, raw hook output, credentials
and paths outside the workspace are omitted. These synchronous historical outcomes
do not establish asynchronous-hook coverage or current health. Native hook parsing,
stale identity, renderer validation and native-review evidence are recorded with
the October 23 implementation.

`openRuntimeInspection` captures existing native Codex responses. It owns no
process, transport, filesystem read, timer or RPC. The existing session calls it
after ordinary initialization, thread start/resume and root MCP item completion.
Nothing starts solely for inspection.

The optional `AgentRuntimeInfo.extra["amble.runtimeInspection"]` report has version
1 and a native session ID. Existing agent projections retain authorization,
project grants and revocation. Tool observations use the existing `model_changed`
runtime-info event to update the authorized snapshot. They do not change models.

Engine versions contain only a bounded semantic version from the initialization
user agent. Instruction sources require an actual bounded string array in the
thread response. Missing, malformed and oversized fields are unknown; explicitly
empty arrays are reported empty. Native field presence gates optional support;
a provider version alone never establishes that it reported a manifest.

Source labels contain lexical workspace-relative names or `Outside workspace`.
They describe provider metadata and grant no file access. Paths outside the root,
control characters and unsupported names cannot reach clients. Launch configuration
contributes up to 50 safe tool names, without claiming loading or connectivity.

At most 50 latest per-server outcomes come from completed native MCP calls, with
a 200-item deduplication window. Pending/ambiguous calls do not establish success;
native errors and tool-level `isError` results are failures. Arguments, results,
URLs, error details and credentials are excluded. These are historical outcomes,
not authentication, transport or current-health checks. The adapter excludes
child and unknown-thread events before capture. Session changes, rewind and
disposal prevent carrying the previous report into another runtime.

Compatibility validates version, session binding, labels and bounds. Old hosts
without metadata and unsupported future versions retain the existing fallback.
Skills, hooks/trust, live connection health and lazy discovery remain unreported.
Production plugin APIs under development are not used.

See [implementation and checks](../../../../../../docs/implementation/agent-runtime-inspection-20261008.md)
for input-bound evidence and remaining installed/provider acceptance.
