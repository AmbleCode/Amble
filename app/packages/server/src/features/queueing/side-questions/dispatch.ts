import { parseManagedGoalCommand } from "../../agent-session/agent-goals/index.js";
import { BusyBehaviorSchema } from "./preferences.js";
import { parseSideQuestion } from "./commands.js";
import { isSuggestedRepliesRequest } from "../suggested-replies/index.js";
import { parseDraftGuessesRequest } from "../draft-guesses/index.js";
import { isPromptSuggestionsRequest } from "../prompt-suggestions/index.js";
import type {
  AgentMessageReceipt,
  DispatchedAgentMessageReceipt,
  QueuedAgentMessageReceipt,
} from "../../../server/agent/agent-messages/delivery.js";
import { promptSourceAgentId } from "../../agent-session/agent-mode-guard/index.js";

import type {
  SendPromptToAgentParams,
  PromptDispatchDisposition,
} from "../../../server/agent/agent-prompt.js";

export interface AssistDispatchResult {
  disposition: PromptDispatchDisposition;
  answer?: string;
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
    /** Saves the message in the recipient's queue, which survives a host restart. */
    queue(assertAuthority: () => Promise<void>): Promise<AgentMessageReceipt>;
  },
): Promise<
  | {
      handled: true;
      result:
        | AssistDispatchResult
        | { disposition: "queued"; receipt: QueuedAgentMessageReceipt }
        | { disposition: "dispatched"; receipt: DispatchedAgentMessageReceipt };
    }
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
    const receipt = await ports.queue(assertAuthority);
    void receipt.dispatched.catch((error) =>
      params.logger.error({ err: error, agentId: params.agentId }, "Queued prompt failed"),
    );
    return {
      handled: true,
      result:
        receipt.status === "queued"
          ? { disposition: "queued", receipt }
          : { disposition: "dispatched", receipt },
    };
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
