import type { useHostRuntimeClient } from "@/runtime/host-runtime";
import type { ChannelBotChoice } from "./setup-model";

type BotChoiceClient = Pick<
  NonNullable<ReturnType<typeof useHostRuntimeClient>>,
  "songPages" | "fetchAgent"
>;

const MAX_CHOICES = 50;

/** This computer's Bot conversations (ADR-0350), by title; archived ones are left out. */
export async function loadChannelBotChoices(client: BotChoiceClient): Promise<ChannelBotChoice[]> {
  const result = await client.songPages({ action: "list_bindings" });
  if (result.type !== "bindings") return [];
  const choices: ChannelBotChoice[] = [];
  for (const binding of result.bindings.slice(0, MAX_CHOICES)) {
    const fetched = await client.fetchAgent(binding.agentId).catch(() => null);
    if (!fetched || fetched.agent.archivedAt) continue;
    choices.push({
      agentId: binding.agentId,
      dotId: binding.dotId,
      name: fetched.agent.title?.trim() || "Untitled Bot conversation",
    });
  }
  return choices.sort((a, b) => a.name.localeCompare(b.name));
}
