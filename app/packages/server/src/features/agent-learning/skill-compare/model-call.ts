import type { ProviderSnapshotManager } from "../../../server/agent/provider-snapshot-manager.js";
import type { DaemonConfigStore } from "../../../server/daemon-config-store.js";
import {
  completeSourceInference,
  createConfiguredSourceWorker,
  SourceInferenceError,
} from "../../models/remote-models/index.js";

export interface ChatModel {
  provider: string;
  model: string;
}

export interface ToollessReply {
  text: string;
  inputTokens?: number;
  outputTokens?: number;
}

/** One model reply with no tools: it can only produce text, never act. */
export type ToollessCall = (input: {
  model: ChatModel;
  system: string;
  user: string;
  timeoutMs: number;
}) => Promise<ToollessReply>;

export class ToollessModelError extends Error {
  constructor(readonly reason: "model" | "failed") {
    super(`TOOLLESS_MODEL_${reason.toUpperCase()}`);
    this.name = "ToollessModelError";
  }
}

/** The host's existing no-tool inference path, the one connector event conditions use. */
export function createToollessCall(ports: {
  providers: ProviderSnapshotManager;
  store: DaemonConfigStore;
  assertNewWork(): void;
}): ToollessCall {
  return async ({ model, system, user, timeoutMs }) => {
    let usage: { inputTokens?: number; outputTokens?: number } = {};
    try {
      const result = await completeSourceInference(
        {
          ...model,
          signal: AbortSignal.timeout(timeoutMs),
          input: {
            tools: [],
            messages: [
              { role: "system", content: system },
              { role: "user", content: user },
            ],
          },
        },
        {
          ...createConfiguredSourceWorker({
            providers: ports.providers,
            store: ports.store,
            owner: () => true,
            assertAuthorized: ports.assertNewWork,
          }),
          reportUsage: (reported) => {
            usage = reported;
          },
        },
      );
      if (result.toolCalls?.length || !result.text) throw new ToollessModelError("failed");
      return { text: result.text, ...usage };
    } catch (error) {
      if (error instanceof ToollessModelError) throw error;
      // "Denied at configuration" is a provider with no proven tool-free mode.
      throw new ToollessModelError(
        error instanceof SourceInferenceError && error.code === "SOURCE_DENIED"
          ? "model"
          : "failed",
      );
    }
  };
}
