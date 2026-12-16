import type { PluginServerContext } from "@getpaseo/plugin/server";
import { replyFrom } from "./server/reply";
import { createStore } from "./server/store";
import { ledgerRead } from "./shared/ledger";

export default function contribute(server: PluginServerContext) {
  const directory = server.host?.dataDirectory;
  if (!directory) throw new Error("Reply Costs needs a newer Amble on this computer.");
  const store = createStore(directory);
  const watching = new Map<string, () => unknown>();
  const titles = new Map<string, string | null>();
  const forget = (agentId: string) => {
    watching.get(agentId)?.();
    watching.delete(agentId);
    titles.delete(agentId);
  };

  server.handle(ledgerRead, ({ since }) => store.summary(since));
  const removers = [
    server.addHook("agent.turn.before", async ({ agent }, { paseo }) => {
      titles.set(agent.id, agent.title);
      if (watching.has(agent.id)) return;
      const release = paseo.agents.ref(agent.id).timeline.subscribe(({ event }) => {
        if (event.type === "error") return forget(agent.id);
        if (event.type !== "turn_completed") return;
        const reply = replyFrom(
          event,
          { id: agent.id, title: titles.get(agent.id) ?? null, provider: agent.provider },
          new Date().toISOString(),
        );
        if (!reply) return;
        void store.append(reply).catch((error: unknown) => {
          console.error("reply-costs: could not save a reply", error);
        });
      });
      watching.set(agent.id, release);
    }),
    server.addHook("agent.close.after", async ({ agent }) => forget(agent.id)),
    server.addHook("agent.archive.after", async ({ agent }) => forget(agent.id)),
  ];
  return () => {
    for (const remove of removers) remove();
    for (const agentId of watching.keys()) forget(agentId);
  };
}
