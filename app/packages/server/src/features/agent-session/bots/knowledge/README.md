# Bot knowledge

Public entry: `index.ts`. The host composes one `BotsKnowledgeService` and one
atomic metadata writer. `resolveBinding` reads the current canonical agent's
host-owned Bot page binding; caller-supplied dot IDs never grant access.
Administrative calls require `daemon.manage` through the host adapter. Agent
tools require the current full-owner principal or an explicitly reviewed private
Slack channel target with current exact native launch proof, exact canonical
caller and current Bot binding. The scoped channel authorizer does not promote
its principal to Owner. Developer and App-only grants do not gain these APIs.

The optional host-private `agentCeiling` port freezes channel Dot, exact Spaces
and complete policy. The canonical metadata lane compares it before effects, so
an owner expanding a generic policy while a tool waits cannot widen that channel.
Owner review, learning decisions and publication remain owner-only.

`bind_policy` is an explicit owner operation with revision checks. It controls
only Bot-supplied records/tools/context; provider-native permissions remain with
their existing Amble owners. A page-grant revision change invalidates the agent's
policy until owner reapproval. Policy and canonical identity are checked before
storage and after asynchronous work, including outgoing responses.

Research runs through existing Amble agents and their permitted tools. The service
does not fetch URLs, search, call a model or activate an external service.
`record_bot_research` saves bounded agent-reported query/brief/source/excerpt/
limitation/outcome records. A current-thread latest capture and an explicitly
selected reusable archive are separate. Records are inert reference data.

Manual memories require explicit saves. Edits preserve original provenance and
use revisions; deleted entries become tombstones. Recall rechecks current policy
and enabled state. There is no automatic prompt injection or provider memory.

Enrollment is immutable at the first canonical binding. It is enabled only when
the owner's policy permits learning and the host supplies a new empty canonical
thread stamp (`sequence === 0`). Missing or existing-history stamps refuse
enrollment. Root must bind approved future preferences before the first prompt.
Enabling a preference later never enrolls old history. Each capture freezes its
learning eligibility; later consent cannot make an older capture eligible.

Learning tools propose immutable, digest-bound memories/skills from this exact
conversation's eligible capture IDs. The owner reviews actual evidence and the
complete proposed text. Approving a memory saves once; declining or deleting
cannot cause a retry to recreate it. A skill approval is a candidate, distinct
from applying it. `apply_skill` uses the existing authorized skills catalog,
requires an explicit existing editable target and current revision, and verifies
the actual resulting bytes/revision before saving its receipt. It does not
create new skills, install plugins or promise provider loading. The catalog
owner's platform, managed-file and project authority remain in force.

Limits: 16 MiB metadata, 512 bindings, 256 captures, 64 archived captures,
128 memories and 128 proposals per owner. Explicit `preview_cleanup` followed by
digest/generation-bound `cleanup_closed_records` recovers capacity from deleted
memory metadata, safely closed proposals and obsolete unarchived captures. It
preserves active memories, latest/archive evidence, pending reviews and approved
skills with unconfirmed application. No project or skill file is removed. The
owner may inspect/export the exact preview before confirmation.

Cleanup increments a monotonic creation generation. `record_research`,
`save_memory` and `propose_learning` must carry the current generation; omission
is accepted only in legacy generation zero. Old exact requests return
`BOT_KNOWLEDGE_RETIRED` before they can recreate a deleted record. Tool guidance
requires freezing the generation with requestId, never silently upgrading a
retired retry. The most recent cleanup receipt is retained for exact uncertain
retry; earlier cleanup generations stay retired. All pruning is explicit review,
not a background eviction. Legacy metadata reads as generation zero without an
automatic migration write.

New project skill creation uses the separate existing setup-import owner,
composed by Root over its approved project gateway and reviewed provenance. After
that actual import, `apply_skill` verifies identical approved content in the real
catalog and records its revision without rewriting. This module does not add a
computer-wide create API or claim provider loading.

There is no background collection,
cloud training, automatic distillation schedule or remote learned-skill service.
No credentials are collected. Invalid bytes are preserved, not reset.

Focused service/tool/persistence suites are source-complete but await coordinator
admission and the shared protocol producer. See the dated worker handoff for
exact commands and integration limits.

## Proposal limits and enrollment (2026-11-25)

Every proposer, including a Bot calling `propose_bot_learning` on its own captures, gets the analyst's
dedupe, the 10-unreviewed pending cap and the 3-per-30-minutes run limit. Refusals keep the wire code
`BOT_KNOWLEDGE_LIMIT` for earlier clients and carry `reason` (`pending_cap` or `run_cap`); the tool
result adds `reason` and a plain `message`. A host without `readThreadStamp` refuses a learning-on
`bind_policy` with `BOT_KNOWLEDGE_ENROLLMENT_UNAVAILABLE` instead of silently recording a
never-enrolled binding; the app also reads an old binding with no epoch as "host cannot enroll".

## Editing a pending suggestion (botSuggestions)

`revise_proposal` (owner-only, over the existing `bot.knowledge.request`) lets the Owner edit the title
and text of a still-pending proposal before deciding. It is bound to the digest the Owner was shown,
refuses a proposal that is already decided, keeps the id, origin, captures, kind and `pending`
decision, and recomputes the digest from the new text; limits are 160 characters for the title,
4,000 for a memory and 24,000 for a skill. It saves nothing: a memory or skill still appears only when
the Owner approves the revised digest through `decide_proposal` (and `apply_skill` for a skill). No
agent tool can revise, approve or delete a proposal. Hosts advertise it as
`server_info.features.botSuggestions`; an older host refuses the action and the app falls back to
Save and Dismiss.

If a change that auto-saves a Bot's memory lands (draft PR 237), its Bot memory must route through
this review step instead of writing directly.

Source: the idea of a Bot suggesting a memory or skill from its own work, reviewed in a compact card
with edit before save, follows [NousResearch/hermes-agent](https://github.com/NousResearch/hermes-agent)
(MIT): `tools/memory_tool.py`, `agent/background_review.py`, `tools/skill_manager_tool.py` and
`approval/write_approval.py`. It is a design source only; no Hermes code or prompt text is copied.
Hermes saves by default and offers optional staging; Amble always waits for an explicit Save.
