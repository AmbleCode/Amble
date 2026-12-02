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

/**
 * The host's sign-in prompt. Only the credentials step needs its own card; the later
 * "Remember this sign-in?" step is an ordinary two-action permission card.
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
