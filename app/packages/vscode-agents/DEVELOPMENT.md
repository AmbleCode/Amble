# Amble Agents for VS Code — development

This is draft source, not a Marketplace publication or complete installed-client
qualification. Core API compatibility, affected source/browser checks, two exact
audited VSIX files and actual installed shared-connection workflows remain
required. Current Main/candidate15 evidence is not transferred to this draft.

## Implementation handoff (2026-10-07, not installed acceptance)

Each Agents panel, Explorer surface and editor owns an independent session. Agent tabs
are keyed by the connection owner's opaque window-lifetime host scope plus agent ID.
Closing a surface disposes only its session; hiding releases the session and restores
its selected chat on return. Drafts are held only in the retained webview and isolated
by host and agent within that surface. Closing/reloading a view or window discards them;
there is no persistence or close-retention claim. Send acknowledgements clear only the
matching unchanged edit snapshot. Unknown results retain text and require history review.

The actual host-reported runtime/model ID is displayed first. A friendly label is used
only from that host/provider's catalog. Existing agents expose settings through
the model-details action: change the model, choose an advertised dynamic mode,
or choose a supported thinking option. Writes use the selected host's public SDK
handle and refresh host-confirmed state; older thinking hosts require an update.
Settings require Studio's `agent-runtime-settings-v1` capability; older base
Studio APIs keep existing conversations and show settings-update guidance.
New-agent and orchestration
forms share searchable provider catalogs while keeping independent form/row selections.
Provider changes never submit the previous provider's model. Explicit manual IDs are
host-validated. Unsubmitted setting choices stay scoped to the host and agent;
permission requests remain in their separate host-owned flow.

The current public SDK also does not expose the host's multitaskDispatch capability.
Maximum workers displays the reported value read-only; an absent value is Not reported.
Use Studio for that setting. Enablement, orchestrator and helper edits use the existing
config RPC, patch changed fields only, and preserve edits on an unknown save outcome.
Reload and review host state before retrying.

Retention map:

| Existing behavior                                      | Current owner/entry                                      | Validation                                                    |
| ------------------------------------------------------ | -------------------------------------------------------- | ------------------------------------------------------------- |
| Shared chooser, IPC/password/pairing                   | Studio connection API                                    | Core selection/API/host denial suites                         |
| All authorized agents, including no workspace          | Agents list, search and filters                          | Controller + surface + browser fixtures                       |
| History, send, stop, exact permission actions, archive | Independent chat surface and existing controller/host    | Core and Agents focused suites                                |
| Explicit workspace/provider/model creation             | New agent form, independent of list filter               | Controller + real DOM fixtures                                |
| Model orchestration                                    | Orchestration form + authenticated config RPC            | Changed-field/unknown-result fixtures                         |
| Full Amble tools                                       | Open Studio; Remote desktop allowlist                    | API and surface denial fixtures; installed acceptance pending |
| Legacy Explorer command                                | Explicit compatible Agents registration; legacy fallback | API teardown/delegation tests                                 |

Package build bundles only the Agents adapter/renderer, without a Studio export or SDK
runtime. The standalone lock retains the matching Studio tool graph. No install or graph
mutation was performed. Build, inventory audit and installed acceptance are separate gates.
The source-bound attempt records live under Engineering/vscode-agents-astra-20261007/implementation;
read those results before claiming a pass. Main116 and candidate15 evidence does not transfer.

The current renderer implements a flat filtered inventory and workspace/provider/model creation.
The design's grouped inventory, new-agent title and first-message fields are still pending.
History uses a near-bottom follow rule and height adjustment for older pages; sophisticated
scroll-anchor restoration is not qualified. Browser fixtures exercise the actual renderer with
injected host snapshots; they do not establish live transport or installed VS Code acceptance.
