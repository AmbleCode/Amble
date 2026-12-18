import type {
  AgentPermissionRequest,
  AgentPermissionResponse,
  AgentProvider,
} from "@getpaseo/protocol/agent-types";
import type { BrowserToolsBroker } from "../../../server/browser-tools/broker.js";
import { SITE_LOGIN_REMEMBER_SUFFIX as REMEMBER_SUFFIX, SiteLogins } from "./service.js";
import type { SiteLoginEvent } from "./service.js";
import { normalizeTotpInput } from "./totp.js";

/** Marker clients use to draw the sign-in card instead of a generic permission prompt. */
export const SITE_LOGIN_METADATA_KEY = "ambleSiteLogin";
const MAX_FIELD = 4096;
const MAX_CODE = 64;
const SITE_ACTION_IDS: ReadonlySet<string> = new Set([
  "submit",
  "page",
  "dismiss",
  "remember",
  "not_now",
  "approve",
  "decline",
]);

/** The slice of AgentManager the bridge needs. */
export interface SitePromptManager {
  getAgent(agentId: string): { provider: AgentProvider } | null;
  hasSitePrompt(agentId: string, requestId: string): boolean;
  publishSitePrompt(agentId: string, request: AgentPermissionRequest): Promise<void>;
  resolveSitePrompt(
    agentId: string,
    requestId: string,
    resolution: AgentPermissionResponse,
  ): Promise<void>;
}

function hostOf(origin: string): string {
  try {
    return new URL(origin).host;
  } catch {
    return origin;
  }
}

function codePrompt(
  provider: AgentProvider,
  event: Extract<SiteLoginEvent, { type: "requested" }>,
): AgentPermissionRequest {
  const host = hostOf(event.origin);
  return {
    id: event.requestId,
    provider,
    name: "site_login_code",
    kind: "other",
    title: `Enter the code for ${host}`,
    description: event.reason ?? "This agent needs a one-time code to keep going.",
    metadata: {
      [SITE_LOGIN_METADATA_KEY]: {
        step: "code",
        origin: event.origin,
        host,
        fields: ["code"],
        notice: `Only ${host} gets this. The agent never sees it and it never appears in the chat.`,
      },
    },
    actions: [
      { id: "submit", label: "Continue", behavior: "allow", variant: "primary" },
      { id: "dismiss", label: "Dismiss", behavior: "deny", variant: "secondary" },
    ],
  };
}

function signInPrompt(
  provider: AgentProvider,
  event: Extract<SiteLoginEvent, { type: "requested" }>,
): AgentPermissionRequest {
  if (event.kind === "code") return codePrompt(provider, event);
  const host = hostOf(event.origin);
  return {
    id: event.requestId,
    provider,
    name: "site_login",
    kind: "other",
    title: `Sign in to ${host}`,
    description: event.reason ?? "This agent needs you to sign in to keep going.",
    metadata: {
      [SITE_LOGIN_METADATA_KEY]: {
        step: "credentials",
        origin: event.origin,
        host,
        // The card collects these and answers with selectedActionId "submit" + updatedInput.
        fields: ["username", "password"],
        notice: `Only ${host} gets this. It never appears in the chat.`,
      },
    },
    actions: [
      { id: "submit", label: "Continue", behavior: "allow", variant: "primary" },
      { id: "page", label: "Sign in on the page", behavior: "allow", variant: "secondary" },
      { id: "dismiss", label: "Dismiss", behavior: "deny", variant: "secondary" },
    ],
  };
}

const MANAGER_NAMES = { "1password": "1Password", bitwarden: "Bitwarden" } as const;

function approvalPrompt(
  provider: AgentProvider,
  event: Extract<SiteLoginEvent, { type: "approval_requested" }>,
): AgentPermissionRequest {
  const host = hostOf(event.origin);
  const manager = MANAGER_NAMES[event.manager];
  const ask = `Fill "${event.itemName}" into ${host}. The agent never sees the login.`;
  return {
    id: event.requestId,
    provider,
    name: "site_login_approve",
    kind: "other",
    title: `Use your ${manager} login for ${host}?`,
    description: event.reason ? `${event.reason}\n${ask}` : ask,
    metadata: { [SITE_LOGIN_METADATA_KEY]: { step: "approve", origin: event.origin, host } },
    actions: [
      { id: "approve", label: "Use it", behavior: "allow", variant: "primary" },
      { id: "decline", label: "Don't use it", behavior: "deny", variant: "secondary" },
    ],
  };
}

function rememberPrompt(
  provider: AgentProvider,
  event: Extract<SiteLoginEvent, { type: "resolved" }>,
): AgentPermissionRequest {
  const host = hostOf(event.origin);
  return {
    id: `${event.requestId}${REMEMBER_SUFFIX}`,
    provider,
    name: "site_login_remember",
    kind: "other",
    title: "Remember this sign-in?",
    description: `Use it for ${host} on future runs. Stored encrypted on this computer; remove it any time in Settings.`,
    metadata: {
      [SITE_LOGIN_METADATA_KEY]: {
        step: "remember",
        origin: event.origin,
        host,
        notice:
          "Optional: paste the site's authenticator setup key so Amble can fill codes on future runs.",
      },
    },
    actions: [
      { id: "remember", label: "Remember", behavior: "allow", variant: "primary" },
      { id: "not_now", label: "Not now", behavior: "deny", variant: "secondary" },
    ],
  };
}

function resolutionFor(
  event: Extract<SiteLoginEvent, { type: "resolved" }>,
): AgentPermissionResponse {
  switch (event.state) {
    case "signed_in":
    case "code_entered":
      return { behavior: "allow", selectedActionId: "submit" };
    case "page":
      return { behavior: "allow", selectedActionId: "page" };
    case "failed":
      return { behavior: "deny", message: "Sign-in could not be completed." };
    case "expired":
      return { behavior: "deny", message: "Sign-in request timed out." };
    default:
      return { behavior: "deny", selectedActionId: "dismiss" };
  }
}

/** `emit` for SiteLogins: turns service events into prompts on the agent's permission stream. */
export function createSitePromptBridge(manager: SitePromptManager) {
  return (agentId: string, event: SiteLoginEvent): void => {
    void (async () => {
      const agent = manager.getAgent(agentId);
      if (!agent) return;
      if (event.type === "approval_requested") {
        await manager.publishSitePrompt(agentId, approvalPrompt(agent.provider, event));
        return;
      }
      if (event.type === "approval_resolved") {
        await manager.resolveSitePrompt(
          agentId,
          event.requestId,
          event.state === "approved"
            ? { behavior: "allow", selectedActionId: "approve" }
            : { behavior: "deny", selectedActionId: "decline" },
        );
        return;
      }
      if (event.type === "requested") {
        await manager.publishSitePrompt(agentId, signInPrompt(agent.provider, event));
        return;
      }
      await manager.resolveSitePrompt(agentId, event.requestId, resolutionFor(event));
      if (event.canRemember)
        await manager.publishSitePrompt(agentId, rememberPrompt(agent.provider, event));
    })().catch(() => undefined);
  };
}

function readCredentials(
  input: Record<string, unknown> | undefined,
): { username: string; password: string } | null {
  const username = typeof input?.username === "string" ? input.username : "";
  const password = typeof input?.password === "string" ? input.password : "";
  if (!username || !password || username.length > MAX_FIELD || password.length > MAX_FIELD)
    return null;
  return { username, password };
}

function readTotpSecret(input: Record<string, unknown> | undefined): string | undefined {
  const value = typeof input?.totpSecret === "string" ? input.totpSecret.trim() : "";
  if (!value || value.length > 512) return undefined;
  return value;
}

function readCode(input: Record<string, unknown> | undefined): string | null {
  const code = typeof input?.code === "string" ? input.code.trim() : "";
  return code && code.length <= MAX_CODE ? code : null;
}

async function routeSitePromptResponse(
  deps: { manager: SitePromptManager; service: SiteLogins },
  agentId: string,
  requestId: string,
  response: AgentPermissionResponse,
  safe: AgentPermissionResponse,
  owner: boolean,
): Promise<void> {
  if (deps.service.isApprovalRequest(agentId, requestId)) {
    const allow = response.behavior === "allow" && response.selectedActionId === "approve";
    // The password manager is the computer owner's, so only the owner's own app can allow it.
    if (!allow || owner) deps.service.decideApproval(agentId, requestId, allow);
    return;
  }
  if (requestId.endsWith(REMEMBER_SUFFIX)) {
    const base = requestId.slice(0, -REMEMBER_SUFFIX.length);
    const save = response.behavior === "allow" && response.selectedActionId === "remember";
    const input = response.behavior === "allow" ? response.updatedInput : undefined;
    const totpSecret = readTotpSecret(input);
    if (
      save &&
      input?.totpSecret !== undefined &&
      (totpSecret === undefined || normalizeTotpInput(totpSecret) === null)
    ) {
      // A malformed setup key leaves the card up and saves nothing.
      return;
    }
    deps.service.decideRemember(agentId, base, save, totpSecret ?? undefined);
    await deps.manager.resolveSitePrompt(agentId, requestId, safe);
    return;
  }
  if (response.behavior === "deny") {
    deps.service.cancel(agentId, requestId);
    return;
  }
  if (response.selectedActionId === "page" && !deps.service.isCodeRequest(agentId, requestId)) {
    deps.service.choosePage(agentId, requestId);
    return;
  }
  if (deps.service.isCodeRequest(agentId, requestId)) {
    const code = readCode(response.updatedInput);
    if (!code) {
      deps.service.cancel(agentId, requestId);
      return;
    }
    await deps.service.submitCode({ agentId, requestId, code });
    return;
  }
  const credentials = readCredentials(response.updatedInput);
  if (!credentials) {
    deps.service.cancel(agentId, requestId);
    return;
  }
  await deps.service.submit({ agentId, requestId, ...credentials });
}

/**
 * Handles a client's answer to a site prompt. Returns the response that is safe to echo
 * (never the credentials), or null when the request is not a site prompt.
 */
export async function handleSitePromptResponse(
  deps: { manager: SitePromptManager; service: SiteLogins },
  agentId: string,
  requestId: string,
  response: AgentPermissionResponse,
  responder: { owner?: boolean } = {},
): Promise<AgentPermissionResponse | null> {
  // A settled request stays recognizable, so a duplicate or late answer is still consumed here
  // instead of falling through to the provider path (which forwards and echoes its input).
  const isSitePrompt =
    deps.manager.hasSitePrompt(agentId, requestId) ||
    deps.service.isSiteLoginRequest(agentId, requestId);
  if (!isSitePrompt) return null;
  // Only the decision and one of our own action ids are echoed. Free text from the client
  // (selectedActionId, message, updatedInput) is dropped so a credential cannot be reflected.
  const actionId =
    response.selectedActionId && SITE_ACTION_IDS.has(response.selectedActionId)
      ? { selectedActionId: response.selectedActionId }
      : {};
  const safe: AgentPermissionResponse =
    response.behavior === "allow"
      ? { behavior: "allow", ...actionId }
      : { behavior: "deny", ...actionId };
  try {
    const owner = responder.owner === true;
    if (!owner && response.selectedActionId === "approve" && response.behavior === "allow") {
      return { behavior: "deny", message: "Only the owner of this computer can allow this." };
    }
    await routeSitePromptResponse(deps, agentId, requestId, response, safe, owner);
  } catch {
    // A thrown message could quote a client field or a storage value and would otherwise reach
    // the session logger and activity log. Settle the prompt without exposing anything.
    try {
      if (requestId.endsWith(REMEMBER_SUFFIX)) {
        await deps.manager.resolveSitePrompt(agentId, requestId, safe);
      } else {
        deps.service.cancel(agentId, requestId);
      }
    } catch {
      // The request expires on its own timer.
    }
  }
  return safe;
}

/** Current URL of one of this workspace's Amble browser tabs, from the same broker the agent drives. */
export function createTabUrlReader(broker: Pick<BrowserToolsBroker, "execute">) {
  return async (input: {
    agentId: string;
    cwd: string;
    workspaceId?: string;
    browserId: string;
  }): Promise<string | null> => {
    const payload = await broker.execute({
      agentId: input.agentId,
      cwd: input.cwd,
      ...(input.workspaceId ? { workspaceId: input.workspaceId } : {}),
      // Called from the agent's own request_code tool, so the owner's browser access policy applies.
      source: "agent-tool",
      command: { command: "list_tabs", args: {} },
    });
    if (!payload.ok || payload.result.command !== "list_tabs") return null;
    return payload.result.tabs.find((tab) => tab.browserId === input.browserId)?.url ?? null;
  };
}
