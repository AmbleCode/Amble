# Usage

Amble uses the shared Usage surfaces: the sidebar item and summary, the shared Usage modal, the
host Settings page (`HostUsageSection`), the report cards and the conversation usage details.
This folder keeps only the gaps those do not cover, as thin layers over them.

## Host Usage page layout (2026-11-19)

`HostUsageSection` renders `UsageOverview`: a search box over `GroupedUsageReports`, one container per provider with one collapsed drawer per
account (the v0.1.11 layout). A drawer shows the account and its weekly or monthly remaining and
mounts the full `UsageCard` on first open. Search (`filterUsageReports`) is view state only;
there are no filter chips.
Providers drag into the user's order, and so do the accounts inside one provider
(`drag-handle.tsx`). A provider with one open account is dragged by that card's handle, otherwise by
the handle in its header. Each source's on/off switch is in Usage Settings; the Refresh and settings
controls stay in the section header.

## What Amble adds

- **Routing estimates** arrive as host reports. Amble no longer offers hosted models, so there is no
  hosted-model usage entry.
- **Scoped agent usage details.** `useAgentUsageDetails(serverId, agentId, enabled)` is keyed on
  the shared `usageScopeKey`, so a credential rotation on an older host cannot show another
  account's cached report. `enabled = false` (Context-only) releases the observer, so closing the
  details cancels the read.
- **Reset refresh epochs.** `refreshAfterUsageReset` cancels reads that started before an earned
  reset and replaces the host and agent caches with the provider's post-reset report; older
  responses are dropped.
- **Earned resets.** `reset-control.tsx` (card footer), `reset-query.ts`, `reset-model.ts` and
  `reset-line.tsx` are gated on `features.usageResets` and `daemon.manage`. Codex counts come
  from Codex; Claude and Z.ai link to their own pages and never claim a reset was applied. The
  host owns identity, credentials and write authorization. Amble-only RPCs and flags
  (`getAgentUsageReport`, `consumeUsageReset`, `readUsageReset`, `usageAgentScope`,
  `COMPAT(usageAgentScope)`) stay for compatibility with older hosts.
- **Sidebar summary wrapping.** When the accounts' percents no longer fit on one line, the summary
  wraps onto as many lines as it needs, in equal columns; an icon stays with its percent.
- **Composer indicator.** `composer-pill.tsx` wraps the context circle. The device's
  **Appearance > Composer indicator > Tracks** preference selects Context & usage (default),
  Context or Usage. `usage.composerWindows` saves a window ID per source; weekly is the default.
  Usage details are read only while needed. There is no hosted-request counter.

## Preferences

`preferences.ts` is the shared shape plus `composerWindows`. Sidebar pins select one account's
window by report ID; older saved pins without a report ID still match every account of the source
and narrow to explicit account pins when one row is toggled. The retired `sidebarResetDisplay` and
`sidebarBelowBar` fields are still parsed and kept when present, but nothing reads them.
