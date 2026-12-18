# Manager client surfaces

The Manager page and the Manager coordinator conversation are product surfaces over the
same host-authorized state, proposal and execution contracts.

| Public entry                                      | Purpose                                                                                 |
| ------------------------------------------------- | --------------------------------------------------------------------------------------- |
| `features/manager-suite/manager/project`          | Current-chat Task Mode chrome/disclosure, reviewer return, focused source configuration |
| `features/manager-suite/manager/project/composer` | Lean role and submission checks; no page/task/artifact imports                          |
| `features/manager-suite/manager/page`             | Optional lazy full-page presentation and sidebar entry                                  |
| `features/manager-suite/manager`                  | Shared/project compatibility entry; does not export the full page                       |

**Development builds only (owner decision for 0.2.6).** `availability.ts` gates the `/manager`
and `/manager-context` routes, the Tasks & teams button and the return button. A daemon that is
not a development daemon never creates the Manager host, so it advertises no Manager support,
refuses Manager requests and prompts to saved coordinator conversations, and dispatches no
approved work. Saved Manager data is not touched. The rest of this page describes a development
build.

Manager task mode has no switch (removed 2026-11-15; `managerTaskModeEnabled` is retained
in saved settings and ignored). Manager is offered in the composer only inside its own
coordinator conversation, which is always available; a saved or adopted Manager task choice in
any other chat falls back to Agent. It keeps its host capability/provider checks, current
project identity, exact approval and confirmation fences.

Manager view is part of the app (owner decision 2026-11-15): its Interface choice, sidebar
entry and `/manager` route have no Experiments switch. A saved `managerViewEnabled` value is
retained and ignored, and saved `experienceMode: manager` values and existing Manager
conversations keep working. Host capability, permission, approval and execution checks still
decide availability. Manager remains a delegation agent and never works on code. See
[bots-manager-core-20261115](../../../../../../docs/implementation/bots-manager-core-20261115.md).

> **Stale (checked 2026-11-19):** no sidebar code renders a Manager entry and nothing links to `/manager`; the paragraph below describes the earlier Manager interface.

In the Manager interface, the full-page sidebar entry uses the Workflow icon and
the existing saved sidebar order/visibility. Settings > Appearance > Sidebar can
move or hide Manager. Choosing another interface
retains those preferences. Computer selection and compact drawer navigation keep
their existing owners. See the [sidebar implementation record](../../../../../../docs/implementation/manager-sidebar-20261022.md)
for checks and current acceptance limits.

Project Task Mode edits its local project sources through the existing in-pane
sheet. Its current project catalog does not offer foreign-project contexts.
The full page's foreign-project source action uses
`/h/[serverId]/manager-context?managerContext=...`. That route consumes the same
bounded opaque intent, current Owner connection, project placement, manager/revision
and late-response fences. As before, it resolves the target's host-wide Manager
and may allocate that identity on first use; it opens no target workspace or
full-page chat. Page-off focused-route denial checks are not Task Mode acceptance.
Close returns through history, or to the normal host destination when no history
exists. Legacy opaque-context URLs redirect here too. The source chat and composer
draft survive; unsaved focused-editor edits are discarded on blur/close by the
existing single-use intent lifecycle.
Project reviewer returns continue through the actual source conversation. A
host-wide full-page return is available only when that page is enabled.

The page flag changes presentation only. Host/backend approval, grants, scope,
client-independent execution, compatibility, repair and retirement remain with
their existing owners and required acceptance. UI separation alone does not
establish Task Mode release readiness or qualify earlier failed native cases.

Tasks & teams groups project description/source contexts in independent,
initially collapsed project drawers, keyed by computer and project identity.
Multiple workspaces stay separately editable through their original context
records; known workspace titles/names label those actions. The panel omits the
unconditional provider/model explanations after the project list. Existing task,
team, source-editor, routing and authorization owners are retained. See the
[retention and validation record](../../../../../../docs/implementation/manager-project-drawers-20261022.md).

Coordinator availability comes from the host's capability-based
`support.supportedProviders`, not a Claude-specific list. The composer shows the
selected provider's actionable host reason when Manager is unavailable. Team and
proposal resource fields instead show enabled, ready, installed local providers
and selectable models from the existing provider snapshot, including providers
that cannot coordinate. Current host resource admission remains authoritative for
specialist/reviewer selections; this presentation grants no model or project access.
Existing selections remain visible while unavailable and drafts keep their owners.
On compact web, these fields use the existing popover because the native
bottom-sheet path fails `findNodeHandle` in the browser; native clients retain
sheets. Current themed desktop/compact browser controls pass 49 cases, including
specialist selection. The isolated source Library is captured; integrated Manager,
installed and physical-device acceptance remain separate and open.

See `plans/manager-modes/implementation/task-mode-separation-18.md`, the running
release ledger, `docs/implementation/manager-modes-20261013.md` and the
[provider integration record](../../../../../../docs/implementation/manager-providers-20261018.md)
for evidence and remaining qualification.
