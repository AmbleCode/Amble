import {
  BOT_CURATOR_ARCHIVE_DAYS,
  BOT_CURATOR_STALE_DAYS,
  CURATOR_DAY_MS,
  type CuratorClassification,
  type CuratorPolicyInput,
} from "./contracts.js";

/**
 * Deterministic ADR-0319 policy. Only an active, agent-created, unpinned skill that no enabled
 * schedule references is eligible. Stale is informational; archival is offered from 30 unchanged
 * days. Nothing here deletes; the caller submits a reviewed proposal.
 */
export function classifyBotSkills(
  inputs: readonly CuratorPolicyInput[],
  now: number,
): CuratorClassification {
  const candidates: CuratorClassification["candidates"] = [];
  const skipped: CuratorClassification["skipped"] = [];
  for (const input of inputs) {
    const { skill } = input;
    if (skill.origin !== "agent" || skill.status !== "active") {
      skipped.push({ skillName: skill.skillName, reason: "not_agent_created" });
      continue;
    }
    if (input.pinned) {
      skipped.push({ skillName: skill.skillName, reason: "pinned" });
      continue;
    }
    if (input.scheduled) {
      skipped.push({ skillName: skill.skillName, reason: "scheduled" });
      continue;
    }
    if (input.alreadyProposed) {
      skipped.push({ skillName: skill.skillName, reason: "already_proposed" });
      continue;
    }
    const reference = skill.lastUsedAt ?? skill.lastChangedAt ?? skill.createdAt;
    const ageDays = Math.max(0, (now - reference) / CURATOR_DAY_MS);
    if (ageDays < BOT_CURATOR_STALE_DAYS) continue;
    candidates.push({
      skillName: skill.skillName,
      scope: skill.scope,
      projectId: skill.projectId,
      origin: skill.origin,
      pinned: input.pinned,
      scheduled: input.scheduled,
      ageDays,
      state: ageDays >= BOT_CURATOR_ARCHIVE_DAYS ? "archive" : "stale",
    });
  }
  candidates.sort(
    (a, b) =>
      b.ageDays - a.ageDays ||
      a.skillName.localeCompare(b.skillName) ||
      a.projectId.localeCompare(b.projectId),
  );
  return { candidates, skipped };
}
