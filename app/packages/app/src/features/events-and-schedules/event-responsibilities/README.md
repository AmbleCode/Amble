# Script failure responsibility control

Public entry: `index.ts`. `EventResponsibilityDisclosure` is mounted in the real
`screens/workspace/scripts/workspace-scripts-button.tsx` ScriptRow. It opens the panel for the
selected row's exact host/project/workspace/script
`scopeKey`. It explains opt-in capture, review proposals, unavailable/offline sources,
capacity and unknown handoff outcomes. Proposals are not Activity agent tasks or counts.
The row uses a Workflow icon beside repair and lifecycle actions, with a Failure
responsibility tooltip, a script-specific accessible name and expansion state.
The disclosure exposes its trigger state and retained content through a render
callback so the row can reuse its existing action button. Changing scope isolates
pending UI; collapsing keeps the workflow editor mounted and preserves drafts.

| Existing capability                                         | Retained entry point / owner           | Verification                                                         |
| ----------------------------------------------------------- | -------------------------------------- | -------------------------------------------------------------------- |
| Open failure controls for the exact script                  | Scripts row Workflow icon              | Production row browser checks at 390px and 1120px, light/dark themes |
| Manual repair, disabled/offline recovery and unknown claims | Existing connected panel and host RPCs | Workspace Scripts and responsibility browser suites                  |
| Reviewed workflows and saved editor drafts                  | Existing workflow panel below the row  | Workflow browser suite and production collapse/reopen check          |

The connected control consumes optional capability-gated snapshot/enable/claim RPCs.
Enable updates the host rule; it does not create an agent. Prepare repair draft claims once,
checks scope after every asynchronous boundary, and opens a NEW unsent ordinary workspace
draft. The normal model picker and Start/Send path retain final host admission. Existing
drafts, model choices and running conversations are preserved. Unknown outcomes are never
automatically retried. The separate intake helper remains covered by fixture tests.

The control refreshes when opened and on execution identity changes. Monitoring is owned
by the host connection after the panel closes. Disconnect stops capture; reopening the
control after reconnect/project/script-settings changes restores the saved opt-in rule
with fresh authorization. Missed events are unknown, never replayed. Parent owns actual
shared RPC registration and authenticated session initialization.
Keep disabled proposals readable and preserve current model choices, drafts and running
tasks. Source failure context excludes terminal transcripts, commands and filesystem paths.

Browser verification exercises the production ScriptRow and actual themed panel at 390px and 1120px,
including review, error, offline, disabled and delayed scope-switch states. The source
fixture integration exercises the real server script store and retained intake; the
final create boundary is a test double and no provider runs. Production browser RPC data
is a controlled fixture; host fixtures use real file-backed registries and actual producer
identities. Shared RPC transport and installed acceptance still require parent integration.
