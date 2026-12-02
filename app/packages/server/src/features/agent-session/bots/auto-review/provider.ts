import type { ProviderSnapshotManager } from "../../../../server/agent/provider-snapshot-manager.js";
import type { DaemonConfigStore } from "../../../../server/daemon-config-store.js";
import {
  completeSourceInference,
  createConfiguredSourceWorker,
} from "../../../models/remote-models/index.js";
import type { BotsAutoReviewModel, ReviewModel } from "./contracts.js";

/**
 * The reviewer's provider call. It uses the existing canonical no-tool source owner, the same one
 * used by a research run and a goal judge, with the same provider catalogue the Owner already has.
 * It never constructs a provider, reads a credential itself, or falls back to another model.
 *
 * The model is the Owner's choice; the Bot, a page, a tool or the reviewer's answer never selects
 * one. The call has temperature 0, a small token budget, one answer.
 */
export function createBotsAutoReviewModel(ports: {
  providers: ProviderSnapshotManager;
  store: Pick<DaemonConfigStore, "get">;
}): BotsAutoReviewModel {
  return {
    async complete(input) {
      const source = createConfiguredSourceWorker({
        providers: ports.providers,
        store: ports.store,
        owner: () => true,
        assertAuthorized: () => undefined,
      });
      const result = await completeSourceInference(
        {
          provider: input.provider,
          model: input.model,
          signal: input.signal,
          input: {
            tools: [],
            messages: [
              { role: "system", content: input.system },
              { role: "user", content: input.user },
            ],
          },
        },
        source,
      );
      if (result.toolCalls?.length) throw new Error("BOT_AUTOREVIEW_UNAVAILABLE");
      return result.text;
    },
  };
}

/** The existing provider list, restricted to providers this host can run no-tool inference on. */
export async function listBotsAutoReviewModels(ports: {
  providers: ProviderSnapshotManager;
}): Promise<ReviewModel[]> {
  const allowed = ports.providers.remoteModelSourceProviders({ owner: true });
  const entries = await ports.providers.listProviders({
    cwd: null,
    providers: allowed,
    wait: true,
  });
  return entries
    .filter((entry) => entry.enabled && entry.status === "ready" && entry.provider.length <= 200)
    .flatMap((entry) =>
      (entry.models ?? [])
        .filter(
          (model) => model.isSelectable !== false && model.id.length > 0 && model.id.length <= 500,
        )
        .map((model) => ({
          provider: entry.provider,
          model: model.id,
          label: `${entry.label || entry.provider} · ${model.label || model.id}`.slice(0, 500),
        })),
    )
    .slice(0, 2000);
}
