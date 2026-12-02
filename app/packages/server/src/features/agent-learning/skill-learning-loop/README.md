# Skill learning loop

Public entry: `index.ts`. Amble's `/learn` and `/refine [focus]` command facade
delegates distillation to an ordinary canonical agent and submits pending proposals.
Curator and Journey compose the existing owners. This module installs no skills,
approves no proposals, starts no daemon and observes no transcripts automatically.

## Entry points

- `executeLearningCommand(service, access, input)` accepts slash-command text,
  explicit source selection, learner/provider/model/token budget and consent ID.
  `/learn` accepts directory, URL, notes, exact selected conversation messages or
  Git history. `/refine` accepts selected conversation evidence only.
- `SkillLearningLoopService.learn/refine/autoRefine` produce skill and, for refine,
  Memory proposals. Auto review defaults off. Only an owner may change policy;
  policy saves require the current revision. Enabling auto review grants no
  transcript disclosure or model permission.
- `SkillCuratorService.run` handles an admitted canonical schedule invocation.
  `configure` links an existing, enabled, project-bound `skill-curator` schedule
  and an owner-selected minimum inactive window. No cadence is invented.
- `LearningJourneyService.list/inspect/requestRemoval` reads the existing queue,
  skill catalog and Memory owner. List gives learning titles, timestamps, source
  evidence and actual status; inspect returns the selected owner's detail.
  Skill removal submits reversible archival; Memory removal submits an exact-text
  removal proposal. Pinned skills are protected.

## Composition

Inject `LearningLoopPorts` once in host composition. Access identity, current
project grants, request cancellation and actor identity must be host-created.
Each queue callback must be bound to that original access, reauthorize at its
write boundary and preserve its existing deduplication/recovery semantics.
The shared `submitSkillProposal` and `scanContent` shapes match the authoring and
scanner workers. There are no imports from their feature directories.

`createLearningEvidenceReader` composes directory and research owner callbacks,
the existing `agent-engineering-learning` selected-message reader and
`git-history-skills` analysis/current-response methods. It never calls their
import/write paths. The filesystem adapter retains real-path containment and
sensitive-file exclusions. The research adapter retains Web Access, network,
redirect and body-limit checks. An exact finished turn additionally requires the
canonical run owner's completion/message binding check.

`createSongLearnerValidator` composes Song learning's configured independent
canonical learner and current agent/model owner. Refine must validate the owner's
explicitly chosen cheaper provider/model; this module selects no fallback.
`assertDisclosureConsent` resolves current owner consent over exact source
revisions, sanitized-input digest, provider/model and finite token budget.
Conversation input is explicitly marked `transcript`, including `/learn` from
chat. An agent-supplied boolean cannot establish this consent. `delegate` must
use the ordinary agent lifecycle, enforce native provider token limits, prohibit
approval tools and propagate cancellation/cleanup. Tests do not exercise live
inference. `readEffectiveness` adapts actual skill-effectiveness observations;
it must never turn absent/partial usage into a complete inactive window. Token
and cost reporting coverage does not establish skill-use window coverage.

Every source/read-model snapshot supplies an existing-owner `current()` proof.
The service checks grants, source freshness, learner and disclosure consent
before inference and proposal submission. The host must also fence delayed
outgoing responses with its canonical request/session lifetime. No serialized
proof or latest-snapshot fallback is introduced.

## Data and limits

Source text remains untrusted data in a separate delegate input. Conservative
credential redaction and scanner secret spans are applied before disclosure;
scanner recommendations remain advisory and never approve content. Model output
is validated as data; credential-bearing output is rejected before queue writes.
Redaction is a precaution, not a complete secret detector. Host source and
disclosure controls remain required.

Limits: 32 evidence documents, 96,000 input bytes, 1,024–65,536 total token budget
with conservative input-byte admission and provider-owned exact enforcement,
four skill/four Memory proposals, 8,000-byte SKILL.md, eight supporting Markdown
references and a 64,000-byte maximum bundle. Sources over 24,000 bytes require
linked references. Portable reference paths reject traversal, reserved Windows
names, case collisions and file/directory collisions. Curator accepts at most
eight proposals and rechecks the current catalog before submitting each.

Curator considers active, project-scoped agent-created skills only. A complete,
current, explicit no-use observation window meeting the owner-selected duration
is required for archival. Missing, partial, stale, positive or unknown use vetoes
archival. Consolidation is a revision-bound SKILL.md-only patch proposal. Queue
review retains trust, exact patch application and reversible archive ownership.

Failures use internal `SKILL_LEARNING_*` diagnostic codes. Wire registration,
protocol capability advertisement and desktop command/settings surfaces belong
to host integration. No public endpoint, IPC or compatibility contract changes
in this lane. The host must recover actual queue receipts after an uncertain
write; do not replay an entire learning run automatically. A batch can have
earlier pending proposals if a later queue operation fails; nothing is approved.

## Retention map

| Existing capability                   | Learning-loop entry / retained owner                                      | Verification                                |
| ------------------------------------- | ------------------------------------------------------------------------- | ------------------------------------------- |
| Git-derived skill evidence            | `/learn` Git selection → existing analyze + freshness proof               | `sources.test.ts`                           |
| Exact selected-message evidence       | `/learn`, `/refine` → agent-engineering-learning reader                   | `sources.test.ts`                           |
| Song configurable independent learner | injected current learner validation; no model/config duplication          | `service.test.ts`; live composition pending |
| Reviewed skill creation/publication   | pending `submitSkillProposal`; authoring owns approval/trust/install      | `service.test.ts`                           |
| Memory learning/removal               | refine and Journey → pending `submitMemoryProposal`; Memory owner applies | `service.test.ts`, `journey.test.ts`        |
| Canonical schedules                   | opt-in Curator schedule/run validation; scheduler owns execution          | `curator.test.ts`                           |
| Effectiveness observations            | Curator consumes current measured observations; unknown remains unknown   | `curator.test.ts`                           |
| Existing queue/catalog/Memory history | Journey read model; no second durable history                             | `journey.test.ts`                           |

No existing entry point or stored preference is removed. Host wiring, durable
policy adapter, actual canonical learner consent/admission, UI, live-provider
checks and installed-device acceptance remain integration work.

## Validation

See `validation.md` for input-bound attempts. Changed suites and dependent
server type/architecture checks need fresh validation; unrelated recorded passes
remain valid. The coordinator owns reconciliation into the shared release test
ledger and modular-migration record.
