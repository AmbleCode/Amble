import type { PluginServerContext } from "@amble/plugin/server";
import { createWatcher } from "./server/watcher";

export default function contribute(server: PluginServerContext) {
  const watcher = createWatcher((message) => console.warn(`code-safety: ${message}`));
  const removers = [
    server.addHook("agent.turn.before", async ({ agent }, { amble }) => {
      if (agent.background) return;
      watcher.turnStarted(agent.id, () => amble.agents.ref(agent.id));
    }),
    server.addHook("agent.turn.after", async ({ agent, outcome }) => {
      await watcher.turnEnded(agent.id, outcome.kind);
    }),
    server.addHook("agent.close.after", async ({ agent }) => watcher.forget(agent.id)),
    server.addHook("agent.archive.after", async ({ agent }) => watcher.forget(agent.id)),
  ];
  return () => {
    for (const remove of removers) remove();
    watcher.close();
  };
}
