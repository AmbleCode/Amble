/** View-only contract. Host authority and SDK operations belong to the host adapter. */
import type {
  AgentDto,
  ProviderDto,
  WorkspaceDto,
  TimelineDto,
  ModelDto,
  OrchestrationDto,
  OrchestrationPatchDto,
  AgentSettingChange,
} from "../contracts";
import { parseOrchestrationPatch } from "../orchestration";

export type ViewAction =
  | { type: "ready" | "connect" | "refresh" }
  | { type: "selectWorkspace"; workspaceId: string }
  | { type: "selectAgent"; agentId: string }
  | { type: "selectProvider"; providerId: string }
  | { type: "loadModelCatalog"; providerId: string }
  | { type: "start"; workspaceId: string; providerId: string; model: string }
  | { type: "send"; agentId: string; text: string; requestId: string }
  | { type: "stop"; agentId: string }
  | ({ type: "setAgentSetting"; agentId: string } & AgentSettingChange)
  | { type: "loadOlderHistory"; agentId: string }
  | { type: "setAgentScope"; scope: "all" | "workspace" }
  | { type: "archive"; agentId: string }
  | { type: "loadOrchestration" }
  | { type: "saveOrchestration"; patch: OrchestrationPatchDto }
  | { type: "permission"; agentId: string; requestId: string; actionId: string };

export interface ViewState {
  /** Opaque target identity used only to isolate renderer drafts across hosts. */
  hostScope?: string;
  connection: "connecting" | "online" | "offline" | "denied" | "error";
  /** Sanitized public explanation; never a raw exception or connection URL. */
  detail?: string;
  workspaces: WorkspaceDto[];
  agents: AgentDto[];
  providers: ProviderDto[];
  /** Catalogue for selectedProviderId. Omit when unavailable; manual entry remains possible. */
  models?: ModelDto[];
  agentModels?: ModelDto[];
  catalogs?: Record<
    string,
    { status: "loading" | "ready" | "error"; models: ModelDto[]; stale: boolean }
  >;
  selectedWorkspaceId?: string;
  selectedAgentId?: string;
  selectedProviderId?: string;
  timeline?: TimelineDto;
  busy?: boolean;
  allAgents?: boolean;
  orchestration?: OrchestrationDto;
  orchestrationStatus?: "loading" | "ready" | "saving" | "unknown" | "error";
}
export type ViewUpdate =
  | { type: "state"; state: ViewState }
  | { type: "sendResult"; requestId: string; agentId: string; ok: boolean };

const id = (value: unknown, maximum = 2048): value is string =>
  typeof value === "string" &&
  value.length > 0 &&
  value.length <= maximum &&
  Array.from(value).every((character) => {
    const code = character.charCodeAt(0);
    return code >= 32 && code !== 127;
  });

function validText(value: unknown): value is string {
  return (
    typeof value === "string" &&
    !!value.trim() &&
    value.length <= 32000 &&
    !value.includes("\u0000")
  );
}

function parseAgentSetting(
  m: Record<string, unknown>,
): Extract<ViewAction, { type: "setAgentSetting" }> | undefined {
  if (
    !id(m.agentId) ||
    typeof m.setting !== "string" ||
    !["model", "mode", "thinking"].includes(m.setting)
  )
    return;
  if (m.value === null ? m.setting === "mode" : !id(m.value, 256)) return;
  return m as Extract<ViewAction, { type: "setAgentSetting" }>;
}

/** Fail closed, including extra keys. Membership and authorization remain host checks. */
export function parseViewMessage(value: unknown): ViewAction | undefined {
  if (!value || typeof value !== "object" || Array.isArray(value)) return;
  const m = value as Record<string, unknown>;
  if (typeof m.type !== "string") return;
  const fields: Record<string, string[]> = {
    ready: [],
    connect: [],
    refresh: [],
    selectWorkspace: ["workspaceId"],
    selectAgent: ["agentId"],
    selectProvider: ["providerId"],
    loadModelCatalog: ["providerId"],
    start: ["workspaceId", "providerId", "model"],
    send: ["agentId", "text", "requestId"],
    stop: ["agentId"],
    setAgentSetting: ["agentId", "setting", "value"],
    loadOlderHistory: ["agentId"],
    permission: ["agentId", "requestId", "actionId"],
    setAgentScope: ["scope"],
    archive: ["agentId"],
    loadOrchestration: [],
    saveOrchestration: ["patch"],
  };
  if (!Object.hasOwn(fields, m.type)) return;
  const allowed = fields[m.type];
  if (
    Object.keys(m).length !== allowed.length + 1 ||
    Object.keys(m).some((k) => k !== "type" && !allowed.includes(k))
  )
    return;
  if (m.type === "setAgentSetting") return parseAgentSetting(m);
  for (const key of allowed) {
    if (key === "patch") {
      const patch = parseOrchestrationPatch(m.patch);
      if (!patch) return;
      return { type: "saveOrchestration", patch };
    }
    if (key === "scope") {
      if (m.scope !== "all" && m.scope !== "workspace") return;
      continue;
    }
    if (key === "text") {
      if (!validText(m.text)) return;
    } else if (key === "model") {
      if (!id(m[key], 256)) return;
    } else if (!id(m[key])) return;
  }
  return m as ViewAction;
}

const escape = (s: string) =>
  s.replace(
    /[&<>"']/g,
    (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!,
  );
export interface ViewHtmlOptions {
  nonce: string;
  cspSource: string;
  scriptUri: string;
  styleUri: string;
}
/** URIs must come from webview.asWebviewUri; nonce must be generated by the extension. */
export function createViewHtml(options: ViewHtmlOptions): string {
  if (!/^[a-zA-Z0-9_-]{16,128}$/.test(options.nonce)) throw new Error("AMBLE_VIEW_INVALID_NONCE");
  const { nonce, cspSource, scriptUri, styleUri } = options;
  const csp = `default-src 'none'; style-src ${cspSource}; script-src 'nonce-${nonce}'; img-src 'none'; connect-src 'none'; font-src 'none'; base-uri 'none'; form-action 'none'`;
  return `<!doctype html><html lang="en"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta http-equiv="Content-Security-Policy" content="${escape(csp)}"><link rel="stylesheet" href="${escape(styleUri)}"><title>Amble companion</title></head><body>
  <main><header><h1>Amble</h1><p id="status" role="status" aria-live="polite">Connecting…</p><p id="detail"></p><div class="actions"><button id="connect">Connect</button><button id="refresh">Refresh</button></div></header>
  <section aria-label="Conversation selection" class="selection"><label for="workspace">Workspace</label><select id="workspace"></select><label for="agent">Agent</label><select id="agent"></select><label for="provider">Provider for new agent</label><select id="provider"></select><label for="model">Model for new agent</label><input id="model" list="models" maxlength="256" placeholder="Model ID from your provider"><datalist id="models"></datalist><button id="start">Start agent</button></section>
  <section id="permissions" aria-label="Provider permission requests"></section>
  <details id="agent-settings"><summary>Agent settings</summary><label for="agent-model">Model for this agent</label><input id="agent-model" list="agent-models" maxlength="256"><datalist id="agent-models"></datalist><button id="set-model" type="button">Apply model</button><label for="agent-mode">Mode</label><select id="agent-mode"></select><button id="set-mode" type="button">Apply mode</button><label for="agent-thinking">Thinking</label><select id="agent-thinking"></select><button id="set-thinking" type="button">Apply thinking</button><p id="agent-settings-notice" role="status"></p></details>
  <section id="history" aria-label="Conversation" tabindex="0"><button id="older" hidden>Load older history</button><p id="empty">Connect to a computer to view conversations.</p><div id="messages" role="log" aria-live="polite" aria-relevant="additions text"></div></section>
  <form id="composer"><label for="draft">Message</label><textarea id="draft" rows="4" maxlength="32000" placeholder="What would you like to do?"></textarea><p id="hint">Choose an agent to send a message.</p><div class="actions"><button id="send" type="submit" class="primary">Send</button><button id="stop" type="button">Stop agent</button></div><p id="feedback" role="status" aria-live="polite"></p></form></main>
  <script nonce="${escape(nonce)}" src="${escape(scriptUri)}"></script></body></html>`;
}
