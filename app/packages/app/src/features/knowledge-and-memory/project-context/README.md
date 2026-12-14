# Project context

`PROJECT_CONTEXT_SHOWN` in `shown.ts` shows the menu entry in development builds only. Review result stays
reachable. The rest of this page describes the sheet as it behaves when shown.

Workspace **More → Project context** composes References, Connections, Compatibility, Memory, Knowledge,
Semantic search, Inspect, Task context and Automation
through their public entries. References opens first. Projects'
existing Continue action keeps native sessions and exported chat history together.
Advanced Tools and Agent software remain in Settings; opening a found file closes
the sheet before revealing the Files owner.

Each tab has a translatable explanation through the shared segmented control's optional
tooltip. Desktop hover and keyboard focus show it without selecting a tab or starting
work. Compact layouts show the selected explanation below the tabs; normal taps still
select a tab. The same copy supplies the native accessibility hint.
New copy uses the existing English fallback in other locales.
The [October 24 placement review](../../../../../../docs/implementation/project-context-tab-help-20261024.md)
distinguishes project context from computer settings, conversation diagnostics and
request/review preparation. Current entries and retained drafts remain reachable.

The selected computer, project and workspace define the scope. A parent-owned
design-reference model preserves unsaved edits when modal content is unmounted or
the computer reconnects. Applying references appends ordinary draft text and
deduplicated project-file attachments through `attachAgentNote`; it never sends,
changes instructions or grants file access. A conversation explicitly owned by
another workspace is refused, even when both workspaces use the same directory.
Memory, passage and recipe activation additionally binds the current selected
conversation/draft. Retained callbacks after close, client replacement or a target
switch cannot append to a newly selected conversation. With no selected target,
the existing workspace-scoped draft admission remains available.

Connections retains the task picker and the existing MCP registry/editor. Its registry reads
pause while hidden, and the editor retains its draft across tabs and reconnects. Registry
access still requires the selected computer's `daemon.manage` permission; unavailable,
older-host and denied states stay distinct. All tools opens Settings > Tools & prompts.
Compatibility retains its Tools shortcut. Scans remain explicit. Provider summaries come from the matching selected agent; found files,
configured tools and runtime loading remain distinct.

The shared sheet owns content insets, scrolling and the Close footer. Its project
and computer subtitle uses themed text; section navigation uses the shared
segmented control. Electron keeps the overlay above resident app previews at
compact widths; native clients keep the existing bottom-sheet presentation.
See the [October 7 UI record](../../../../../../docs/implementation/project-context-ui-20261007.md)
for retained workflows and browser evidence.

The ImageGen-led redesign keeps the same owners and adds compact selected-reference
rows with an Edit/Remove menu and compatibility facts.
Approval, insertion and removal confirmation retain their existing behavior.
See the [three-panel redesign record](../../../../../../docs/implementation/context-review-handoff-redesign-20261007.md).

Review screenshots come from the scoped selected conversation/draft and current
preview annotations, with at most 40 candidates. Their byte stores, HTTP checks,
changed-file reads and invitation behavior retain their existing owners. See
[Review packet](../review-packet/README.md) and the repository
[implementation record](../../../../../../docs/implementation/guided-migration-tools-20261001.md)
for evidence and remaining device/service checks.

Automation now composes explicit saved worktree review preset editing after recipes through the review-presets public entry. Policy previews use the same exact selected draft admission. The separate Review result section reads qualified default remote base policy, never silently substituting the feature branch. Existing Connections, References, Semantic search, Memory, Inspect and Knowledge remain reachable.

For v0.2.0, Task context composes explicit bounded skill/Memory selection and
worker retrieval. Use inserts ordinary unsent text after exact revision checks;
it does not send, enable indexing or modify tool authority. Memory includes
reviewed project lessons; Show lesson evidence resolves only the displayed
conversation IDs through the host before the person chooses evidence. Inspect
adds current run/provider/progress evidence through the canonical agent owner.
Engineering packs receive actual check definitions from the saved review preview.
Older hosts retain the prior tabs and show the new capability as unavailable.
See the isolated implementation record for validation and current limits.

Lesson evidence uses committed message IDs separately from rendered row and client
IDs. Pending messages without a canonical identity remain ordinary Memory capture
candidates; they are unavailable for host-backed lessons until committed.
