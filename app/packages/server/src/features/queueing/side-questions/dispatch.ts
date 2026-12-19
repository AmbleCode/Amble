import { parseManagedGoalCommand } from "../../agent-session/agent-goals/index.js";
import { BusyBehaviorSchema } from "./preferences.js";
import { parseSideQuestion } from "./commands.js";
import { isSuggestedRepliesRequest } from "../suggested-replies/index.js";
import { parseDraftGuessesRequest } from "../draft-guesses/index.js";
import { isPromptSuggestionsRequest } from "../prompt-suggestions/index.js";
import {
  prepareAgentMessage,
  type AgentPromptSource,
} from "../../../server/agent/agent-messages/index.js";
import { promptSourceAgentId } from "../../agent-session/agent-mode-guard/index.js";

import type {
  SendPromptToAgentParams,
  StartAgentRunOptions,
  PromptDispatchDisposition,
} from "../../../server/agent/agent-prompt.js";
import type { AgentPromptInput } from "../../../server/agent/agent-sdk-types.js";

export interface AssistDispatchResult {
  disposition: PromptDispatchDisposition;
  answer?: string;
  queued?: boolean;
  assertOutputCurrent?: () => void;
  /** Resolves when the dispatched turn starts or fails; absent for side-question answers. */
  started?: Promise<void>;
}
export function shouldDispatchAgentAssist(params: SendPromptToAgentParams): boolean {
  if (
    typeof params.prompt === "string" &&
    /^\s*\/(?:btw|busy|guess-draft)(?:\s|$)/u.test(params.prompt)
  )
    return true;
  if (isSuggestedRepliesRequest(params.prompt)) return true;
  if (isPromptSuggestionsRequest(params.prompt)) return true;
  const run = params.runOptions;
  return Boolean(
    params.agentManager.agentAssists?.hasBusyPreferences &&
    !params.activeTurnBehavior &&
    !run?.goalHandoffStart &&
    !run?.goalHandoffSummary &&
    !run?.goalHandoffSource &&
    !run?.isRestartRecovery &&
    params.source?.kind !== "agent-notification",
  );
}

export async function dispatchAgentAssist(
  params: SendPromptToAgentParams,
  ports: {
    resolveSource(): Promise<AgentPromptSource | undefined>;
    start(prompt: AgentPromptInput, options: StartAgentRunOptions): Promise<unknown>;
  },
): Promise<
  | { handled: true; result: AssistDispatchResult }
  | { handled: false; activeTurnBehavior: "steer" | "interrupt" | undefined }
> {
  const assertAuthority = async () => {
    params.runOptions?.assertCanRun?.();
    await params.runOptions?.assertAdmissionCurrent?.();
    const sourceAgentId = promptSourceAgentId(params.source);
    if (sourceAgentId)
      await params.agentManager.authorizeAgentMessage?.(sourceAgentId, params.agentId);
    params.runOptions?.assertCanRun?.();
  };
  // Read-only questions and preference commands do not load/unarchive the target,
  // change its mode, prepare canonical messages or touch its active turn.
  if (isSuggestedRepliesRequest(params.prompt)) {
    await assertAuthority();
    const result = await params.agentManager.agentAssists.suggestReplies(
      params.agentId,
      params.runOptions,
      promptSourceAgentId(params.source),
      params.signal,
    );
    params.onDispatch?.("out_of_band");
    return {
      handled: true,
      result: {
        disposition: "out_of_band",
        answer: result.answer,
        assertOutputCurrent: result.assertCurrent,
      },
    };
  }
  if (isPromptSuggestionsRequest(params.prompt)) {
    await assertAuthority();
    const result = await params.agentManager.agentAssists.suggestPrompt(
      params.agentId,
      params.runOptions,
      promptSourceAgentId(params.source),
      params.signal,
    );
    params.onDispatch?.("out_of_band");
    return {
      handled: true,
      result: {
        disposition: "out_of_band",
        answer: result.answer,
        assertOutputCurrent: result.assertCurrent,
      },
    };
  }
  const draft = parseDraftGuessesRequest(params.prompt);
  if (draft !== undefined) {
    await assertAuthority();
    const result = await params.agentManager.agentAssists.guessDraft(
      params.agentId,
      draft,
      params.runOptions,
      promptSourceAgentId(params.source),
      params.signal,
    );
    params.onDispatch?.("out_of_band");
    return {
      handled: true,
      result: {
        disposition: "out_of_band",
        answer: result.answer,
        assertOutputCurrent: result.assertCurrent,
      },
    };
  }
  const question = parseSideQuestion(params.prompt);
  if (question !== undefined) {
    await assertAuthority();
    const result = await params.agentManager.agentAssists.ask(
      params.agentId,
      question,
      params.runOptions,
      promptSourceAgentId(params.source),
      params.signal,
    );
    params.onDispatch?.("out_of_band");
    return {
      handled: true,
      result: {
        disposition: "out_of_band",
        answer: result.answer,
        assertOutputCurrent: result.assertCurrent,
      },
    };
  }
  const preference = await dispatchBusyPreference(params, assertAuthority);
  if (preference) return { handled: true, result: preference };
  let activeTurnBehavior: "steer" | "queue" | "interrupt" | undefined = params.activeTurnBehavior;
  if (
    !activeTurnBehavior &&
    shouldDispatchAgentAssist(params) &&
    !parseManagedGoalCommand(params.prompt) &&
    !(typeof params.prompt === "string" && params.prompt.trimStart().startsWith("/"))
  ) {
    await assertAuthority();
    activeTurnBehavior = await params.agentManager.agentAssists?.busyDefault(
      promptSourceAgentId(params.source),
      params.runOptions,
    );
  }
  if (activeTurnBehavior === "queue" && params.agentManager.hasInFlightRun(params.agentId)) {
    if (params.sessionMode)
      throw new Error(
        "BUSY_BEHAVIOR_QUEUE_MODE_UNAVAILABLE: Choose an explicit send behavior to change the agent mode.",
      );
    await assertAuthority();
    const queue = params.agentManager.enqueueSystemNotification(params.agentId, async () => {
      await assertAuthority();
      const agent = params.agentManager.getAgent(params.agentId);
      if (!agent || agent.lifecycle === "closed" || ("archivedAt" in agent && agent.archivedAt))
        return "discarded";
      if (params.agentManager.hasInFlightRun(params.agentId) || agent.pendingPermissions.size)
        return "deferred";
      // The ordinary send owner rechecks permissions on actual dispatch. A queue
      // never grants authority or replaces an intervening active turn.
      const source = await ports.resolveSource();
      const delivery = prepareAgentMessage(params.prompt, source, params.messageId);
      await assertAuthority();
      await ports.start(delivery.prompt, {
        replaceRunning: false,
        onDispatch: params.onDispatch,
        runOptions: {
          ...params.runOptions,
          ...(params.taskMode ? { taskMode: params.taskMode } : {}),
          ...(delivery.messageId ? { clientMessageId: delivery.messageId } : {}),
          goalUserRequest:
            params.runOptions?.goalUserRequest ??
            (!params.source && !params.runOptions?.isRestartRecovery),
          assertAdmissionCurrent: assertAuthority,
        },
      });
      return "delivered";
    });
    void queue.catch((error) =>
      params.logger.error({ err: error, agentId: params.agentId }, "Queued prompt failed"),
    );
    params.onDispatch?.("out_of_band");
    return { handled: true, result: { disposition: "out_of_band", queued: true } };
  }
  return {
    handled: false,
    activeTurnBehavior: activeTurnBehavior === "queue" ? undefined : activeTurnBehavior,
  };
}

async function dispatchBusyPreference(
  params: SendPromptToAgentParams,
  assertAuthority: () => Promise<void>,
): Promise<AssistDispatchResult | undefined> {
  const busy =
    typeof params.prompt === "string" ? /^\s*\/busy(?:\s+([\s\S]*))?$/u.exec(params.prompt) : null;
  if (busy) {
    await assertAuthority();
    const requested = (busy[1] ?? "").trim();
    if (!requested) {
      const saved = await params.agentManager.agentAssists.busyDefault(
        promptSourceAgentId(params.source),
        params.runOptions,
      );
      return {
        disposition: "out_of_band",
        answer: `Busy-agent default: ${saved ?? "current surface default"}.`,
      };
    }
    const parsed = BusyBehaviorSchema.safeParse(requested);
    if (requested !== "default" && !parsed.success) throw new Error("BUSY_BEHAVIOR_INVALID");
    const behavior = parsed.success ? parsed.data : undefined;
    await params.agentManager.agentAssists.setBusy(
      params.agentId,
      behavior,
      params.runOptions,
      promptSourceAgentId(params.source),
    );
    params.onDispatch?.("out_of_band");
    return {
      disposition: "out_of_band",
      answer: behavior ? `Busy-agent default: ${behavior}.` : "Busy-agent default restored.",
    };
  }
  return undefined;
}
