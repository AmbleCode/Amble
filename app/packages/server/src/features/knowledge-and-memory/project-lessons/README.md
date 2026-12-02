# Reviewed project lessons

`index.ts` exports proposal/review lifecycle and provenance contracts. These are
current host project IDs, never a Git remote as an authorization identity.
`propose` accepts one to eight explicitly selected eligible evidence references;
it never enumerates transcripts. The source owner rechecks eligibility, revisions
and current grants before proposal/review/recall and outgoing data.

Accepted text is saved through injected **existing Memory** read/save operations.
The sidecar stores proposals, exact reviewed decision references, conflicts and
supersession/withdrawal history, not another Memory/recall store. Exact-title
matches suggest an existing decision; conflicting content requires explicit
acknowledgement. Owner review is required; an agent cannot approve itself.
Withdrawal and supersession disable the normal Memory decision's recall as well
as lesson recall, preserving history. Changes to Memory or source evidence make
recall unavailable. Recall returns ordinary unsent context, never instructions
or a grant; existing request and source owners must revalidate at dispatch.

The Memory adapter must preserve strict v1 brief format, existing origins,
contribution blocks, memory Off, actual gateway revisions and explicit project
authorization. `saveDecision` is idempotent by its deterministic ID: if the
sidecar CAS fails after a reviewed decision save, retry links that exact decision;
it must never duplicate or silently overwrite another decision. A partial save
does not make a proposal reviewed. Metadata persistence uses revision CAS too.

Retention map: selected message/check evidence → canonical conversation/review;
accepted guidance → Memory; proposal/history → this feature; editable UI and
explicit recall → app project-lessons public entry under existing Memory.
Portable exports carry selected `ProjectLesson` records plus their exact Memory
decision refs. Import must propose through Memory review and rebind destination
project/source authority, preserving origin and withdrawal; never auto-accept.

`executeMemoryChange` extends this same serialized proposal owner with host-only
agent add/substring-patch/removal proposals. Legacy `execute` and its owner-selected
evidence restrictions are unchanged. `memoryProposals` is an optional sidecar
field sharing the project persistence revision; user scope uses a separate
owner-keyed proposal sidecar through injected private storage.

The immutable digest binds scope, original agent, source evidence, consent,
Memory/entry revisions, resolved change and advisory admission findings. Only an
owner can decide that digest. Patch requires exactly one occurrence across all
entries, including overlapping occurrences. Limits return consolidation guidance.
The existing Memory apply owner must atomically check scope, consent, evidence and
snapshot/entry revisions and durably dedupe by proposal ID. Never replay an
uncertain save. See [agent-memory](../agent-memory/README.md) for pending host
bindings. No wire schema or current daemon enablement changes.
