# Archived chats

`index.ts` exposes the retained-chat browser in Import a conversation → Amble history. It reads the host's
retained Amble agent history, so discovery does not depend on installed or enabled
providers. The host still owns authorization and filters outgoing project data.

Amble history centers **Hidden agents** before **Archived chats** (the default).
The import source options above it are also centered at desktop and compact widths.
Hidden agents lists retained chats whose IDs occur in the injected layout
`hiddenAgentIdsByWorkspace` for their exact host/workspace, excluding IDs in
`movedAgentIdsByWorkspace`. A chat moved to another window is not treated as a
hidden chat. The import sheet composes these stores; this feature does not read
account visibility entries or construct another visibility owner.

The history browser requests active and archived records, then applies the chosen
filter. Hidden agents can therefore recover a closed chat without requiring it
to be archived. Hidden rows include project/workspace context. **Show all** widens
both workspace and directory scope to the selected host while preserving the
chosen filter. Switching hosts resets the filter to Archived chats.

Opening a row only navigates to the original chat. Agent Unarchive and workspace
Restore stay in the existing chat and workspace surfaces; browsing history never
starts a provider or changes archive state. Missing native provider data can still
prevent a later interactive resume.

Mount the component only while its tab is visible. Query keys include host, scope,
search and whether active records are retained. The history API pages active and
archived agents together, so a page with no visible matches can still have older
chats behind Load more. Older hosts without history search filter only the pages
loaded so far.

The collocated policy tests cover provider-independent discovery, exact workspace
scope, active history, hidden/moved host-workspace isolation, search compatibility,
pagination and host cache isolation. Browser and navigation coverage belongs to
the import-session surface. Current-change verification is tracked in the
[hidden-agent implementation record](../../../../../../docs/implementation/import-hidden-agents-20261022.md).

The same source offers **Search messages** ([transcript search](../../conversations/transcript-search/README.md))
when a connected computer supports it. Older computers leave this view unchanged.

Native provider sessions have their own Agent sessions source. Consumer ChatGPT, Claude and other
chat-app context uses the separate [conversation handoff](../conversation-handoff/README.md) owner;
bringing context from those apps creates a new provider session.

The public `openArchivedChat` action remembers the selected host's authorized
history detail before requesting pinned navigation. Storage and navigation are
injected by the import sheet. This ordering prevents active-directory tab
reconciliation from dropping a cold archived conversation before its detail can
load. Directory synchronization also retains an archived detail when the active
list filters it out; explicit entity deletion still clears it. Existing pinned
navigation and foreign-agent checks retain their owners. Opening does not change
archive state. Completed import/history browser evidence
is recorded in [the validation follow-up](../../../../../../docs/implementation/import-conversation-validation-20261003.md).
