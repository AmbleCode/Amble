// What a proposed Bot skill is compared with: the skill of the same name the Bot has now, or none.
import type { BotLearningProposal } from "@getpaseo/protocol/bot-knowledge";
import type { SkillCompareSubject } from "@/features/agent-learning/skill-compare";
import type { BotSkillsPorts } from "./bot-skills";
import type { BotsKnowledgeTarget } from "./model";

export async function botProposalSubject(
  ports: BotSkillsPorts,
  target: BotsKnowledgeTarget,
  proposal: Pick<BotLearningProposal, "title" | "content">,
): Promise<SkillCompareSubject> {
  const { serverId, agentId } = target;
  return { agentId, before: await currentText(), after: proposal.content };

  async function currentText(): Promise<string | null> {
    if (ports.learning?.supports(serverId)) {
      const status = await ports.learning.request(serverId, { action: "status", agentId });
      const published =
        status.type === "status"
          ? status.skills.findLast((skill) => !skill.withdrawn && skill.name === proposal.title)
          : undefined;
      if (published) return published.content;
    }
    const listed = await ports.request(serverId, { action: "list_skills", agentId });
    const installed =
      listed.type === "skills"
        ? listed.skills.find((skill) => skill.name === proposal.title)
        : undefined;
    if (!installed) return null;
    const read = await ports.request(serverId, {
      action: "read_skill",
      agentId,
      skillId: installed.id,
      ...(installed.projectId ? { projectId: installed.projectId } : {}),
    });
    return read.type === "skill" ? read.skill.content : null;
  }
}
