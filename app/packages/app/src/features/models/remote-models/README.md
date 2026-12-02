# Models from other devices

`index.ts` exposes the shared-model section, selection helpers, and runtime bridge.
`runtime/index.ts` is the UI-free public entry for the host runtime's bridge import.
AI & agents → Orchestration → Remote agent here can save up to 32 source-device/provider/model selections. The source
host advertises its admitted provider IDs; only connected, feature-capable hosts
with available models appear as new choices. Saved offline choices can be removed.
The section is one "Models across computers" block with an explanation of both
directions and two groups in order: "Use models from other computers" (one card
per paired computer, with its chosen models nested inside) then "Share this
computer's models" (the host's model access
policy, opened by a bare **Permissions** button under that heading, with no
repeated label or hint, in its `models-sharing` presentation). A host
advertising `modelLending`
adds Owner controls for Developer grants and limits, live use, Stop, and paged
history below that policy. The grant and limits share one saved draft; activity
polls only while the Remote agent here submenu is visible and Settings is focused.
Developers see only the provider and model entries the lender granted; a
whole-provider entry includes models enabled later only while the host still admits
the source for lending. Owner and local provider access retain their existing owners.
Saved migrated grants remain visible for explicit removal; their presence does not
prove current lending eligibility.
Older hosts retain the policy card. Both group headings are structural
labels — `foreground` at the medium weight — not muted section titles, which
disappear against the dark surface. A card per computer shows that computer's own
state — connected, offline, older host, denied discovery, still checking, or
nothing to share — with the reason on the card rather than hidden behind a
disclosure, and its eligible provider counts come from the same
`collectSelectableModels` rule the model browser uses, so the summary cannot
disagree with what "Choose models" offers. Saved offline choices remain under
their computer, and choices from a removed pairing stay visible until removed.
Live host labels take priority, followed by saved provider labels and finally
the server ID. A source computer still enforces its policy at use.
Borrowed inference failures surface on the source card. A successful request
clears the previous failure. A Developer with no granted models sees a sharing
empty state rather than a discovery error.
When the source provides request-specific provider diagnostics, the bridge
forwards them to the execution host for the conversation error and shows the
original provider message on the source card. This preserves quota reset text
and provider restrictions. Older sources without details retain readable
code-based explanations. Successful requests clear the detailed failure too.

The section picks a provider first, then a model, through the shared model browser
(`model-selector.tsx`), including when one provider is eligible. Search stays in
the browser. Each
connected computer contributes one provider group per admitted provider
(`provider-groups.ts`) so two computers running the same provider stay distinct;
group ids are namespaced and keep the real provider glyph. Choosing a model
toggles it and leaves the browser open, and the selected rows remain listed with
their removal buttons.

Local providers sharing an opaque endpoint key appear under one source-computer
heading in the card and picker. The picker rows and saved selections still use
each model's original provider ID; older hosts without the key retain separate
provider headings.

`computer-cards.ts` owns the presentation-only derivation behind a card: the ready
provider rows, the reason groups shown under "Details" (ready / not shareable yet
/ turned off on that computer), the card's status and hint, and the health of a
model already in use. A model's health is a word plus a glyph rather than a pill —
`from Studio Mac mini · Offline` — and a reason line only appears when the word
cannot carry it, so an offline computer is not described twice. A model that is
ready carries a quiet check. `agent-tools.ts` derives the capability line from the
execution host's remote tool list
(`server/agent/providers/remote/gateway-tools.ts`) instead of restating it, so the
copy cannot claim a tool the loop cannot run. The capability line sits beside
"Choose models". `disclosure.tsx` is the disclosure the cards use for provider
details. `computer-card.tsx` is one computer's card, and
`visual-theme.ts` only exists so the appearance test can drive both themes from
one place.

The source-computer card also shows discovered providers that are not admitted
for this connection without making their models selectable. Native Codex account
models are admitted only for a current Owner connection. An owner can open the source computer's existing Local Models sheet
to find or configure a running local endpoint; closing it leaves the execution
computer and its selections unchanged. Loading and unavailable discovery remain
distinct from an empty eligible catalog. Cached provider names remain visible
when discovery fails, but their models cannot be newly selected until the source
reports ready again.

The admitted source adapters are enabled OpenCode and Claude providers,
including profiles derived from either. A current Owner connection also admits
enabled Codex and Codex-derived signed-in account profiles. Separately installed local models such as
Ollama Qwen use their saved OpenCode-derived profile for discovery and direct
OpenAI-compatible inference on the source computer. Other OpenCode-derived profiles,
including DeepSeek, use OpenCode sessions. A Codex-derived
profile with an explicit OpenAI API key and the first-party OpenAI endpoint uses a
tool-free Responses API request. The source computer advertises a model only after
that provider is configured and enabled. Other provider adapters remain unavailable
until their source-inference paths are verified. Physical-device and live-provider
acceptance are separate.

### Signed-in accounts on Owner computers (2026-10-12)

Use models from other computers keeps the existing provider/model chooser and
saved selections. Owner/Account connections with current `daemon.manage` on both
computers can use the source's signed-in Codex or Claude models without adding a
Developer lending grant or transferring the account. The native account and
credentials stay on the source computer; inference input and output cross the
paired bridge. Source admission rechecks current authority during each request.
Known restricted native accounts remain excluded from Developer lending.

Codex source inference requires Codex 0.156.0 or newer, verified from the native
initialize response. An older or unidentified runtime returns a readable update
error when used. The source adapter disables project execution environments,
MCP, hooks, apps, shell execution and web search, denies native approvals, and
uses an ephemeral read-only session. Codex may still load and read source-account
skills; this is an Owner-only exception, not the tool-free boundary promised for
Developer lending. Claude retains its existing tool-free source configuration.
Explicit OpenAI API-key profiles retain the separate tool-free Responses path.
See [the implementation record](../../../../../../docs/implementation/owner-account-remote-models-20261012.md)
for the retention map and outstanding paired installed/live-provider checks.

HostRuntime owns the bridge lifetime. The app must remain connected to both hosts.
It forwards bounded inference messages over the existing authenticated clients;
credentials remain at the source. The execution host requires `daemon.manage`.
The source host admits an Owner or, when its models policy allows it, a Developer
for discovery and inference only. The Developer needs a live pairing with
`workspace.write`; no project on the lender is required. The bridge registers
routes only where this app holds `daemon.manage`. Old hosts without
`remoteModels` support receive no new calls, and lending settings and activity
RPCs are offered only when the host advertises `modelLending`. Model selection
is not a permission grant.

The execution host runs the tool loop through its existing project filesystem
gateway. This adapter lists, reads and searches permitted source files, edits
existing files, and creates
new files (with any parent directories they need) through that same gateway; a
create never overwrites an existing file, and a refused create leaves nothing
behind. On an execution host advertising `remoteModelTerminalTools`, the agent
can create, read, send input to and stop terminal sessions it owns in that
project. Older hosts omit the flag, so the computer card still says terminal
commands are unavailable. The managed adapter does not support external MCP
tools; it does persist bounded conversation context for same-agent reopen.
Source sessions apply their provider-specific inference restrictions described
above; the OpenAI API request sends `tools: []` and `tool_choice: "none"`.
Requested workspace tool calls return as bounded data for the execution host's
tool loop. The Codex source-skill exception does not grant access to the execution
computer's project or expand Developer lending.

`remote-agent-panel.tsx` is the Orchestrate sheet's "Remote agent here" mode: a
model on another computer drives an agent that works in this computer's project.
It resolves the provider the execution host already publishes for the chosen
source computer and model, creates the agent through the ordinary `createAgent`
path, and navigates with the same helper cross-host "Open chat" uses.
`remote-agent-source.ts` owns that resolution and nothing else: the host's
provider snapshot is the only source of the provider id, because the id is the
host's own naming convention and a route's live models are exactly the saved
selection it serves. A computer that is offline, too old, or refusing access
stays listed in the picker with its own state named beside it and, when it cannot
be chosen, its reason as that row's description. One unmet requirement at a time
is reported above the footer, and one muted line under the picker says so when no
computer can be used. Choosing a model this computer has no provider for yet adds it
through the existing selection path first, so the panel never offers a run the
host cannot start.

A running remote agent can select another saved model on the same source
computer between turns. The host confirms the new route before the picker
reflects it; an in-progress turn or unavailable route leaves the prior model.
Changing to a different computer or local provider starts another agent because
the running agent retains its provider and workspace authority.

### Run location picker (2026-10-04)

Orchestrate's remote-agent **Where it runs** selector uses the shared searchable
SelectField. Both the selected value and result labels use the project's custom
name, falling back to its display name. Multiple workspaces in one project remain
available, with their workspace titles as secondary result details. Search,
keyboard navigation and compact presentation belong to the shared control.

| Existing behavior                                          | Retained location and verification                                                                                                                                         |
| ---------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Current chat's run location                                | Seeds the project selector; browser coverage checks the custom project name.                                                                                               |
| Choosing another execution workspace                       | Existing workspace options remain reachable through project search; the chosen ID and directory are submitted together, including when opened without a current workspace. |
| Source computer/model selection, task draft and run guards | Existing panel owners remain; the panel browser suite covers source availability, selection saving, attachments and duplicate submission.                                  |
| Host authorization and remote confirmation                 | The ordinary `createAgent` request and `confirmRemoteAgent` remain unchanged.                                                                                              |

The panel and Orchestrate visual browser suites pass 28 cases, including real
project search, no results, selection and reopening. Themed desktop (1280px) and
compact (390px) captures were inspected; these are browser fixtures, not installed
desktop or physical-device acceptance. App and desktop type checks pass.

Disconnect, revocation, cancellation, or bridge disposal retires the pinned route
and its pending work. Reconnection does not migrate an existing agent session to
a new route. Unit tests cover selection and forwarding; isolated browser smoke
coverage uses the real section with mocked host hooks. Live paired-device and
provider acceptance is still required.

The execution host includes the source server ID in each remote provider's
snapshot entry. The model browser uses that ID to show the saved source
computer's macOS, Windows or Linux mark; a source with unknown platform uses
the generic monitor. The generated `<source computer> · OpenCode` execution
choice uses the existing OpenCode glyph in its provider row, model rows and
drilled-in heading; the managed choice keeps the source computer's platform mark.
The picker identifies that native variant by its stable generated provider ID,
including older snapshots without executor metadata. Provider/model IDs and
source context stay unchanged. Local provider rows keep their provider glyph. This is
optional display metadata, so older hosts and clients retain model selection.

## Native execution choice (0.1.7 worktree)

After saving desktop model selections on the execution computer, the ordinary New
Agent picker also offers `<desktop computer> · OpenCode`. This variant runs the
installed OpenCode agent on the execution computer, with its existing tools,
approvals and MCP configuration. Only inference travels through the paired bridge.
It requires execution-host Owner authority. Source model and project selection do
not grant that authority. The original computer provider and Orchestrate's Remote
agent here keep the managed project gateway and Developer permission boundaries.

The native variant preserves native conversation history on reopen. Changing its
source model starts a new native session. Existing remote sessions retain their
managed context and model switching. No renderer flow or capability negotiation is
replaced. Installed laptop and mixed-version acceptance remain pending; see the
[implementation record](../../../../../../docs/implementation/remote-local-model-v017-20261004.md).

## Developer lending eligibility

The lending picker filters All models and individual choices using the host get
response's optional `eligibility` metadata (`ModelLendingEligibility`). Only an
exact provider ID with `allowed: false` is excluded. Uncertain sources remain
selectable; provider and model names do not establish a restriction. The host
identifies restricted native account access from authentication metadata and
enforces it during use. API profiles and unreviewed local/routed sources remain
available under the owner's clarified policy.

Older hosts without metadata retain normal model selection. The picker has no
approval explanation or host-update notice. Limits, activity, history and
confirmed Stop remain available.
Saved unavailable grants have named Remove controls; removal edits the existing
shared grant/limits draft and requires Save. With metadata present, saving a blocked
grant asks for its removal and preserves all other draft values. Failed saves and
collapsed disclosures retain drafts. Owner-only policy still hides grant/limit UI.

Retention/check map: grants and removal stay in Models lent to developers; defaults
and per-person overrides stay in Limits; current requests and confirmed Stop stay
in In use now; cursor paging stays in History. Focused lending browser tests cover
known restrictions, uncertain sources, stale removal with limit retention,
absent metadata and these existing controls. The themed section browser fixture
covers denied saved grants at desktop and compact widths; fixtures do not establish
live-provider, installed desktop or physical-device acceptance.
