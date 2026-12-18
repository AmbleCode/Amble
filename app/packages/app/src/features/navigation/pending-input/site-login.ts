import type {
  AgentPermissionAction,
  AgentPermissionRequest,
  AgentPermissionResponse,
} from "@getpaseo/protocol/agent-types";

/** Same key the host sets in features/browser-access/site-logins/host.ts. */
const SITE_LOGIN_METADATA_KEY = "ambleSiteLogin";

export interface SiteLoginCredentialsPrompt {
  host: string;
  notice: string | null;
  submit: AgentPermissionAction;
  page: AgentPermissionAction | null;
  dismiss: AgentPermissionAction | null;
}

export interface SiteLoginRememberPrompt {
  host: string;
  notice: string | null;
  remember: AgentPermissionAction;
  notNow: AgentPermissionAction | null;
}

/**
 * The host's sign-in prompt. Credentials and optional authenticator setup get their own cards;
 * the "Not now" answer remains an ordinary permission action.
 */
export function parseSiteLoginCredentialsPrompt(
  request: AgentPermissionRequest,
): SiteLoginCredentialsPrompt | null {
  const meta = request.metadata?.[SITE_LOGIN_METADATA_KEY];
  if (typeof meta !== "object" || meta === null) return null;
  const record = meta as Record<string, unknown>;
  if (record.step !== "credentials" || typeof record.host !== "string") return null;
  const actions = request.actions ?? [];
  const submit = actions.find((action) => action.id === "submit");
  if (!submit) return null;
  return {
    host: record.host,
    notice: typeof record.notice === "string" ? record.notice : null,
    submit,
    page: actions.find((action) => action.id === "page") ?? null,
    dismiss: actions.find((action) => action.id === "dismiss") ?? null,
  };
}

/** The "Remember this sign-in?" prompt. Optional authenticator setup key travels with the yes. */
export function parseSiteLoginRememberPrompt(
  request: AgentPermissionRequest,
): SiteLoginRememberPrompt | null {
  const meta = request.metadata?.[SITE_LOGIN_METADATA_KEY];
  if (typeof meta !== "object" || meta === null) return null;
  const record = meta as Record<string, unknown>;
  if (record.step !== "remember" || typeof record.host !== "string") return null;
  const actions = request.actions ?? [];
  const remember = actions.find((action) => action.id === "remember");
  if (!remember) return null;
  return {
    host: record.host,
    notice: typeof record.notice === "string" ? record.notice : null,
    remember,
    notNow: actions.find((action) => action.id === "not_now") ?? null,
  };
}

export function buildSiteLoginRemember(input: { totpSecret?: string }): AgentPermissionResponse {
  const totpSecret = input.totpSecret?.trim();
  return {
    behavior: "allow",
    selectedActionId: "remember",
    ...(totpSecret ? { updatedInput: { totpSecret } } : {}),
  };
}

export function buildSiteLoginDismiss(): AgentPermissionResponse {
  return { behavior: "deny", selectedActionId: "not_now" };
}

export function buildSiteLoginSubmit(input: {
  username: string;
  password: string;
}): AgentPermissionResponse | null {
  const username = input.username.trim();
  if (!username || !input.password) return null;
  return {
    behavior: "allow",
    selectedActionId: "submit",
    updatedInput: { username, password: input.password },
  };
}
