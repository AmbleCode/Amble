# Agent access to app actions

`workspace/index.ts` composes the shared agent workflow navigation registry with
existing mounted owners. Discovery and opening do not create an invitation, capture
review evidence, export, restore files, change conversation history or request a save.

| Request           | Mounted preparation                                                                                                                                           | Retained owner                                                                                                                                                                                |
| ----------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Share this app    | Active workspace's Share app target opens an app-only review. An open Developer draft or in-flight create is unavailable; an open app-only draft is retained. | `pair-device/useShareAppSheet` resolves the exact saved app and owns explicit named creation, unknown-result recovery, invitation links and device management.                                |
| Review the result | Exact current computer/workspace/agent opens the existing Review result sheet.                                                                                | `project-context/useWorkspaceContextTools` retains notes, screenshots, drafts, capture/export, scope fencing and truthful evidence.                                                           |
| Undo this message | Exact visible conversation/message target opens the existing Undo choices.                                                                                    | `RewindMenu`, protected preview, provider lifecycle and `safe-rewind` retain mode selection, explicit Restore, one-use actor-bound review, current/target revisions and recovery checkpoints. |
| Download a file   | **Unavailable to the agent.** Shared navigation can open the existing Files owner; its ordinary Download action keeps the receiving save/share dialog.        | Existing authorized file/download owners. No receiving-client file/save/token port is mounted in this feature.                                                                                |

The shared broker must bind targets to their original caller, client and workspace;
Review and Undo contributors also bind to the exact caller agent. Retained hidden
panes, changed messages, disconnected/replaced authority and disposed callbacks
cannot retarget these openers. The existing host still admits every subsequent read
and human action. Older peers keep existing UI and do not negotiate this optional
navigation feature. App-only connections acquire no workflow target authority.

## Download execution is deliberately withheld

The receiving client's existing file token and transfer requests use that client's
Session authority. They do not carry the requesting agent's original principal,
project/source read policy or outgoing revocation guard. An Owner client therefore
cannot be used as an agent download proxy. `request_file_download` is not callable
or negotiated, and the shared broker must deny raw dispatch. The unavailable target
reports `workflow_download_original_authority_unavailable` in the shared discovery
contract. Opening Files is presentation only; it does not download a path.

`download.ts` and `receipts.ts` are **inert, unmounted source models**, retained for
the reviewed future contract. They have no storage, file, token, save or transport
implementation. A future implementation must first supply and qualify original
source authority at token issuance, reads, egress and revocation. The receipt port
requires locked, write-ahead persistent state scoped to original host/workspace/caller;
connection or UI-owner replacement must not reset request IDs. Missing, corrupt or
full storage fails closed. Unknown results never replay. A native cache or browser
handoff is not a durable save; only an acknowledged receiving-desktop save can report
`complete`. No public tool activation is established by these models or their tests.

## Files and validation

- `preparation.ts`: app-only preparation and draft/busy refusal rules.
- `workspace/use-actions.ts`: mounted exact Review opener and unavailable download target.
- `workspace/undo-target.tsx`: exact visible message contributor, choices only.
- `download.ts`, `receipts.ts`: future injected-port model and replay regression cases.
- Relevant owner tests: `pair-device/share-app.test.tsx`,
  `project-context/workspace-tools.test.tsx`, protected Undo browser tests.

Validation remains pending while the coordinator holds heavy execution. New feature
tests, owner tests, types, lint/format, architecture and real browser mounting need
the shared registry/protocol integration and machine-wide FIFO admission. No test,
installed build, live invitation, capture, restore or device/save acceptance is
claimed here. Attempts belong in the release ledger and workstream evidence.
