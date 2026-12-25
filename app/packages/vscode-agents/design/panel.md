# Amble Agents panel: design proposal

**Status: DESIGN PROPOSAL (revised 2026-10-07, Astra model-picker refinement).** Nothing in this
document is delivered or qualified.

- [`panel.html`](panel.html) is a static mockup with synthetic content.
- No one has rendered it in an installed VS Code webview. Runtime visual checks are
  still pending in the root runtime queue.
- The parent keeps the earlier two artifacts under
  `Engineering/vscode-agents-split-20261007/amble-visual-refinement-01`.
- The draft source in `app/packages/vscode` and `app/packages/vscode-agents` is the
  behavioral baseline.
- The visual baseline is the foundation app's design system: `Design.md`,
  `app/docs/design.md`, `app/docs/forms.md` and `packages/app/src/styles/theme.ts`,
  plus the named components below.
- Opus 5.5 refined this specification before reaching its session limit. The parent
  completed the static HTML and reviewed its standalone browser captures. Neither
  step implements or qualifies the extension.
- Astra refined the model control and added open desktop/compact picker examples.
  Earlier five-frame renders and source reviews apply only to the previous exact
  inputs; they do not validate this revision. The parent owns fresh rendering/review.

Each section tags behavior as:

- **[current draft]**: exists in WIP source (`media/view.js`, `controller.ts`,
  `connection-api`, `vscode-agents/src/extension.ts`). It is unqualified, has no
  installed acceptance and has no Marketplace publication.
- **[presentation]**: proposed renderer and CSS work that uses the current `ViewState`.
- **[needs contract]**: proposed work that needs an extension-local DTO, action, API or
  packaging addition. Each item is listed in §17. None changes `packages/protocol`.

## 1. Recommendation

One renderer adapts to its own container width. It runs on three surfaces: the Agents
view (movable to the Panel or secondary sidebar), the Explorer section, and agent editor
tabs. **VS Code owns the outer chrome**: view titles, the tab strip, menus, the command
palette and native modals. **Inside the webview, the panel looks like Amble itself.** It
has quiet Amble surfaces, sidebar-style agent rows, Amble status indicators, a composer
shaped like Amble's, and Amble buttons, alerts and settings cards. It does not duplicate
Amble's app navigation. Library, Activity, Settings and the rest stay in Amble,
reached through **Open Studio**.

- **Compact layout** (< 46em container width, about 644px at the 14px interface size): the list
  and chat stack. The list is the root, opening an agent pushes the chat over it, and a
  back control returns to the list.
- **Wide layout** (≥ 46em): the list sits in a `clamp(240px, 32%, 340px)` column on
  the sidebar surface. The chat is on the workspace surface beside it, the same
  arrangement as Amble's sidebar and workspace pane.
- **Host context row**: every layout starts with a host context row. It names the shared
  host and shows whether it is reachable.
- **Tools** live in VS Code chrome: view title menus and `editor/title`. They are
  Refresh, Model orchestration, Open Studio and Remote desktop. The webview repeats them
  only as inline recovery actions.
- **One primary action per visible task**: **Send** in a chat, **Start agent** in the
  New agent form, **Save** in Model orchestration. These panes replace one another, so
  only one accent control shows at a time. New agent, Stop and permission actions are
  `secondary` or `outline`. `destructive` appears only inside the archive confirmation.

## 2. Surfaces and ownership

| Surface          | Contribution                                         | Owns                                                                                                                           |
| ---------------- | ---------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------ |
| Agents view      | `amble.agents.panel` in the `amble.agents` container | List, filters, one open chat, composer drafts                                                                                  |
| Explorer section | `amble.agents.explorer`, collapsed by default        | Same as the Agents view, independently                                                                                         |
| Agent tab        | `amble.agents.editor`, one tab per host and agent    | One chat. The list column appears only when the tab is wide **and** was opened through **Open Agent Tab** with no agent preset |

**Current draft.**

- All surfaces attach to **one** `AgentPanelSession`, so they share the selected agent.
  There is one editor panel.

**Proposed** [needs contract].

- Each surface gets its own session, with its own selection and fences.
- A registry tracks agent tabs, keyed by `{scopeKey, agentId}`. Opening an agent that
  already has a tab on the same host reveals that tab.
- An agent ID alone never identifies a tab, because agent IDs are only unique within
  one host.

**Hidden surfaces.**

- A hidden surface releases its timeline subscription and keeps its selection, scroll
  anchor and drafts. When it is shown again, it re-selects and refetches (§17 #9).
- Drafts survive hiding only because `retainContextWhenHidden` keeps the renderer and its
  in-memory draft `Map` alive. [current draft]

**Closing a surface.**

- Closing disposes only that surface's session. It never disconnects the shared host and
  never stops an agent. [current draft API behavior]
- Closing also destroys the renderer, which today discards every draft in that
  renderer's `Map`. [current draft]
- Keeping drafts after Close needs the window-lifetime draft owner in §17 #12. That
  owner is **not implemented**.

## 3. Host context row and connection states

The host context row borrows the layout of Amble's host switcher. All values are tokens
from §13.

- **Height and padding:** `spacing[2]` vertical padding, `spacing[3]` horizontal, at
  least 36px high.
- **Leading icon:** Lucide `Monitor` at `iconSize.sm` in `foregroundMuted`. The icon is
  replaced by the host identity color when one exists (§17 #1 can carry it). Until then
  it uses the documented `foregroundMuted` fallback.
- **Host label:** `fontSize.base`, normal weight, single line with an end ellipsis. The
  full label is in the tooltip and the accessible name.
- **Connection state:** `fontSize.sm` in `foregroundMuted`. A 6px status dot accompanies
  states that report something: Connecting uses the running ring, Offline uses no dot,
  Denied and Error use the danger dot.
- **Trailing control:** a `ghost` `xs` Button labelled **Change** with Lucide
  `ChevronsUpDown`, Amble's combobox-trigger language. It opens the existing native
  chooser (`api.connection.choose`), which selects the host for Amble and every
  Amble Agents surface.
- **Separator:** one bottom border in `border`, using the pane-chrome rule.

| State                                          | Row text                   | Body                                                                                                                                                                                                                                                                                                                                     |
| ---------------------------------------------- | -------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| No host selected                               | "No host selected"         | Sidebar empty card: "Select a Amble host to see its agents" · `secondary` `xs` **Select host**                                                                                                                                                                                                                                           |
| Connecting                                     | "Connecting to {label}..." | The list area at its loaded size, showing one line: `LoadingSpinner` 14 + "Loading agents..."                                                                                                                                                                                                                                            |
| Online                                         | "{label}" · "Connected"    | List / chat                                                                                                                                                                                                                                                                                                                              |
| Offline (after a connection)                   | "{label}" · "Offline"      | `Alert` `info`: "Offline. Showing the last received list." · `outline` `sm` **Reconnect**. Rows stay readable, and every mutation is disabled with its reason                                                                                                                                                                            |
| Denied                                         | "Access denied"            | `Alert` `error` with the sanitized `detail` · **Reconnect** · **Select another host**                                                                                                                                                                                                                                                    |
| Error                                          | "Connection error"         | `Alert` `error` with `detail` · **Retry**                                                                                                                                                                                                                                                                                                |
| Studio missing, outdated or without host scope | "Amble update required"    | `Alert` `warning`: "Update Amble and Amble Agents together to use the shared connection (AMBLE_AGENTS_STUDIO_UPDATE_REQUIRED)". This also applies when the Studio API lacks the required `scopeKey` (§17 #1). [needs contract] Register the view providers even when the API check fails, so this message shows instead of an empty view |

- **Disconnect** stays in the command palette and the view-title overflow. It asks for
  confirmation in a native modal: "Disconnect {label}? Amble and every Amble Agents
  view will disconnect. Agents keep running on the host." [presentation]
- [needs contract] `ViewState` has no host label today. The API exposes `label`, but the
  renderer never receives it (§17 #1).

## 4. Agent list

The list reuses the **sidebar list** pattern. Lists that are page content separate items
with spacing and surface, not borders.

### Toolbar

1. **Search:** a `FormTextInput` at `sm` geometry (32px, `borderRadius.md`, `input` =
   `surface2` fill) with a leading Lucide `Search` icon and the placeholder "Search
   agents". It matches the agent name, workspace name and provider. The query stays in
   memory only.
2. **Filters:** two `SelectField` triggers at `sm` geometry, each with Lucide
   `ChevronDown`. **Workspace** offers All workspaces, each workspace, and No workspace.
   **Status** offers Active, Needs input, Working, Failed, Not running, Archived and All.
   When a filter is active, a `ghost` `xs` **Clear filters** appears.
3. **New agent:** a `secondary` `xs` Button with Lucide `Plus`. At 280px it shares the
   filter line and wraps below when space runs out.

The workspace filter only narrows the list of existing agents. New agent has its own
**Start in** field (§7).

### Sections (default filter "Active")

Section headings use the agent-list section label: `fontSize.sm`, `fontWeight.medium`,
`foregroundMuted`, with the count at normal weight beside it. Spacing follows the
agent-list `sectionHeading` rhythm, with `spacing[3]` above. Empty sections are hidden.

| Section          | Rule (current `AgentDto`)                                                                                |
| ---------------- | -------------------------------------------------------------------------------------------------------- |
| Needs input · n  | Not archived, `permissions.length > 0`                                                                   |
| Working · n      | Not archived, status `running` or `initializing`, no permissions                                         |
| Other agents · n | Not archived, everything else. `error` sorts first; the rest keep host order                             |
| Archived · n     | `archivedAt` set. A disclosure at the bottom (Lucide `ChevronRight`/`ChevronDown`), collapsed by default |

- **Counts** count matching agent records, including a collapsed group’s records and rows outside the rendered viewport. Each agent is one record and is counted once.
- **No invented signals.** There is no unread count, no "Ready to review" and no recency
  ordering, because the DTO has no `requiresAttention`, `updatedAt` or `parentAgentId`.
  All authorized agents, including subagents, appear as flat rows until those fields
  exist (§17 #7). After that, children nest under their parent using the
  `rowIndented` rail and are not counted again.
- **View badge** (optional, `WebviewView.badge`): the number of non-archived agents with
  pending permission requests. It counts agents, not requests. [presentation, real data]

### Row anatomy

The rows reuse `sidebar-workspace-row` geometry and hierarchy.

- **Spacing:** `minHeight` 36, `spacing[2]` vertical padding, `spacing[2]` left,
  `spacing[3]` right. Rows have `borderRadius.lg` and `spacing[1]` below.
- **Backgrounds:** hover uses `surfaceSidebarHover`. Selected uses
  `surfaceSidebarSelected`, which is `surface3` in light and `surface2` in dark.
- **Leading slot:** 16×20, holding the status indicator described below.
- **Line 1:** the agent name in `fontSize.base`, `fontWeight` 400, line height 20,
  `foreground`, on one line with an end ellipsis. The trailing slot holds the row kebab
  (Lucide `MoreVertical` 14).
- **Line 2 (activity):** `fontSize.sm` `foregroundMuted`, using Amble's own labels from
  `workspaceActivityLabel`: "Needs input", "Working", "Failed". Idle rows omit it, as
  Amble does.
- **Line 3 (meta):** `fontSize.sm` `foregroundMuted`: `{workspace} · {provider}`,
  followed by "· Not running", "· Archived" or "· Unknown status" when those apply.
- **Status mapping:** shapes and colors come from `getStatusDotColor` and the indicators
  in `sidebar-workspace-row-content.tsx`. No new glyphs.

  | AgentDto                               | Bucket        | Leading indicator                                                                                   | Text                              |
  | -------------------------------------- | ------------- | --------------------------------------------------------------------------------------------------- | --------------------------------- |
  | not archived, `permissions.length > 0` | `needs_input` | Lucide `CircleAlert` 12 (`STATUS_INDICATOR_ALERT_SIZE`), fill `statusDotWarning`, stroke `surface0` | "Needs input"                     |
  | `running` / `initializing`             | `running`     | `StatusRing` in `statusDotRunning`                                                                  | "Working"                         |
  | `error`                                | `failed`      | 6px dot (`STATUS_INDICATOR_FILLED_DOT_SIZE`) in `statusDotDanger`                                   | "Failed"                          |
  | `idle`                                 | `done`        | 6px dot `foregroundExtraMuted` at 0.3 opacity                                                       | none; accessible name says "Idle" |
  | `closed`                               | `done`        | the same muted dot                                                                                  | meta "· Not running"              |
  | `archivedAt` set                       | n/a           | Lucide `Archive` 12 in `foregroundMuted`                                                            | meta "· Archived"                 |
  | unknown status string                  | `done`        | muted dot                                                                                           | meta "· Unknown status"           |

  The green `attention` dot ("Ready to review") is not used until `requiresAttention`
  exists.

- **Workspace text:** "No workspace" when `workspaceId` is null. "Workspace unavailable"
  when the ID is not among the listed workspaces.
- **Kebab:** it fades in on hover or focus and stays visible on the selected row. Menu
  items: Open, Open in editor tab, Stop (Working only), Archive.... Keyboard users reach
  the menu with Shift+F10 (§12).
- **Accessible name:** "{name}, {workspace}, {provider}, {status}". The full name is
  also in the tooltip.

### Empty and partial states

Empty states use the sidebar empty card: a quiet bordered card with an `sm` title, an
`sm` muted description and `xs` buttons.

- No agents: "No agents yet" · `secondary` **New agent**.
- Filtered to nothing: "No agents match" · **Clear filters**.
- No workspaces: New agent is disabled. Hint: "Create a workspace in Amble first" ·
  `outline` **Open Studio**.
- Large lists: render rows incrementally beyond about 300 rows, and keep section headings
  sticky.

## 5. Chat

The chat uses `surfaceWorkspace`: `surface0` in light, `surface1` in dark.

### Header

The header follows pane chrome: a single bottom border in `border`, with `spacing[2]` by
`spacing[3]` padding.

- **Compact back control:** a `ghost` `xs` Button with Lucide `ChevronLeft`, labelled
  "Agents".
- **Title:** uses `ScreenTitle` (`components/headers/screen-title.tsx`) typography: `fontSize.base`, weight 300 on wide layouts
  and 400 on compact. It wraps to two lines, then truncates with an ellipsis.
- **Meta line:** `fontSize.sm` `foregroundMuted`: `workspace · provider`, plus the
  status indicator and text from §4.
- **Trailing slot:**
  - **Stop:** an `outline` `sm` Button with Lucide `Square`, shown only while the agent
    is `running` or `initializing`.
  - **Kebab:** a `ghost` icon button with `MoreVertical`. Items: Open in editor tab or
    Reveal in list, and Archive....

### Permission requests [current draft data, presentation]

- **Placement:** cards are pinned between the history and the composer, outside the
  history scroll, so they are never scrolled away. Several requests stack in host order.
  The stack has a 40% height cap with internal scroll, except in the §12 fallback. When
  there is more than one request, a section label reads "Permission requests · n".
- **Card style:**
  - Amble card language: `surface1` fill, 1px `border`, `borderRadius.xl`, `spacing[3]`
    by `spacing[4]` padding.
  - Leading icon: Lucide `CircleAlert` 14 in `statusDotWarning`.
  - Title: `title ?? name`, `fontSize.base`, `fontWeight.medium` (structural).
  - Second line: "Provider permission · {kind}", `fontSize.sm` `foregroundMuted`.
- **Actions:** one Button `sm` per `actions[]`, in host order, using the host's exact
  labels. `allow` behavior uses `secondary` and `deny` uses `outline`. The panel never
  shows "Allow all" and never synthesizes an action.
- **In flight:** the card's buttons are disabled. The chosen button shows its built-in
  `loading` spinner and the label "Sending...".
- **Option changed:** if the host reports that the option no longer exists, the card
  shows "This option is no longer available. Refresh the conversation." · **Refresh**.
- [needs contract] The controller tracks in-flight permission writes but does not
  project them (§17 #5).

### History

- **Layout:** `role="log"`, plain text with `white-space: pre-wrap`, no Markdown. Text
  uses `fontSize.content` (15) at line height 1.5. The content column is centred at
  `contentMaxWidth` (820) on wide layouts and spans full width on compact layouts.
- **User turns:** the Amble message bubble from `message.tsx`: `surface3`,
  `borderRadius["2xl"]` with a `borderRadius.sm` top-right corner, `spacing[4]` padding,
  right-aligned. The text is the user's exact text.
- **Agent turns:** plain text on the surface, with no speaker label. The agent's name is
  already in the header.
- **Reasoning:** collapsed under a muted "Reasoning" disclosure (Lucide `ChevronRight`).
- **Tool call:** one muted `fontSize.sm` line, "{name} · {status}", in the mono stack.
- **To-do:** a muted list.
- **Error:** text in `statusDanger` with a leading 6px danger dot.
- **Notification, compaction and plugin rows:** muted single lines.
- **Load older:** a `ghost` `xs` **Load older** button at the top while `hasOlder`. It
  reads "Loading..." while it loads, and the prepend keeps the reader's scroll anchor.
- **Follow mode:** if the reader is within 40px of the bottom, new rows scroll into
  view. Otherwise a floating `secondary` `xs` **Jump to latest** appears, without a
  count.
- **Empty and loading:** "No messages yet". Loading uses the same box with
  `LoadingSpinner` 14 and "Loading conversation...". [needs contract] No history
  loading or error state is projected today (§17 #9).

### Composer

The composer uses the shape of Amble's `composer/input`: a `surface1` container with a 1px
`borderAccent` border, `borderRadius["2xl"]` (Amble's 16px tangent point), and
`spacing[2]`/`spacing[3]` padding on compact, `spacing[4]` on wide.

- **Field:** `fontSize.content`, line height 1.4, `foreground` text, placeholder in
  `foregroundMuted`. It grows from 3 lines up to 40% of the view height, or from 2 lines
  when the view is under 320px tall. Ctrl/⌘+Enter sends and Enter inserts a newline.
  [current draft]
- **Send:** the chat's accent control, matching Amble's `sendButton`: 28px round, `accent`
  fill, Lucide `ArrowUp` in `accentForeground`, a tooltip "Send · Ctrl+Enter", and the
  accessible name "Send". While a send is pending it shows the accent-foreground spinner.
  The draft clears only when the host accepts that exact, unchanged text, so edits made
  after sending are kept. [current draft]
- **Hint line:** below the composer, `fontSize.sm` `foregroundMuted`,
  `role="status"`. It reads "Message {name}", or the reason sending is unavailable:
  - Offline: "Reconnect to send. Your draft is kept."
  - Archived: "Archived chats are read-only."
  - Denied: "This connection cannot message this agent."
- **Draft lifetime:**
  - [current draft] Drafts live only in each renderer's in-memory `Map`. Hiding a
    retained view keeps them. Closing a tab, disposing a view or reloading the window
    loses them.
  - [needs contract, §17 #12] Proposed: a bounded, window-lifetime, in-memory draft owner
    in the Amble Agents extension host, so closing and reopening a surface can restore
    acknowledged drafts.
  - Until that owner exists, copy must not promise that drafts survive Close. "Your draft
    is kept" applies only to hide, offline and failed-send cases within a live renderer.
  - Keeping drafts across window reloads needs a separate versioned storage contract and
    an owner decision. This document does not propose it.

### Model control and picker [presentation + needs contract, §17 #4, #7, #16]

The earlier `claude` text beside Send was provider context, not a model selector.
Replace it with **the selected model's display name first**, such as “Claude Opus
5.5”, with “Claude” as quieter provider context. Model names in the HTML are
synthetic fixture values, never a bundled catalog or availability claim.

**Existing agent — current integration decision.** The public `AmbleAgentHandle`
does not expose a model update method. The private `DaemonClient.setAgentModel`
is outside this adapter's public-root boundary. Therefore the extension offers
**read-only model details and Open Studio**, not a selectable list, for an existing
agent. Use the actual snapshot `model` / `runtimeInfo.model` via the host adapter.
Use a matching host catalog label only within the same host/provider scope; when
no label is returned, display the exact ID rather than inventing a friendly name.
`null` means unknown: render **Model unavailable**, with provider context; do not
infer a default, use the provider name as a model, or borrow the New agent choice.
An explicit host-reported default may be labelled “Host default”; absence is not
evidence of one. Archived details remain readable; no model writes are permitted.

**Trigger.** Follow `AgentControlTrigger` / `ComboboxTrigger`: quiet, rounded,
foreground model text, muted provider text and a Lucide chevron for an actual
picker. Existing-agent details use an Info glyph and the accessible name “Model
details: {full model label}, {provider}”; they must not say “Change model”. Desktop
uses 28px toolbar geometry, compact/touch uses at least 44px. Let the two-line
label shrink before Send; wrap controls as necessary. Do not reduce the model to
an icon or provider label at narrow widths. A truncated trigger keeps the full
name in its accessible name and tooltip; opening always shows the full exact ID
as selectable, wrapping text, reachable without hovering. No second accent CTA.

**One catalog, three scopes.**

| Opened from               | Picker heading and scope                                          | Selection effect                                                                                                                                              |
| ------------------------- | ----------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| New agent                 | “Choose model” · “New agent · {host}”                             | Select the exact `{providerId, modelId}` into this host + surface + New agent form only; return to form. Start agent remains the only creation action         |
| Orchestrator / helper row | “Choose model” · “Orchestrator · {host}” or “Helper {n} · {host}” | Change this opened host configuration draft and stable row identity only. Do not save, reorder helpers or change existing agents; Save owns the host mutation |
| Existing chat             | “Model details” · “{agent} · {host}”                              | Read-only actual model/provider and Open Studio. No model rows, custom input, Apply action or provider switching                                              |

Opening or dismissing any picker does not send, start, stop or restart a turn.
Choosing a new provider in New agent/orchestration is explicit. Keep that form's
prior selection per provider; never submit its old model under the new provider,
nor silently select the first catalog result. A missing current provider stays
visible as a saved value with an unavailable reason, rather than being replaced.

**Search and rows.** Use the `ModelBrowser` / `ModelBrowserRow` hierarchy, with a
single search field (“Search models or IDs”), quiet provider/source headings and
foreground model labels. Group by host-returned provider; only subdivide by a
source or connection when the host supplies that metadata. Different connection
IDs with the same label remain distinct. Search both display label and full exact
ID, retaining the provider on each result. Preserve host order within a group
unless matching relevance changes it. No invented favorites, recommendations,
context windows, costs, speed, capability badges or “best” labels.

The selected row has the muted Lucide Check and semantic selected state, not a
filled accent pill. A row grows for a long label and exposes its full ID as muted,
wrapping text. Selection identity is the exact provider ID + model ID, never the
label or row index. Saved/custom values missing from the current catalog remain
in a clearly separate “Saved selection” row with “Not in current catalog”; this
does not claim availability. Do not silently normalize, abbreviate, replace or
delete the submitted ID. Where the existing create/config owner accepts manual
IDs, retain an explicit **Enter model ID** disclosure and **Use model ID** action
with visible validation. This changes the form draft only. Preserve invalid or
partial edits visibly; they cannot fall through to an earlier valid selection.

**State and recovery.** Search and selected labels survive background refresh,
picker dismissal and a provider round trip within the live form. Late replies
must match the opaque host scope, provider and request revision; changing host or
form identity retires the old request. Keep catalog load state separate from a
model's selected/available state.

| State                               | Presentation and next action                                                                                                                                                      |
| ----------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Loading, no snapshot                | “Loading models…” and a small spinner; retain the selected label/ID, not a default                                                                                                |
| Refresh with snapshot               | Keep last-known rows and “Refreshing models…”; do not reset search or selection                                                                                                   |
| Loaded empty                        | “No models returned for {provider}.” Retain manual ID entry where supported; Open Studio for setup                                                                                |
| Search has no matches               | “No models match ‘{query}’.” Clear search; this is not an empty catalog                                                                                                           |
| Provider unavailable / host offline | Name that provider/host and the actual reason. Keep selections and last-known rows, labelled as such; no creation while disconnected. Open Studio or the existing reconnect owner |
| Catalog error                       | “Couldn’t load models for {provider}.” Retry refetches only that catalog; pending label “Retrying…”. Keep prior rows as “Last received”; do not claim Retry applied a model       |
| Existing model unknown              | “This host did not report the agent’s model.” Provider context and Open Studio; never display a guessed model                                                                     |
| Existing update unsupported         | “Model changes are managed in Amble.” Actual model details and Open Studio; do not promise Studio can change every provider/session                                               |

**Layout and access.** On desktop, New agent and orchestration open a popover
anchored to the model field, with `surface1`, `border`, `borderRadius.xl`, a search
header, and bounded scrolling rows. Compact containers use a bottom sheet with
the same content and a visible Close control. Derive the variant from this
webview's available width, not the VS Code window. Keep the whole sheet scrollable
at short heights/enlarged text rather than pinning a tall header/footer over the
list; no fixed minimum height may strand the last row or custom-entry action.
Keyboard search, Up/Down, Enter to select, and Escape to close follow Combobox.
Search/listbox announce the active option and selected state; closing restores
the invoking field. Compact modal content traps focus and makes its background
inert while open. The script-free HTML demonstrates settled layout only, not any
of these behaviors. Hidden pickers own no polling or keyboard shortcuts.

**Optional controls and future updates.** Thinking, mode and profile controls are
absent unless the host advertises applicable options AND the public adapter
supports their action in this scope. Never derive support from a provider name.
Profiles, if later exposed, apply their advertised bundle explicitly; a bundle
that would change an existing agent's provider cannot bypass the fixed-provider
rule. The HTML intentionally shows no invented thinking/profile controls.

A future existing-agent model action requires the supported public API, host
capability and canonical result contract before showing a picker. Retain the
confirmed model while “Changing model…” identifies the requested one. Disable
duplicate updates and sending during an unresolved change; never alter an active
turn or stop it to make a choice work. Only advertise “next message” if the host
contract guarantees that timing. A rejection retains draft + requested selection
and gives its real reason. Timeout/disconnect yields **Change result unknown**,
keeps confirmed and requested values distinct, and offers Refresh from host;
reconcile before explicit retry. An old acknowledgement cannot update another
agent/form or silently overwrite a newer selection. No success toast on dispatch.

### Archived and unscoped agents

- **Archived:**
  - The chat opens read-only, with an `Alert` `info` under the header: "Archived {date}.
    History is readable here; unarchive in Amble." · `outline` `sm` **Open
    Studio**.
  - The composer, Stop, permission actions and Archive are absent or disabled, each
    with its stated reason.
  - The controller refuses these writes too (§17 #6).
- **Unscoped** (`workspaceId: null`): readable and controllable like any other agent.
  The meta line says "No workspace".

## 6. Close vs Stop vs Archive

| Action  | Where                              | Effect                                                                                                                                                                                                                 | Confirmation                                                                                                                                                                                                                  |
| ------- | ---------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Close   | Tab ×, back control, hiding a view | Presentation only; the agent remains. The back control and hiding a retained view keep drafts in the live renderer [current draft]. Closing a tab or disposing a view loses them today, and keeping them needs §17 #12 | None                                                                                                                                                                                                                          |
| Stop    | Chat header, row kebab             | Cancels the current turn. The agent stays usable                                                                                                                                                                       | None. The button shows `loading` with "Stopping..." until the status leaves `running`. If cancellation fails, an inline error reads "Unable to stop. The provider may still be working." · **Retry**                          |
| Archive | Chat kebab, row kebab              | A global soft delete: it stops the agent and removes it from active lists on every device. The host decides which linked child agents are archived with it                                                             | Native modal: "Archive “{name}”? It stops this agent and hides it from active lists on every device. Linked child agents may also be archived under this host's policy. History stays readable under Archived." · **Archive** |

After archiving, the chat stays open in read-only state.

## 7. New agent

The form replaces the list (compact) or the chat column (wide). It follows
`app/docs/forms.md`:

- One model is constructed per open.
- Late data, such as providers or the model catalog, is applied explicitly, never by
  rebuilding the model.
- Selected labels are captured at selection time.
- Hint and error rows reserve their space so the layout doesn't shift.
- Fields use `sm` size: Lucide-chevron `SelectField`s and `FormTextInput` at 32px with
  `borderRadius.md`.
- Field labels use `fontWeight.medium`.

**Cancel** returns to the previous view and keeps the form values under the host
scope.

| Field                    | Source                        | Rules                                                                                                                                                                 |
| ------------------------ | ----------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Start in                 | Workspaces grouped by project | Required. Defaults to the workspace filter when exactly one workspace is chosen, otherwise to the last workspace used on this host. Independent of the filter         |
| Provider                 | `listProviders`               | Unavailable providers are disabled and labelled "Unavailable". If none are available: "No providers available on this host" · **Open Studio**                         |
| Model                    | Host catalog for the provider | Model-name-first searchable SelectField, using §5's picker. On catalog failure offer Retry and the retained manual-ID disclosure. The panel never substitutes a model |
| Title (optional)         | User                          | ≤ 200 characters                                                                                                                                                      |
| First message (optional) | User                          | ≤ 32,000 characters. The text is kept exactly as typed                                                                                                                |

- **Start agent** is this pane's primary action, a `default` (accent) `sm` Button. While
  starting it shows `loading` and the label "Starting...". On success the new chat
  opens. On failure an inline error appears and every field is kept.
- [needs contract] The current `start` action needs the selected workspace and provider
  and cannot carry a title or first message (§17 #3).

## 8. Model orchestration

**Entry points:** the view title menu, `editor/title`, or **Amble Agents: Edit Model
Orchestration**. The pane replaces the list (compact) or the chat column (wide). It is
built from Amble's settings components:

- **Section heading:** "Model orchestration" (`SettingsSection` heading style), with the
  `info` tooltip "Applies to every workspace on this host".
- **Host context:** the host row above the section shows which host the settings
  belong to.

Fields, inside one `SettingsCard`:

1. **Use orchestration** row: a `Switch` (34×20 track, 16px thumb) in the trailing slot,
   for `enabled`. While it is off, the remaining rows stay in a collapsed group labelled
   "Kept while off", and their values are preserved.
2. **Orchestrator** row: a Provider `SelectField` and the shared Model picker from §5,
   with its own “Orchestrator” scope. A saved model the catalog doesn't list shows as
   "{id} (not in current catalog)" and is never replaced.
3. **Helper models:** one row per entry (provider · model · `ghost` `xs` **Remove**),
   followed by a `ghost` `xs` **Add helper model** with Lucide `Plus`. Entries keep
   their saved order and can't be reordered. Maximum 128.
4. **Maximum workers** row: show the host's actual value read-only with **Open Studio**
   in the current integration. The public SDK cannot establish the required host
   capability, so the extension must not send a `maxWorkers` patch. A missing value
   says "Not reported"; absence does not establish a host default.
   A future capability-proven adapter may use a `FormTextInput` `sm` holding a whole
   number from 1 to 10, with "Enter a whole number from 1 to 10" as its validation
   error. The current patch cannot clear a saved value; no clear action is offered.

**Actions.**

- **Save** is this pane's primary action, a `default` `sm` Button. It sends only the
  changed fields.
- **Revert** is `secondary`. It restores the last host values.
- Both stay disabled until something changes. Field errors explain why Save is
  unavailable.

**Save states.**

- **In progress:** `loading` with "Saving...".
- **Success:** "Saved", and the fields re-read from the host's response.
- **Known rejection:** the error shows under its field. A denial uses an `Alert` `error`:
  "This connection cannot change host settings."
- **Unknown result** (disconnected, stale or timed out during the save): an `Alert`
  `warning` reads "Save result unknown. The host may or may not have applied these
  changes." Actions: `outline` **Reload from host**, which shows the host values next to
  the user's edits, and `outline` **Retry save**, which is disabled with its reason while
  offline. The user's edits are never discarded.
- **Unavailable:** "This host does not report orchestration settings" · **Open Studio**.

This is not a second orchestration core. The fields patch the existing host config
through `updateOrchestration`. [current draft operation; the states need contract,
§17 #4–#5]

## 9. Studio tools and remote desktop

- **Open Studio** and **Remote desktop** use the existing allowlisted
  `api.open("studio" | "remoteDesktop")`.
  - Remote desktop opens the host-only route without starting a capture.
  - Neither action changes agent, file or terminal authority.
- Tooltips: "Files, terminals, previews, publishing, schedules and settings" and "View
  and control this host's desktop".
- Targeted Studio links, such as revealing an agent or unarchiving one, are optional and
  feature-probed (§17 #8). Without them, the panel opens Studio at its own restored
  location.

## 10. Host switching and drafts

- **Scope key required.** Host-scoped keys are a prerequisite for restoring drafts across
  host switches. Agent IDs are only unique within one host, so a key built from the agent
  ID alone could restore one host's draft into another host's chat. The panel requires
  `scopeKey` from Studio (§17 #1). Without it, the panel shows "Amble update
  required" (§3) and never falls back to agent-ID keys.
- **Keys.** Each surface owns its drafts, keyed by host, surface and agent:
  - `{scopeKey}␀{surfaceId}␀agent:{agentId}` for chats.
  - `{scopeKey}␀{surfaceId}␀new` for the New agent form.
  - `surfaceId` identifies the Agents view, the Explorer section or a specific agent tab.
- **Switching.**
  - Every draft stays in memory under its original scope, including unsent New agent
    form values.
  - The new host shows only its own drafts. A draft never prefills a form or composer on
    a different host.
  - Switching back restores that host's drafts.
  - A one-time muted notice reads: "Drafts for {old label} are kept while this view is
    open." This needs only the scope key, because the drafts stay in one live renderer.
    The wording may change to "while this window is open" once §17 #12 exists.
- **Agent tabs.** A tab bound to another host stays open and read-only: "This chat
  belongs to {label}. Select that host to continue." Its draft is kept in its live
  renderer.
- **Late responses.** Revision and connection fences drop late responses, so they cannot
  fill the new host's list or chat. [current draft fences]

## 11. Multiple chats

- **Tabs.** Open in editor tab (row kebab, chat kebab, or Alt+Enter on a row) creates the
  tab for that `{scopeKey, agentId}`, or reveals the existing one. The tab title is the
  agent name, and VS Code truncates it.
- **Independent composers.** Every surface keeps its own usable composer and draft, as
  the current draft does. Opening the same agent in another view never disables or takes
  over an existing composer. Two surfaces showing one agent have two independent drafts
  (§10).
- **Duplicate sends.** Each send carries its own request ID, and only the surface that
  sent it receives the acknowledgement. The controller's busy and pending fences prevent
  duplicate submission. [current draft]
- **Independent selections.** The Agents view and the Explorer section each keep their
  own selection, separate from the tabs.

## 12. Keyboard, focus and accessibility

- **List:** a `listbox` with roving focus.
  - Up/Down/Home/End move between rows, and typing jumps to a matching name.
  - Enter opens the agent; Alt+Enter opens it in a tab.
  - Shift+F10 or the context-menu key opens the row kebab.
  - `/` focuses search while the list has focus.
- **Focus movement:**
  - Compact: opening a chat moves focus to the chat heading (`tabindex=-1`). Esc returns
    to the list and refocuses the row that was opened.
  - Wide: selecting with Enter keeps focus in the list, and Ctrl+Enter moves it to the
    composer.
- **Announcements:**
  - New permission requests are announced politely: "{name} needs input". The request's
    buttons follow its heading in tab order.
  - Every icon-only control has an accessible name and a tooltip.
  - Status text is a polite live region.
  - The history `log` announces completed messages only.
- **Focus ring:** Amble's `controlActive` ring, a 2px `accent` outline at offset 1. In
  high-contrast themes it switches to `--vscode-focusBorder` (§13). Visible focus is
  never removed.
- **Hit targets:** Amble control heights: `xs` 28, `sm` 32, field 44 only where a form
  is compact. Row hit areas fill the row.
- **Reduced motion:** `StatusRing` stops rotating and keeps its static ring and center
  dot. View changes are always an immediate swap; nothing else animates.
- **Enlarged text:** the root size is `calc(var(--vscode-font-size, 13px) * 14 / 13)`,
  so Amble's base of 14 tracks the user's VS Code font size. The Amble type ramp is in
  `rem` (`sm` 12/14, `content` 15/14). Spacing tokens stay in px. Control heights are
  minimums that grow with text. The layout breakpoint is 46rem.
  - Long model IDs and host labels wrap with `overflow-wrap: anywhere` in forms and
    truncate in rows. User text, including URLs and paths, is never truncated in the
    composer or history.
- **Short height** (under 320px): the toolbar collapses to one row (search and a Filters
  trigger), and the composer starts at 2 lines. History keeps a minimum of 80px.
- **Scroll fallback:** the pinned permission cards, the composer and the history all have
  minimum heights. When a short view or enlarged text leaves less space than those
  minimums need:
  - The chat column stops pinning and becomes one vertical scroll container, in this
    order: header, history, permission cards, composer.
  - The 40% caps are lifted, so cards and the composer scroll instead of clipping.
  - Stop, permission actions, the composer and Send stay reachable. Keyboard focus
    scrolls the focused control into view.
  - No essential control is ever clipped or hidden by overflow.
- **Status:** never shown by color alone. Indicators differ in shape (ring, alert
  circle, dot, archive icon) and are paired with text or an accessible name.

## 13. Amble visual system inside a VS Code webview

### Adapter (narrow, generated)

The panel renders Amble's existing design system. It does not add a theme or component
core.

- **Tokens:** generate the webview's token stylesheet (proposed
  `vscode-agents/media/amble-tokens.css`) from `packages/app/src/styles/theme.ts`
  exports at build time. The exports are the default light and dark color sets, the
  status and status-dot bands, `SPACING`, `FONT_SIZE`, `FONT_WEIGHT`, `BORDER_RADIUS`,
  `ICON_SIZE`, `DEFAULT_CONTENT_MAX_WIDTH`, and control geometry from
  `control-geometry.ts`. A drift check fails the build when the generated values differ
  from `theme.ts`. Values are never hand-copied (§17 #13).
- **Components:** a small CSS layer names one class per canonical component:
  `.amble-button[data-variant][data-size]`, `.amble-field`, `.amble-select`,
  `.amble-status-badge`, `.amble-alert`, `.amble-row`, `.amble-card`, `.amble-switch`,
  `.amble-composer`, `.amble-bubble`. Each class cites its owning component and reads only
  generated tokens. It contains no behavior, just the visual contract of the owner.
- **Theme selection:** VS Code's theme kind picks the palette.
  - `body.vscode-light` uses Amble's default light palette.
  - `body.vscode-dark` uses Amble's default dark palette.
  - Amble's other themes (zinc, midnight, Claude and so on) are a user preference inside
    the app. The extension cannot read it, so syncing it would need a contract. This
    document does not propose that.
- **High contrast:** `body.vscode-high-contrast` and `.vscode-high-contrast-light`
  follow the host's accessibility semantics.
  - The surface, foreground, border and focus tokens resolve to `--vscode-editor-background`,
    `--vscode-foreground`, `--vscode-contrastBorder` and `--vscode-focusBorder`.
  - Every control and card gains a 1px `--vscode-contrastBorder` outline.
  - Status indicators keep their shapes and text.
  - Amble's palette is not forced over a high-contrast theme.
- **Typography:** `'Source Sans 3', 'Segoe UI Variable Text', system-ui, -apple-system,
BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif`
  (`DEFAULT_UI_FONT_STACK`). The mono stack is `DEFAULT_MONO_FONT_STACK`. Source Sans 3
  only loads in the webview if the font file is bundled and the CSP allows `font-src`.
  Until then (§17 #14), the stack falls back to the system face. The mockup does not
  claim the bundled font is loaded.
- **Icons:** Lucide, the icon language of `lucide-react-native` in the app. A local
  inline SVG sprite holds only the icons used: Search, Plus, ChevronDown,
  ChevronsUpDown, ChevronLeft, ChevronRight, MoreVertical, CircleAlert, Square, ArrowUp,
  Archive, Monitor, Info, TriangleAlert. It uses a 24 viewBox, `currentColor` and stroke
  width 2. The static mockup retains the installed Lucide ISC notice in its source. Shipping the renderer still needs the bundled notice (§17 #15). The CSP keeps
  `img-src 'none'`.

### Token map

The canonical defaults below come from `theme.ts`.

| Role                            | Amble token                                               | Light                                 | Dark                                  |
| ------------------------------- | --------------------------------------------------------- | ------------------------------------- | ------------------------------------- |
| Workspace and chat surface      | `surfaceWorkspace`                                        | `surface0` #ffffff                    | `surface1` #1b1e21                    |
| List and sidebar surface        | `surfaceSidebar`                                          | #f4f4f5                               | #141618                               |
| Row hover                       | `surfaceSidebarHover` (= `surface1`)                      | #fafafa                               | #1b1e21                               |
| Row selected                    | `surfaceSidebarSelected`                                  | `surface3` #e4e4e7                    | `surface2` #24282c                    |
| Input fill / secondary button   | `input` = `surface2`; `secondary` = `surface3`            | #f4f4f5 / #e4e4e7                     | #24282c / #33383d                     |
| Text                            | `foreground` / `foregroundMuted` / `foregroundExtraMuted` | #1a1a1e / #62625e / #70706c           | #f2f2f0 / #b0b0ac / #93938f           |
| Borders                         | `border` / `borderAccent`                                 | #e4e4e7 / #ececf1                     | #2c3136 / #414950                     |
| Accent                          | `accent` / `accentForeground`                             | #326b9e / #ffffff                     | #326b9e / #ffffff                     |
| Destructive (confirm only)      | `destructive`                                             | #b04138                               | #c64f43                               |
| Status text                     | `statusSuccess` / `statusDanger` / `statusWarning`        | #3e704a / #9d433b / #7b5d39           | #6cb17b / #d8847b / #c09664           |
| Status tint (badge, alert fill) | `status*Tint`                                             | status at 12% (`1f`)                  | status at 16% (`29`)                  |
| Status dots                     | `statusDotRunning` / `Warning` / `Danger` / `Success`     | #268ae0 / #b37824 / #f12e2f / #299f51 | #5caaf6 / #db932e / #f7796d / #35c264 |
| Header hover                    | `interactionHighlight`                                    | rgba(0,0,0,.06)                       | rgba(255,255,255,.08)                 |

| Scale    | Values                                                                                                                                                                                                                     |
| -------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Type     | `sm` 12 (metadata), `base` 14 (interface), `content` 15 (messages, composer); weights 400 content, 500 structural labels; `ScreenTitle` 300 wide / 400 compact                                                             |
| Spacing  | 2, 4, 6, 8, 12, 16, 24, 32 (`spacing[0.5]`–`spacing[8]`)                                                                                                                                                                   |
| Radius   | `sm` 2 (bubble corner, shortcut badge), `base` 4, `md` 6 (sm fields), `lg` 8 (rows, md fields), `xl` 12 (xs/sm buttons, cards, xs alerts), `2xl` 16 (composer, bubble, md buttons, sm alerts), `full` (dots, send, badges) |
| Controls | `xs` 28, `sm` 32, field `md` 44, header 26; switch 34×20 with a 16px thumb; focus ring 2px `accent` at offset 1                                                                                                            |
| Icons    | `xs` 12, `sm` 14, `md` 16, `lg` 20                                                                                                                                                                                         |

Copy follows `app/docs/design.md` §10: sentence case, no trailing periods on labels,
and in-flight labels ending in "...".

## 14. Visual retention map

This table maps each element of the previous draft (generic VS Code styling) to its Amble
replacement and the component that owns it.

| Previous draft element                                                     | Amble replacement                                                                              | Owner                                                                                                         |
| -------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------- |
| `--vscode-sideBar-background` / `--vscode-editor-background`               | `surfaceSidebar` (list) / `surfaceWorkspace` (chat)                                            | `styles/theme.ts`                                                                                             |
| VS Code list hover and selection colors                                    | `surfaceSidebarHover` / `surfaceSidebarSelected`, `borderRadius.lg` rows                       | `sidebar-workspace-row.tsx`                                                                                   |
| Bespoke shapes (pulsing dot, diamond, triangle, hollow ring, dash, square) | `StatusRing`, `CircleAlert` 12, 6px dots, Lucide `Archive`                                     | `status-ring/`, `sidebar-workspace-row-content.tsx`, `status-dot-color.ts`                                    |
| Trailing "Needs input" outline pill                                        | Removed; the activity line "Needs input" and the leading alert carry it                        | `library-view.ts` `workspaceActivityLabel`                                                                    |
| Status labels used outside agent rows                                      | Canonical `StatusBadge` variants and tints; no new outlined pill or invented status            | `components/ui/status-badge.tsx`                                                                              |
| 2px-corner VS Code buttons                                                 | `Button` variants and sizes (`xl`/`2xl` radii)                                                 | `components/ui/button.tsx`, `control-geometry.ts`                                                             |
| VS Code input styling                                                      | `FormTextInput` / `SelectField` `sm` (`md` radius, `surface2`)                                 | `components/ui/`, `app/docs/forms.md`                                                                         |
| Plain textarea with a text "Send" button                                   | Rounded composer container with a 28px round accent ArrowUp send button                        | `composer/input/input.tsx`, `composer/pill-styles.ts`                                                         |
| Provider-only `claude` text beside Send                                    | Model-name-first details trigger; fixed-provider, read-only fallback in current SDK            | `composer/agent-controls/control.tsx`; extension adapter boundary                                             |
| Model datalist / raw ID field                                              | Searchable model rows, selected Check, full ID, retained manual entry; popover / compact sheet | `composer/agent-controls/model-sheet.tsx`, `components/model-browser.tsx`, `components/model-browser-view.ts` |
| Message rows with kind labels                                              | User bubble plus unlabeled agent text at `content` size                                        | `components/message.tsx`                                                                                      |
| Warning-rail permission box                                                | Amble card (`surface1`, `border`, `xl`) with structural title and Button actions               | `app/docs/design.md` §5, §12                                                                                  |
| Bordered banners                                                           | `Alert` `info` / `warning` / `error` (quiet tinted border, outline actions)                    | `components/ui/alert.tsx`                                                                                     |
| Orchestration form fields                                                  | `SettingsSection` / `SettingsCard` / `SettingsRow` with a `Switch`                             | `@/components/settings`, `app/docs/forms.md`                                                                  |
| VS Code focus border                                                       | `controlActive` accent ring; `--vscode-focusBorder` only in high contrast                      | `control-geometry.ts`                                                                                         |
| `--vscode-font-family`                                                     | `DEFAULT_UI_FONT_STACK` (Source Sans 3 when bundled)                                           | `styles/theme.ts`                                                                                             |

## 15. Behavior retention map

| Existing control (draft `view.js` / `extension.ts`) | New location                                                                   | Evidence needed                                                                                                   |
| --------------------------------------------------- | ------------------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------- |
| Connect button, `amble.agents.connect`              | Host row **Change** / empty card **Select host**; the view title entry is kept | One shared chooser selects the host for Studio and Agents                                                         |
| Refresh button                                      | View title / `editor/title` Refresh; Alert **Retry**                           | Refresh after an error clears `detail`                                                                            |
| `status` / `detail` text                            | Host row state plus `Alert` detail                                             | Every state in §3 renders                                                                                         |
| Workspace select (filter and creation combined)     | **Workspace** filter (§4) and **Start in** (§7)                                | Filtering never changes the creation workspace                                                                    |
| Agent select                                        | Sidebar-style rows and sections                                                | Archived and unscoped rows are visible                                                                            |
| Provider, Model, datalist, Start agent              | New agent form                                                                 | Manual model entry works when the catalog fails, with no substitution                                             |
| Host catalog and saved orchestration IDs            | Shared picker, separate New agent and orchestration draft scopes               | Stale replies fenced; saved/custom IDs and labels survive refresh/provider round trips; parent validation pending |
| Existing-agent provider context                     | Model details with provider and full ID, plus Open Studio                      | Unknown is explicit; no unsupported model write, provider change or turn restart; parent validation pending       |
| `setAgentScope` all/workspace                       | Workspace filter "All workspaces". The Studio companion keeps the action       | No regression in the companion                                                                                    |
| Permission section and actions                      | Pinned permission cards                                                        | Exact action IDs and labels; denial when the request changed                                                      |
| History, Load older history                         | Chat log, **Load older**                                                       | Scroll anchor kept on prepend                                                                                     |
| Draft, hint, Send, feedback                         | Composer, one per surface                                                      | Clears only on accepted, unchanged text; late acks ignored; drafts independent per host, surface and agent        |
| Stop agent                                          | Header **Stop**, row kebab                                                     | Stopping and failure feedback                                                                                     |
| `archive` + `confirmArchive`                        | Kebabs → native confirm                                                        | A cancelled confirm changes nothing; stale selection and archived writes are refused                              |
| `loadOrchestration` / `saveOrchestration`           | Orchestration settings pane                                                    | Validation 1–10, model rows, unknown-result recovery                                                              |
| `amble.agents.studio` / `.desktop`                  | View title, `editor/title`, inline recovery                                    | Allowlist unchanged                                                                                               |
| Agents view, Explorer section, Open Agent Tab       | Retained; tabs become one per host and agent                                   | Independent close and dispose                                                                                     |
| Selection-only `setState`                           | Retained, plus per-surface filter IDs. No drafts and no search text            | No content persisted                                                                                              |
| Workspace-trust gate                                | Retained (untrusted workspaces are unsupported)                                | Writes recheck trust                                                                                              |

The Agents panel is a new presentation of these controls. It removes no capability.

## 16. Mockup (`panel.html`)

The mockup is static and self-contained. It has no scripts, no network access and no
external resources. It is labelled DESIGN PROPOSAL and uses the canonical light and dark
token values as CSS variables. It falls back to local fonts and does not claim Source
Sans 3 is loaded. VS Code chrome is drawn separately, in neutral VS Code colors.

Synthetic data is the same in every frame. Host: "Studio PC". Agents:

- Needs input (1): "Add offline sync to notes app".
- Working (2): "Write sync conflict tests" and "Review image upload limits...".
- Other agents (3): "Fix flaky login test" (Failed), "Landing page copy pass" (Idle),
  "Scratch questions" (No workspace, Not running).
- Archived (2): "Migrate settings storage to the new schema" and "Old onboarding
  experiment".

Frames:

- **A.** Dark compact list at 280px.
- **B.** Dark wide tab at 800px, filtered to `offline-sync`, showing a chat with a
  permission card.
- **C.** Light compact archived chat at 360px.
- **D.** Light orchestration pane at 360px with an unknown save result.
- **E.** Light New agent form at 360px.
- **F.** Dark New agent form at 800px with an open anchored model picker.
- **G.** Light compact model sheet at 360px, including a long saved model ID.
- **H.** Dark existing-agent model details at 360px: actual model, read-only,
  with Open Studio. No selectable list or implied update support.

Below the frames, state specimens show loading, empty, no matches, unavailable,
error/retry and unknown update outcome. They are alternate states, not simultaneous
alerts in one picker. Every added frame and state remains static/synthetic.

## 17. Implementation checklist (extension-local contract and packaging additions)

All items are additive. None touches `packages/protocol`.

- **#1 is required.** Amble Agents must check for `scopeKey` in `requireAmbleApi`. A
  Studio build without it gets the update-required state, with no fallback to agent-ID
  draft keys. Amble and Amble Agents update together.
- **#8 is optional and feature-probed.** Without it, Open Studio opens without a target.

1. **Host scope (required).** Add `ViewState.host = { label, scopeKey, identityColor? }`
   and `SharedConnectionInfo.scopeKey`.
   - The scope key is an opaque, stable value, such as a hash of the saved-record ID or
     server ID. It is never a URL, home path or credential.
   - A Studio API without it fails the Agents compatibility check with
     `AMBLE_AGENTS_STUDIO_UPDATE_REQUIRED`.
2. **Per-surface sessions.** One `createAgentSession()` per surface, each with a
   `surfaceId` for draft keys. Add an agent-tab registry keyed by
   `{scopeKey, agentId}`. This replaces the single editor panel and the shared selection.
   Register the view providers with an "update required" state when the API check fails.
3. **`start` action.** Carries `workspaceId`, `providerId`, `model`, `title?` and
   `prompt?`, validated against host lists rather than the current selection.
   `CreateAgentInput` already accepts `title` and `prompt`.
4. **Models per provider.** `listModels(providerId)` feeds the shared New agent and
   orchestration picker. Key results by opaque host scope + provider; fence each
   request revision. Project `loading | ready | error` separately from provider
   availability/connection state, retaining any previous snapshot as stale. Empty
   is only `ready` with zero rows. Preserve each model's exact ID and host label.
5. **Per-action results.** `stopResult`, `permissionResult` (plus
   `pendingPermissionIds`), `archiveResult` and `orchestrationResult`, each with
   `outcome: ok | rejected(code) | unknown`. Also
   `orchestrationStatus: loading | ready | unavailable | error`.
6. **Archived guard [current draft, needs validation].** The controller now refuses
   send, stop, archive and permission actions for archived agents (code
   `AMBLE_AGENT_ARCHIVED`). The corresponding regression is authored but not run. The
   proposed UI must explain these unavailable actions.
7. **AgentDto fields.** Project fields that already exist in the host snapshot:
   `parentAgentId` (label `amble.parent-agent-id`), `updatedAt`, `requiresAttention`,
   `attentionReason`, `model`, `providerUnavailable`. The panel may nest children, sort
   by recency or show "Ready to review" only after these exist.
8. **Studio targeted link (optional, feature-probed).** `open("studio", { agentId })` to
   reveal or unarchive an agent.
9. **History state and visibility.** Add `timelineStatus: loading | ready | error`, and a
   `setVisible` action that releases and restores the timeline subscription without
   clearing the selection.
10. **Projects.** Add `projects` to `ViewState` so Start in can group workspaces by
    project, and so rows can tell apart workspaces with the same name.
11. **Live inventory.** Confirm the Agents session enables `observeAgentInventory`. If
    not, the list must say "Updated on refresh".
12. **Window-lifetime draft owner.** Today drafts live in each renderer's `Map` and are
    lost when that renderer is disposed. **Not implemented.**
    - **Placement:** a bounded in-memory store in the Amble Agents extension host.
    - **Keys:** `{scopeKey, surfaceId, agentId | "new"}`.
    - **Contents:** user-authored draft text and New agent form values only. Do not copy
      connection URLs, home paths, owned credentials or provider history into this
      store. Preserve the user's text exactly; do not strip legitimate URLs or paths
      from a message. Nothing goes to `setState`, `globalState`, files or SecretStorage.
    - **Bounds:** limits on entry count and total bytes (for example 64 entries and 32 KB
      per message draft). Never evict an unsent draft automatically, including drafts
      from closed views. At the limit, keep the existing drafts and explain that the new
      draft is held only in its open view. Offer explicit copy or discard choices before
      claiming close-and-reopen retention.
    - **Lifecycle:** publish draft changes while the renderer is alive, and show whether
      the extension host has acknowledged the latest snapshot. Restore acknowledged
      snapshots on attach. A disposed renderer cannot supply its last text, so disposal
      alone is not a save mechanism. Keep a final checkpoint where the lifecycle
      permits it, and do not promise retention of an unacknowledged edit. A send the
      host accepts clears the entry only if the text is unchanged.
    - **Disposal:** cleared when Amble Agents deactivates or the window closes.
      Disconnecting a host keeps that host's entries for the rest of the window's life.
13. **Generated Amble token stylesheet.** Build `amble-tokens.css` from `theme.ts` and
    `control-geometry.ts` exports, with a drift check. Map high contrast to `--vscode-*`
    semantics (§13). Add the thin component class layer, citing each owner.
14. **Interface font.** Bundle Source Sans 3 (OFL-1.1) in the extension media. Widen the
    CSP to `font-src ${webview.cspSource}`, and add the notice to the extension's
    third-party notices. Until this is done, the panel uses the system fallback.
15. **Lucide sprite.** Add an inline SVG sprite of the listed Lucide icons, with the ISC
    notice. No icon font and no `img-src` change.
16. **Model details and selection contract.** Project nullable `AgentDto.model`
    (`null` = unknown) from the actual host snapshot/runtime info; retain raw ID and
    display label separately. Current public SDK has no existing-agent model update:
    use read-only details + Open Studio, fixed provider. New agent and orchestration
    select into separate form drafts and send their exact IDs through existing
    create/config actions. A future public model-update adapter must first expose
    applicable capability, origin/request identity, pending state, and
    `ok(canonical snapshot) | rejected(code) | unknown`; it cannot use a private
    daemon method to bypass this boundary. §5 defines its conditional UX, not an
    instruction to implement an unsupported action.

Everything else is presentation work in the Amble Agents renderer: layout, sections,
filters, search, rows, indicators, cards, independent composers, confirm copy and
keyboard handling.

## 18. Verification still required

Model-selector source owners reviewed for this revision (paths relative to repo):

- `app/packages/app/src/composer/agent-controls/control.tsx`: toolbar versus sheet
  geometry, quiet trigger, full wrapping sheet value.
- `app/packages/app/src/composer/agent-controls/model-sheet.tsx`: model-name trigger,
  provider restriction, adaptive sheet and bounded content.
- `app/packages/app/src/composer/agent-controls/index.tsx`: host-backed options,
  capability-dependent controls and app-owned model changes. Its private-client
  update operation is not an extension public API.
- `app/packages/app/src/components/model-browser.tsx` and `model-browser-view.ts`:
  searchable rows, provider/source grouping, selected Check, loading/error/retry,
  explicit scroll ownership and initial provider view.
- `app/packages/app/src/styles/theme.ts`: canonical palette, spacing, radii,
  typography and the honest local-font fallback.
- `app/packages/client/src/index.ts` (`AmbleAgentHandle`): snapshot/runtime info,
  supported public actions and no model update method.
- `app/packages/vscode/src/contracts.ts` and `host/service.ts`: extension-local
  model DTO and provider catalog adapter. Concurrent implementation edits remain
  the implementation owner's responsibility; this review is not their acceptance.

**Historical evidence, previous exact design inputs only.** The parent reviewed
all five standalone HTML frames in an offline Chromium capture:
280px dark list, 800px dark conversation, and 360px light archived, orchestration and
new-agent views. `render-03` passed in 0.789 seconds with stable HTML, no page errors,
no remote requests, no horizontal frame overflow and keyboard access to Send in a
280px-high view. The browser closed. Fourteen source-only structure/retention checks
passed. Earlier harness setup and stalled-render failures are retained separately.
Those inputs were `panel.md` SHA-256
`43da3ea7edbb4c89fea62d5838bce564402c902db054e5ea48023028bf5c995d` and
`panel.html` SHA-256
`28bd8c6d57d038b05f9a8cd9c716f70eac08a386d249d6a08feb2ff35db4f050`.
The Astra model-picker revision changes both inputs: old captures and source review
are not passes for this revision. Parent rendering and source review are pending.
Even fresh static checks cannot prove extension actions, host authorization,
draft persistence or an installed VS Code webview.

Receipts, input hashes and captures are under
`C:/Users/user/Documents/GitHub/AmbleEngineering/vscode-agents-split-20261007/amble-visual-refinement-01/`.
No app build, VSIX packaging, installation or runtime extension test was run. The
canonical values were read from source. Screenshots in `docs/design/ui-comparisons`
are historical fixture evidence of Amble's look. Before this design establishes
runtime or installed evidence, it needs:

- Renders at 280, 360 and 800px in VS Code light, dark, high-contrast and
  high-contrast-light themes, plus enlarged VS Code font size and reduced motion.
- A drift check between the generated tokens and `theme.ts`.
- Draft and late-acknowledgement cases across host switches.
- A test that the draft store never silently evicts unsent text, and that closing during
  a pending draft acknowledgement reports the actual retention boundary.
- Close and reopen of tabs and views: drafts come back only with §17 #12. Without it they
  are lost, and the copy promises nothing more.
- Denial, stale-action and archived-write refusal cases.
- Orchestration unknown-result recovery.
- New-agent/orchestration catalog states, exact custom IDs, provider round trips,
  long labels, keyboard/focus return and short-height/enlarged-text sheet scrolling.
- Existing-agent actual/unknown model details, fixed provider, unsupported-update
  fallback and no hidden calls to private model-update APIs. If later supported,
  cover rejection, unknown outcome, stale acknowledgement and active-turn semantics.
- Installed checks of both matched VSIX files sharing one connection.
