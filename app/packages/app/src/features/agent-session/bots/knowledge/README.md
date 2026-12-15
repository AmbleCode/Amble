# Bot research, memories and reviewed learning

Public entry: `index.ts`. `BotsKnowledgePanel` composes the existing Bot document,
specialist, canonical conversation and injected host/composer ports. Its exact
target is `{serverId,workspaceId,agentId,draftId,dotId}`. Research preparation now
receives `prepareResearch(target,dot,task)`; the panel's own conversation picker
never falls back to the outer screen's selected conversation.

The parent keeps the panel mounted and passes `active={sheetVisible}`. Visited
exact-target instances remain mounted across picker and offline changes, retaining
task/memory drafts, original memory IDs, proposal/destination forms and exact
unknown requests. Inactive instances pause loads and invalidate late responses;
no polling runs. Reconnection refreshes metadata without replaying a write.
Pending retry/export controls remain visible even after a successful refresh.
Root must fence composer and owner callbacks against the full current target.

The selected host's knowledge API owns research records. Current-thread captures
and the explicit reusable archive are separate. Query, brief, real reported
source title/URL/excerpt, provenance, limitations and partial/failed/cancelled
outcomes remain available and exportable. Sources are agent-reported reference
data, not independently browser-verified claims. Rendering starts no research or
provider; preparation writes an ordinary unsent request.

Memory editing is explicit and revision checked. Recall reads current authorized
enabled records before calling the unsent composer. Preferred
`reviewProjectMemory(target,memory)` lets Root re-fetch its current revision,
validate canonical agent/workspace/project and compose the actual
`openProjectMemory` / `ProjectMemoryPanel`. `stageBotMemoryInProjectBrief` stages
only into an empty existing draft; explicit Save and filesystem revision/conflict
authority remain there. Static legacy `projectMemory` is used only for a matching
conversation when the preferred port is absent. A denied preferred review never
falls back to a prior project's model or overwrites its draft.

Learning shows actual captured evidence and immutable proposal text/digest.
Approved memories save once. Approved skills have two reviewed existing owners:
the catalog can replace an explicitly selected editable definition using its
current revision, and `prepareNewSkill(target,proposal)` opens **Review new project
skill** through public `setup-import` (`openSetupImport`, `SetupImportSection`).
Root prefills exact approved content/source/digest for an approved project; the
owner retains explicit namespace/provider destination, file/provenance preview,
review/apply and no-overwrite. Missing project/support is explained and export
remains available. Opening review is not an applied receipt; after actual import,
`apply_skill` can read identical approved bytes and record the real revision
without rewriting them. Provider loading remains with its existing owner.

Skill selection is disabled during a read. A synchronous selection guard and
generation/key checks prevent delayed A from being displayed for B or another
scope. Rejected selections retain their actual current identity.

The optional negotiated `learning` port composes **Learning model and schedule**
without replacing the existing proposal owners. It selects an independent
canonical conversation with its actual model and an exact existing schedule;
Prepare and Review open their normal unsent agent/schedule owners. Publishing is
a separate explicit action on an approved exact skill proposal. Published-version
withdrawal and the existing delivery policy remain separate from collection.
**Publish reviewed skill** opens `skill-publication` with the approved definition
and optional owner-authored companion JSON. **Review publication files** asks the
host for the exact bounded file/path/digest preview. A separate confirmation
publishes that immutable bundle; any edit retires the preview, and a failed write
retains the draft and exact retry identity. Binary files and archive import are
not offered. The file tools can only return these reviewed text bytes, under the
canonical turn snapshot and current host authorization.
Setup selections survive tab hiding and refresh; late hidden loads cannot update
another target. See the October 19 parity learning implementation record.

Research also retains optional one-to-three query and one-to-five public-source
URL drafts. Validation describes those actual values before preparing the unsent
task; unavailable native search requests explicit URLs rather than invented
citations. This UI does not configure or activate a search service.

**Review closed-record cleanup** previews the exact removable owner-wide host
metadata and supports export before confirmation. It removes deleted memories,
safely closed proposals and obsolete unarchived captures, preserving active
memories, latest/archive evidence, pending reviews and approved skills whose
application is unconfirmed. Existing project/skill files are outside this action.
Cleanup increments the host creation generation. The client freezes that
generation into each create request and its pending retry; retired requests fail
explicitly rather than reappearing. Dismissing a retired pending marker requires
confirmation and preserves its form. No automatic receipt pruning occurs.

Focused model/selection/server tests and actual themed browser regressions pass
on the inputs recorded in the parity learning and research records. They cover target/offline retention,
exact retry/generation identity, explicit owner review, capacity recovery, stale
skill reads, evidence and compact layout. Fixture evidence is separate from
paired-host/provider or installed-device acceptance. The Research tab now composes
the dedicated negotiated research runner, independently selected eligible model
and an existing registered Parallel search service. Its older unsent agent task
remains under Prepare in chat; browsing configures no provider or service.

## Teach this Bot (Stage 8 slice 1)

`teach/` is the Owner's "describe a task or paste my steps" card at the top of the Learning tab. It
stages one request into the unsent composer through the same `addContext` port research uses and
never sends, records, proposes or approves. Credential-shaped text is refused before staging. The
Bot saves the teaching as a capture whose query starts with `Owner teaching: ` and proposes at most
three items; the host applies the analyst's guards to marked captures and proposals
(`server/.../bots/knowledge/learning-guards.ts`). Only the Owner approves. See
`docs/implementation/stage8-teach-20261122.md`.

## Tab presentation (2026-11-25)

Research, Memories and Learning keep their three tabs and behavior. All new text lives in the
`botsKnowledge` i18n namespace (`i18n/resources/bots-knowledge.ts`, every locale, read through
`strings.ts`); `i18n/bots-knowledge-resources.test.ts` pins key, placeholder and locale parity.

- **Learning** opens with a status card (`learning-status.ts` decides, `learning-status-card.tsx`
  renders): loading, unavailable (with code), Learning off, Not enrolled, Enrolled, or "unavailable on
  this computer" when the host could not read conversation state
  (`BOT_KNOWLEDGE_ENROLLMENT_UNAVAILABLE`; update or reconnect the host). Enrollment is fixed when a
  conversation first binds, so a conversation that is off or not enrolled can never enroll later; the
  card then offers **Start a new learning conversation** through the optional
  `startLearningConversation(target, dot)` port. Root closes the panel and shows the Bot's empty start
  composer, which inherits the Bot's own policy; it sends nothing and changes no enrollment or policy.
  It answers `policy-off` when the Bot's learning permission is off.
  Pending proposals list first under "Waiting for your review" with one emphasized **Approve** and a
  **Reject**, each naming the proposal; the line above says what approving does. History follows.
- **Memories** shows a visible Memory is off / on card (`memory-notices.tsx`); **Turn on memory** goes
  through the existing capability confirmation. The form is explicit Add / Edit (revision shown) /
  Remove; each memory shows its scope. A lost revision race shows what changed, the saved version, and
  keeps the form text: **Keep my text** rebases the form on the latest revision, **Save mine as a new
  memory** gives it a new id. Nothing is saved until the person presses the button. Search appears once
  the list exceeds five.
- **Research** starts with a "Start a research task" entry, then "Saved research": each record is a
  scannable row (query, outcome badge, source count, date) that expands to the brief and sources,
  labelled agent-reported reference data. Export and archive behave as before.
- Read failures render a plain state (`knowledge-state`: denied, unavailable, failed, or stale when older
  records are still shown) with the code and next step; first loads show "Loading records…".
- Action buttons use the default control size (44px where controls are touch-sized); nothing is
  hover-only, state is always text beside any colour, and drafts survive tab switches.

## Suggestions are saved in chat

The Memories and Skills pages only show, search and delete what is saved. A Bot suggests a
memory or a skill in its own chat, and the person saves it there (see `../suggestions/`). The
page keeps a small Pending list so a suggestion with no chat card to show it is never stranded:
Open in chat, or Dismiss.

- Memories: saved memories, always searchable, with where each came from in plain words
  ("Added by you" or "Suggested by {{Bot}}"), pin and archive, and the existing revision-checked
  Remove. There is no add or edit form here.
- Skills: the skills saved on the Bot's computer and project, from the existing skill catalog
  (`agent.skills.catalog.list`), with search and the existing removal (revision checked, with the
  same conflict and Amble-managed paths as Settings > AI agents > Skills).
- Kept as they were: Research, learning access and enrollment, the learning model and schedule,
  and closed-record cleanup. The server actions and routes are unchanged, so an older app and a
  newer host keep working together.

Design source (no code copied): the way
[NousResearch/hermes-agent](https://github.com/NousResearch/hermes-agent) (MIT) lets an agent
suggest durable memories and skills from its own work and keeps memory and skills apart. Amble
differs on purpose: nothing is saved until the person taps Save, and there is no auto-save
switch.
