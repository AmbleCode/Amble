// The only place the suggestion model meets the wire: the knowledge store's requests and the skill
// authoring proposals' owner operations. Edit and skill-authoring suggestions need a host that
// advertises `botSuggestions` (COMPAT(botSuggestions)); an older host keeps Save and Dismiss for
// the knowledge store and leaves skill-authoring review in Settings.
import type { BotLearningProposal } from "@getpaseo/protocol/bot-knowledge";
import { getHostRuntimeStore, isHostRuntimeConnected } from "@/runtime/host-runtime";
import { requestBotsKnowledge } from "../host-capabilities";
import type { AuthoringReview, AuthoringSuggestionRow, SuggestionsPorts } from "./model";

export function supportsBotSuggestions(serverId: string): boolean {
  const runtime = getHostRuntimeStore();
  const client = runtime.getClient(serverId);
  return (
    !!client &&
    isHostRuntimeConnected(runtime.getSnapshot(serverId)) &&
    client.getLastServerInfoMessage()?.features?.botSuggestions === true
  );
}

export function createSuggestionsPorts(serverId: string, agentId: string): SuggestionsPorts {
  const owner = () => {
    const client = getHostRuntimeStore().getClient(serverId);
    if (!client) throw new Error("SKILL_PROPOSALS_OFFLINE");
    return client;
  };
  return {
    knowledge: (request) => requestBotsKnowledge(serverId, request),
    get suggestionsSupported() {
      return supportsBotSuggestions(serverId);
    },
    async reviseKnowledge(proposal: BotLearningProposal, edit) {
      const result = await requestBotsKnowledge(serverId, {
        action: "revise_proposal",
        agentId,
        proposalId: proposal.id,
        expectedDigest: proposal.digest,
        title: edit.title,
        content: edit.content,
      });
      if (result.type !== "proposal") throw new Error("BOT_KNOWLEDGE_DENIED");
      return result.proposal;
    },
    authoring: {
      async list(): Promise<AuthoringSuggestionRow[]> {
        const result = await owner().skillProposals({
          action: "list_suggestions",
          agentId,
          status: "pending",
        });
        return result.action === "suggestions" ? result.proposals : [];
      },
      async review(proposalId): Promise<AuthoringReview> {
        const result = await owner().skillProposals({ action: "review", proposalId });
        if (result.action !== "review") throw new Error("SKILL_PROPOSALS_UNAVAILABLE");
        return { ...result.review };
      },
      async approve(input) {
        await owner().skillProposals({ action: "approve", ...input });
      },
      async reject(proposalId) {
        await owner().skillProposals({ action: "reject", proposalId });
      },
      async revise(input) {
        const result = await owner().skillProposals({ action: "revise", ...input });
        if (result.action !== "revised") throw new Error("SKILL_PROPOSALS_UNAVAILABLE");
        return { digest: result.digest };
      },
    },
  };
}
