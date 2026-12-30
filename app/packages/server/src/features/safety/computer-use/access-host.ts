import type {
  AgentPermissionRequest,
  AgentPermissionResponse,
  AgentProvider,
} from "@getpaseo/protocol/agent-types";
import type { AppAccessEvent, ComputerUseAppAccessRequests } from "./access-requests.js";

/** Marker clients can use to recognize the host's app-access prompt. */
export const APP_ACCESS_METADATA_KEY = "ambleComputerUseAccess";
const APP_ACCESS_ACTION_IDS: ReadonlySet<string> = new Set(["allow", "deny"]);

/** The slice of AgentManager the bridge needs. Same prompt stream as site sign-in. */
export interface AppAccessPromptManager {
  getAgent(agentId: string): { provider: AgentProvider } | null;
  publishSitePrompt(agentId: string, request: AgentPermissionRequest): Promise<void>;
  resolveSitePrompt(
    agentId: string,
    requestId: string,
    resolution: AgentPermissionResponse,
  ): Promise<void>;
}

/** Facts about the session that answered, decided by the session and not the client. */
export interface PromptResponder {
  /** An owner of this computer (local, or an owner-level paired device), never Developer or viewer. */
  owner: boolean;
}

/** What the answering session says about itself, passed on to the other host prompts. */
export interface ForwardedResponder extends PromptResponder {
  person?: boolean;
  mayPublish?(projectId: string, cwd: string): Promise<boolean>;
}

function accessPrompt(
  provider: AgentProvider,
  event: Extract<AppAccessEvent, { type: "requested" }>,
): AgentPermissionRequest {
  return {
    id: event.requestId,
    provider,
    name: "computer_use_app_access",
    kind: "other",
    title: event.once
      ? `Let this agent act in ${event.app} once?`
      : event.resume
        ? `Let this agent control ${event.app} again?`
        : `Let this agent control ${event.app}?`,
    description: event.once
      ? `${event.action ? `Action: ${event.action}\n\n` : ""}This agent wants to act in ${event.app} itself. Allow covers this one action only, and you are asked again for the next. ${event.app} can change its own settings, so only allow what you asked for.`
      : event.resume
        ? `You pressed Stop on this agent or the agent that started it. Allow lets this agent read and operate ${event.app} on this computer again. Other applications ask separately.`
        : (event.reason ??
          `This agent wants to read and operate ${event.app} on this computer. You can remove it later in Settings.`),
    metadata: { [APP_ACCESS_METADATA_KEY]: { app: event.app } },
    actions: [
      {
        id: "allow",
        label: event.once ? "Allow once" : `Allow ${event.app}`,
        behavior: "allow",
        variant: "primary",
      },
      { id: "deny", label: "Not now", behavior: "deny", variant: "secondary" },
    ],
  };
}

function resolutionFor(
  event: Extract<AppAccessEvent, { type: "resolved" }>,
): AgentPermissionResponse {
  switch (event.state) {
    case "allowed":
      return { behavior: "allow", selectedActionId: "allow" };
    case "expired":
      return { behavior: "deny", message: "The request timed out with no answer." };
    default:
      return { behavior: "deny", selectedActionId: "deny" };
  }
}

/** `emit` for the access requests: turns events into prompts on the agent's permission stream. */
export function createAppAccessPromptBridge(manager: AppAccessPromptManager) {
  return (agentId: string, event: AppAccessEvent): void => {
    void (async () => {
      const agent = manager.getAgent(agentId);
      if (!agent) return;
      if (event.type === "requested") {
        await manager.publishSitePrompt(agentId, accessPrompt(agent.provider, event));
        return;
      }
      await manager.resolveSitePrompt(agentId, event.requestId, resolutionFor(event));
    })().catch(() => undefined);
  };
}

/**
 * Handles a client's answer to an app-access prompt. Returns the response that is safe to
 * echo, or null when the request is not an app-access prompt.
 *
 * Only the decision and one of our own action ids are echoed; free text from the client is
 * dropped. A non-owner Allow is refused and leaves the prompt open for the owner.
 */
export async function handleAppAccessPromptResponse(
  deps: { manager: AppAccessPromptManager; requests: ComputerUseAppAccessRequests },
  agentId: string,
  requestId: string,
  response: AgentPermissionResponse,
  responder: PromptResponder,
): Promise<AgentPermissionResponse | null> {
  if (!deps.requests.isAppAccessRequest(agentId, requestId)) return null;
  const allow = response.behavior === "allow" && response.selectedActionId === "allow";
  const handled = deps.requests.respond({
    agentId,
    requestId,
    allow,
    owner: responder.owner,
  });
  if (!handled && allow && !responder.owner) {
    return { behavior: "deny", message: "Only the owner of this computer can allow app control." };
  }
  const actionId =
    response.selectedActionId && APP_ACCESS_ACTION_IDS.has(response.selectedActionId)
      ? { selectedActionId: response.selectedActionId }
      : {};
  return allow ? { behavior: "allow", ...actionId } : { behavior: "deny", ...actionId };
}

/** The agent manager's host prompts: publish, resolve and the one answering seam. */
export interface ComputerUsePromptHost extends AppAccessPromptManager {
  setSitePromptResponder(
    responder: (
      agentId: string,
      requestId: string,
      response: AgentPermissionResponse,
      responder: object,
    ) => Promise<AgentPermissionResponse | null>,
  ): void;
}

/**
 * Connects the app-access prompt to the host: returns the emitter that puts the card in the agent's
 * conversation, and answers it. Every other host prompt goes to `otherwise`.
 */
export function connectComputerUsePrompts(deps: {
  manager: ComputerUsePromptHost;
  requests: ComputerUseAppAccessRequests;
  otherwise(
    agentId: string,
    requestId: string,
    response: AgentPermissionResponse,
    responder: ForwardedResponder,
  ): Promise<AgentPermissionResponse | null>;
}): (agentId: string, event: AppAccessEvent) => void {
  deps.manager.setSitePromptResponder(async (agentId, requestId, response, responder) => {
    const answered = { owner: (responder as Partial<PromptResponder>).owner === true };
    const handled = await handleAppAccessPromptResponse(
      deps,
      agentId,
      requestId,
      response,
      answered,
    );
    // Other prompts keep the session's own facts about who answered; `owner` is normalized.
    return handled ?? deps.otherwise(agentId, requestId, response, { ...responder, ...answered });
  });
  return createAppAccessPromptBridge(deps.manager);
}
