# Skill authoring

Proposal-only skill changes for agents, with an owner-approved durable queue, a project-skill
trust gate, agentskills.io conformance and slash-command invocation. Skills are written only by
the owner approving a proposal (or by the existing owner-driven catalog/import paths).

| File             | Owns                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| ---------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `service.ts`     | `SkillAuthoringService`: `submitSkillProposal`, `listProposals`, `listSkills`, `getReview` (full diff, digest, staleness), `approve`, `reject`, owner-only `setNudgesEnabled`                                                                                                                                                                                                                                                                                                                                                         |
| `store.ts`       | Serialized, atomically persisted state (proposals, trusted directories, nudge flag)                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| `writer.ts`      | `SkillWriterPort` over the existing catalog (`saveCatalog`/`removeCatalog`, revision-checked) plus exclusive `createSkillFolder`                                                                                                                                                                                                                                                                                                                                                                                                      |
| `trust-gate.ts`  | Per-project, revocable directory trust; `createTrustedSkillView` is the agent-facing loading path                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| `skill-guard.ts` | `createSkillGuardScanner`: static regex scan for prompt injection, exfiltration, hidden Unicode, dangerous shell/network. Reads text only, never runs it                                                                                                                                                                                                                                                                                                                                                                              |
| `composition.ts` | `createSkillAuthoringHost`: the one composition point (store, catalog writer, `createSkillGuardScanner` for proposals, approval and the trust gate). `server/bootstrap.ts` constructs it and gives the service to the owner RPC (`server/session/skill-proposals`, ADR-0198); the proposal tools are registered through `paseo-tools.ts` (`skillAuthoring` option); the learning loop is not wired to it yet. The owner reviews proposals in Settings, AI agents, Skills (`packages/app/src/features/agent-learning/skill-proposals`) |
| `scan.ts`        | Injected `ContentScanner` wrapper; `reviewInstallCandidate` runs in the reviewed setup import (`orchestration-skills/setup-import.ts`); Marketplace installs go through that same reviewed import (the app opens `SetupImportModel`), so they are scanned and need the owner's acknowledgement for a flagged package. There is no other server-side Marketplace or hub install path                                                                                                                                                   |
| `conformance.ts` | agentskills.io SKILL.md validation (also used by `setup-import-validation.ts`)                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| `commands.ts`    | `withSkillCommands`, `expandSkillInvocations` (up to 5 stacked `/skill` per message)                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| `tools.ts`       | `propose_skill_create`, `propose_skill_patch`, `propose_skill_delete`, `list_skill_proposals`                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| `nudges.ts`      | Optional "propose a skill" prompt text, off by default                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |

## Rules

- Agent tools only queue a proposal. There is no approve, reject or write tool. `approve` and `reject`
  need a `SkillOwner` whose `authorize()` passes live, and an owner id equal to the proposing agent id is denied.
- Approval is bound to the digest the owner reviewed, re-runs conformance and the scanner, then
  compare-and-swaps the revision: a changed, vanished or newly-existing skill marks the proposal
  `stale` and writes nothing. `archive` removes only `SKILL.md` and the proposal keeps the prior
  content, so the owner can restore it.
- Unscanned (no scanner, scanner error, malformed report) is never clean: approval and install need
  `acknowledgeScan` / explicit acknowledgement. `block-recommended` is advisory but also needs it.
- Project-local skill folders (`.agents/.claude/.codex/.github/.lyre` `skills`) do not load for
  agents until the owner trusts that folder for that project; trusted content is rescanned on every
  load and unscanned or block-recommended skills do not load.
- Proposals are capped (10 pending per agent, 50 per project), reject credentials, and accept only inert
  text companions under `references/` or `assets/`. Companions are `create` only.

## Other skill write paths (not routed through this queue)

These stay owner-driven and unchanged; none is reachable by an agent tool in this module:

- `OrchestrationSkills.saveCatalog` / `removeCatalog`: owner RPC edits, `daemon.manage`, revision-checked.
- `createSetupImportService`: reviewed owner import (now also checks conformance for new skills).
- `bot-knowledge-host` `skills.save`: digest-bound owner approval of Bot learning proposals.
- The skills installation controller for Amble-managed copies.
- **Not gateable here:** a provider's own file tools can write into `.agents/skills` in a project it can
  already edit. That is covered by the provider's permission mode, and by the trust gate, which keeps
  such files from loading through Amble until the owner trusts the folder and the scan passes.
  Providers that load `.claude/skills` natively bypass the Amble loading path.

## Suggestions in chat (botSuggestions)

Two additive owner operations on `agent.skills.proposals.request`, advertised as
`server_info.features.botSuggestions`:

- `list_suggestions` (optional `agentId`, `projectId`, `status`) answers `{ action: "suggestions" }`.
  Each row is the existing summary plus `proposedBy`, so the app can show a proposal in the chat of
  the Bot that made it. The older `list` response is unchanged and still has no `proposedBy`.
- `revise` (`proposalId`, `expectedDigest`, `content`) lets the Owner edit the proposed SKILL.md of a
  pending `create` or `patch`. It is owner-only (never the proposing agent), pending-only and bound to
  the reviewed digest; it refuses `archive`, a changed base (the proposal goes stale), unchanged
  content, secrets and nonconforming content, re-scans, recomputes the digest and answers
  `{ action: "revised", proposalId, digest, scan }`. It writes nothing to the catalog; `approve` still
  has to bind to the new digest and keeps the conformance, scan acknowledgement and compare-and-swap.
  A patch edited this way becomes a whole-file replacement (the original edit list is dropped).

No agent tool gains approve, revise or delete authority, and no cap or rate limit changes.

Source: the suggest-then-review idea follows [NousResearch/hermes-agent](https://github.com/NousResearch/hermes-agent)
(MIT), `tools/skill_manager_tool.py` and `approval/write_approval.py`. Design source only; no code is
copied. Hermes writes skills by default and offers optional staging; Amble waits for an explicit Save.
