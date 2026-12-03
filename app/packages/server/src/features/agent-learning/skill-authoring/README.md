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
- `song-knowledge-host` `skills.save`: digest-bound owner approval of Song learning proposals.
- The skills installation controller for Amble-managed copies.
- **Not gateable here:** a provider's own file tools can write into `.agents/skills` in a project it can
  already edit. That is covered by the provider's permission mode, and by the trust gate, which keeps
  such files from loading through Amble until the owner trusts the folder and the scan passes.
  Providers that load `.claude/skills` natively bypass the Amble loading path.
