import { z } from "zod";
import { renderPlaybooks, selectPlaybooks } from "@getpaseo/protocol/bot-playbooks";
import type { BotDocument } from "@getpaseo/protocol/bots";
import type { BotExtrasItems } from "./service.js";

const PlaybookSchema = z.object({
  name: z.string().max(80),
  triggers: z.array(z.string().max(80)).max(20),
  steps: z.string().max(8000),
});
const TeamTextSchema = z.string().max(8000);

/**
 * The team instructions and matching playbooks for a run no device started: a schedule or a
 * trigger. They are the Owner's own words as reference and grant nothing. `known` is what the chat
 * was already told, which is not repeated.
 */
export function botRunExtrasContext(input: {
  items: BotExtrasItems;
  document: Pick<BotDocument, "projects">;
  botId: string;
  job: string;
  known: string;
}): string | null {
  const fresh = (text: string) => !input.known.includes(text.trim());
  const teams = input.document.projects
    .filter((project) => project.dotIds.includes(input.botId))
    .flatMap((project) => {
      const saved = TeamTextSchema.safeParse(input.items[`team-text/${project.id}`]);
      const text = saved.success ? saved.data.trim() : "";
      return text && fresh(text)
        ? [`Shared instructions for the ${JSON.stringify(project.name)} team:\n${text}`]
        : [];
    });
  const prefix = `pb/${input.botId}/`;
  const playbooks = Object.entries(input.items)
    .filter(([key]) => key.startsWith(prefix))
    .flatMap(([, value]) => {
      const saved = PlaybookSchema.safeParse(value);
      return saved.success ? [saved.data] : [];
    });
  const matching = selectPlaybooks(input.job, playbooks).filter((playbook) =>
    fresh(playbook.steps),
  );
  const added = [...teams, renderPlaybooks(matching)].filter(Boolean);
  return added.length ? added.join("\n\n") : null;
}
