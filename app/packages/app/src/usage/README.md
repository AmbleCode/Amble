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

## Usage history tab (2026-12-18)

`UsageModal` shows **Limits** and **History** tabs. History calls the core
`usage.history.get.request` RPC (gated by `features.usageHistory`; `daemon.read`) and renders local
transcript totals, estimated cost, cache savings, model/provider breakdowns and a recent-bucket
chart. `usage-history-model.ts` owns the range windows and aggregation; `usage-history-panel.tsx`
owns the presentation. The daemon feature lives at
`packages/server/src/features/work-tracking/usage-history/` and scans local session files for
Claude Code, Codex, OpenCode, Pi, Grok, Muse, Antigravity and Cursor. It is adapted from
`matchy233/paseo-token-tally` (MIT); see that feature's `THIRD_PARTY_NOTICES.md`.

## History charts and limit pace (2026-12-30, owner approved)

History shows the whole chosen range. All time starts at the first day with usage and widens its
bars to weeks, months or years, at most 31 of them. It breaks usage down by cost type, model,
project, Amble chat and time of day, and compares each total with the previous period up to the
same time of day. Everything comes from `usage.history.get`; the comparison and time of day are
extra reads of it, and time of day is read only when opened.

A limit with a known length and reset gets a tick where even use would be now, and "N% over pace"
when use is ahead of it (`pace.ts`, adapted from `themattvision/paseo-usage-pace` at f7ad1e5,
MIT). A limit with 10% or less left, or one at least half used and forecast to run out, is warned
about once per reset (`low-limit-warning.ts`). The warning is an in-app toast from the reports the
sidebar Usage item already reads; with that item off there is no toast, and nothing is sent to the
operating system.

## Preferences

`preferences.ts` is the shared shape plus `composerWindows`. Sidebar pins select one account's
window by report ID; older saved pins without a report ID still match every account of the source
and narrow to explicit account pins when one row is toggled. The retired `sidebarResetDisplay` and
`sidebarBelowBar` fields are still parsed and kept when present, but nothing reads them.
