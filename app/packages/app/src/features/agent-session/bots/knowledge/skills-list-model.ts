import type { AgentSkillCatalogItem } from "@getpaseo/protocol/messages";
import type { BotLearningProposal } from "@getpaseo/protocol/bot-knowledge";

/** Computer-wide skills, plus those of this conversation's project. Only what can be removed or edited. */
export function visibleSkills(
  items: readonly AgentSkillCatalogItem[],
  projectId: string | null | undefined,
  search: string,
): AgentSkillCatalogItem[] {
  const term = search.trim().toLocaleLowerCase();
  return items.filter(
    (item) =>
      (item.removable || item.editable) &&
      (item.scope === "computer" || (!!projectId && item.projectId === projectId)) &&
      (!term ||
        `${item.name} ${item.description} ${item.source}`.toLocaleLowerCase().includes(term)),
  );
}

/** The skill a Bot's approved suggestion was applied to, matched by its saved receipt. */
export function savedFromSuggestion(
  item: AgentSkillCatalogItem,
  proposals: readonly BotLearningProposal[],
): boolean {
  return proposals.some(
    (proposal) =>
      proposal.appliedSkill?.id === item.id &&
      (proposal.appliedSkill.projectId ?? null) === (item.projectId ?? null),
  );
}
