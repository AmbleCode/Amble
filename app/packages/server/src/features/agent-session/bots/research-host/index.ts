import { createHash } from "node:crypto";
import type { ProviderSnapshotManager } from "../../../../server/agent/provider-snapshot-manager.js";
import type { DaemonConfigStore } from "../../../../server/daemon-config-store.js";
import { callBotsParallelReadTool } from "../../../../integrations/song-mcp/index.js";
import { createConfiguredSourceWorker } from "../../../models/remote-models/index.js";
import type { BotsResearchRunnerPorts } from "../research-runner/index.js";

/** Existing provider/configuration owners supply eligibility and runtime secrets. */
export function createBotsResearchConfiguration(ports: {
  providers: ProviderSnapshotManager;
  store: Pick<DaemonConfigStore, "get">;
}) {
  const identities = new WeakMap<object, number>();
  let next = 0;
  const revision = () => {
    const clients = ports.providers.getAgentManagerProviderState().clients;
    const clientIds = Object.entries(clients).map(([provider, client]) => {
      if (!client) return [provider, null];
      let id = identities.get(client);
      if (!id) {
        id = ++next;
        identities.set(client, id);
      }
      return [provider, id];
    });
    const config = ports.store.get();
    return createHash("sha256")
      .update(JSON.stringify([config.providers, config.mcp?.servers, clientIds]))
      .digest("hex");
  };
  const current = (expected: string) => revision() === expected;
  const searchConfiguration = () => ({
    revision: revision(),
    searchServers: Object.entries(ports.store.get().mcp?.servers ?? {})
      .filter(
        ([, server]) => server.type === "http" && server.url === "https://search.parallel.ai/mcp",
      )
      .map(([name]) => ({ name }))
      .slice(0, 128),
  });
  const configuration: BotsResearchRunnerPorts["configuration"] = async () => {
    const expected = revision();
    const allowed = ports.providers.remoteModelSourceProviders({ owner: true });
    const entries = await ports.providers.listProviders({
      cwd: null,
      providers: allowed,
      wait: true,
    });
    if (!current(expected)) throw new Error("SONG_RESEARCH_CHANGED");
    const models = entries
      .filter((entry) => entry.enabled && entry.status === "ready" && entry.provider.length <= 200)
      .flatMap((entry) =>
        (entry.models ?? [])
          .filter(
            (model) =>
              model.isSelectable !== false && model.id.length > 0 && model.id.length <= 500,
          )
          .map((model) => ({
            provider: entry.provider,
            model: model.id,
            label: `${entry.label || entry.provider} · ${model.label || model.id}`.slice(0, 500),
          })),
      )
      .slice(0, 2000);
    const { searchServers } = searchConfiguration();
    return { revision: expected, models, searchServers };
  };
  const search = (
    server: string,
    expected: string,
  ): ReturnType<BotsResearchRunnerPorts["search"]> => ({
    call: async (tool, args, check, signal, authorize) => {
      const assertCurrent = () => {
        check();
        if (!current(expected)) throw new Error("SONG_RESEARCH_CHANGED");
      };
      assertCurrent();
      const config = ports.store.get().mcp?.servers?.[server];
      if (!config) throw new Error("SONG_RESEARCH_SEARCH_UNAVAILABLE");
      return callBotsParallelReadTool(
        structuredClone(config),
        tool,
        args,
        assertCurrent,
        signal,
        authorize,
      );
    },
  });
  const source: BotsResearchRunnerPorts["source"] = (assertAuthorized) =>
    createConfiguredSourceWorker({
      providers: ports.providers,
      store: ports.store,
      owner: () => true,
      assertAuthorized,
    });
  return { configuration, searchConfiguration, configurationCurrent: current, search, source };
}
