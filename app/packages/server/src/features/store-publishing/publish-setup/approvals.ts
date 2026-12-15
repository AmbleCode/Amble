import { randomUUID } from "node:crypto";
import type {
  AgentPermissionRequest,
  AgentPermissionResponse,
  AgentProvider,
} from "@getpaseo/protocol/agent-types";
import { unifiedDiff } from "../../cloud/cloud-review/diff.js";
import { PublishSetupError } from "./contracts.js";
import type { PlannedFile } from "./changes.js";

export const PUBLISH_SETUP_METADATA_KEY = "amblePublishSetup";
export const PUBLISH_SETUP_APPROVAL_TTL_MS = 5 * 60_000;

/** The slice of AgentManager the card needs: the same host prompt stream as site sign-in. */
export interface PublishSetupPromptPort {
  getAgent(agentId: string): { provider: AgentProvider } | null;
  publishSitePrompt(agentId: string, request: AgentPermissionRequest): Promise<void>;
  resolveSitePrompt(
    agentId: string,
    requestId: string,
    resolution: AgentPermissionResponse,
  ): Promise<void>;
}

/** Facts the answering session decides about itself; never client-supplied claims. */
export interface PublishSetupResponder {
  /** A person pressed the card in an Amble app. Agent and relayed answers never set it. */
  person?: boolean;
  /** That client holds Publish authority for this project right now. */
  mayPublish?(projectId: string, cwd: string): Promise<boolean>;
}

interface Pending {
  agentId: string;
  projectId: string;
  cwd: string;
  settle(approved: boolean): void;
}

export interface PublishSetupApprovals {
  /** Shows the exact change and waits. Resolves true only for an authorized person's approval. */
  ask(input: {
    agentId: string;
    projectId: string;
    cwd: string;
    plan: PlannedFile;
    reason?: string;
    signal?: AbortSignal;
  }): Promise<boolean>;
  /** Null when the request is not one of these cards. */
  respond(
    agentId: string,
    requestId: string,
    response: AgentPermissionResponse,
    responder: PublishSetupResponder,
  ): Promise<AgentPermissionResponse | null>;
}

const REFUSED: AgentPermissionResponse = {
  behavior: "deny",
  message: "Only a person with Publish access to this project can approve this.",
};

export function createPublishSetupApprovals(
  prompts: PublishSetupPromptPort,
  ttlMs = PUBLISH_SETUP_APPROVAL_TTL_MS,
): PublishSetupApprovals {
  const pending = new Map<string, Pending>();
  // Ids stay recognized after settling so a late answer never reaches the provider.
  const issued = new Map<string, string>();

  return {
    async ask({ agentId, projectId, cwd, plan, reason, signal }) {
      const agent = prompts.getAgent(agentId);
      if (!agent) throw new PublishSetupError("PUBLISH_SETUP_UNAVAILABLE");
      if ([...pending.values()].some((entry) => entry.agentId === agentId))
        throw new PublishSetupError("PUBLISH_SETUP_BUSY");
      const requestId = `publish-setup-${randomUUID()}`;
      issued.set(requestId, agentId);
      if (issued.size > 256) issued.delete(issued.keys().next().value!);

      let timer: ReturnType<typeof setTimeout> | undefined;
      let abort: (() => void) | undefined;
      const answered = new Promise<boolean>((settle) => {
        pending.set(requestId, { agentId, projectId, cwd, settle });
        timer = setTimeout(() => settle(false), ttlMs);
        timer.unref?.();
        abort = () => settle(false);
        signal?.addEventListener("abort", abort, { once: true });
      });
      let approved = false;
      try {
        await prompts.publishSitePrompt(agentId, {
          id: requestId,
          provider: agent.provider,
          name: "publish_setup_change",
          kind: "other",
          title: `${plan.before === null ? "Create" : "Change"} ${plan.path}?`,
          description: `${reason ? `${reason}\n\n` : ""}Only this file changes. Nothing is built, uploaded or released.`,
          detail: {
            type: "edit",
            filePath: plan.path,
            unifiedDiff: unifiedDiff(plan.path, plan.before, plan.after),
          },
          metadata: { [PUBLISH_SETUP_METADATA_KEY]: { path: plan.path } },
          actions: [
            { id: "apply", label: "Make this change", behavior: "allow", variant: "primary" },
            { id: "deny", label: "Don't change", behavior: "deny", variant: "secondary" },
          ],
        });
        approved = !signal?.aborted && (await answered);
        return approved;
      } finally {
        clearTimeout(timer);
        if (abort) signal?.removeEventListener("abort", abort);
        pending.delete(requestId);
        await prompts
          .resolveSitePrompt(
            agentId,
            requestId,
            approved
              ? { behavior: "allow", selectedActionId: "apply" }
              : { behavior: "deny", selectedActionId: "deny" },
          )
          .catch(() => undefined);
      }
    },

    async respond(agentId, requestId, response, responder) {
      if (issued.get(requestId) !== agentId) return null;
      const entry = pending.get(requestId);
      if (!entry) return REFUSED;
      // Anyone may decline: declining writes nothing.
      if (response.behavior === "deny") {
        entry.settle(false);
        return { behavior: "deny", selectedActionId: "deny" };
      }
      if (
        response.selectedActionId !== "apply" ||
        responder.person !== true ||
        !(await responder.mayPublish?.(entry.projectId, entry.cwd))
      )
        return REFUSED;
      entry.settle(true);
      return { behavior: "allow", selectedActionId: "apply" };
    },
  };
}
