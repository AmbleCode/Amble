# Bot skill curator

Owner-only deterministic skill upkeep for Bots (ADR-0319). Off by default (`daemon.botCurator`).

- `policy.ts` is pure: a skill is **stale** after 14 unchanged days and eligible for **archive
  review** after 30. Only active, agent-created, unpinned skills that no enabled schedule uses and
  that have no pending curator proposal are considered.
- The host adapter lists project-scoped installed skills from the reviewed skill authoring owner
  (`features/agent-learning/skill-authoring`) and treats a skill as agent-created when its approved `create`
  proposal has an agent origin (`agent`, `learn`, `refine`, `curator`).
- "Age" is the last approved change, or a last-use observation when one exists. No Bots use store
  is wired yet, so the UI says "days unchanged", not "unused".
- "Scheduled" means an enabled schedule's prompt references `/skill-name`. A failed schedule read
  fails closed and the skill is skipped.
- `run` submits `archive` proposals with origin `curator` and the reserved host principal
  `curator`. It never calls the catalog writer, never deletes, and never touches pinned, scheduled,
  owner-created or imported skills. The owner decides each proposal; approval keeps the prior
  content for restore.
- `request_restore` submits a new `create` proposal from an archived proposal's prior content.

Pins live with the setting and survive turning the curator off.
