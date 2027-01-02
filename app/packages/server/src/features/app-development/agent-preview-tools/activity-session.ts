// `agent.preview_activity.*`: the one preview an agent is driving, native or web, for the card above
// its chat. It only reports; it grants nothing and drives nothing.
import type { AgentPreviewActivityResult } from "@getpaseo/protocol/agent-preview-activity";
import type { SessionInboundMessage, SessionOutboundMessage } from "../../../server/messages.js";
import type { AgentBrowserActivity } from "../../agent-session/agent-browser-preview/index.js";
import type { AgentPreviewService } from "./service.js";

export interface WebPreviewService {
  scriptName: string;
  type?: string;
  port?: number | null;
  proxyUrl?: string | null;
  localProxyUrl?: string | null;
  publicProxyUrl?: string | null;
}

export interface AgentPreviewActivitySources {
  native: Pick<AgentPreviewService, "current">;
  /** Absent on a host without the browser preview. */
  browser?: Pick<AgentBrowserActivity, "lastUsedAt" | "address" | "view">;
  listServices(workspaceId: string): Promise<WebPreviewService[]>;
}

type View = Omit<AgentPreviewActivityResult, "requestId" | "agentId">;

const NOTHING: View = { preview: null, frameId: null, frame: null, paused: null };
const LOOPBACK = new Set(["localhost", "127.0.0.1", "[::1]"]);

function parse(url: string | null | undefined): URL | null {
  if (!url) return null;
  try {
    return new URL(url);
  } catch {
    return null;
  }
}

/** The workspace web app served at this address, by its proxy URL or its own local port. */
export function webPreviewAt(
  address: string | null,
  services: readonly WebPreviewService[],
): WebPreviewService | null {
  const page = parse(address);
  if (!page) return null;
  return (
    services.find(
      (service) =>
        service.type !== "script" &&
        ([service.proxyUrl, service.localProxyUrl, service.publicProxyUrl].some(
          (url) => parse(url)?.origin === page.origin,
        ) ||
          (LOOPBACK.has(page.hostname) && !!service.port && page.port === String(service.port))),
    ) ?? null
  );
}

async function webView(
  sources: AgentPreviewActivitySources,
  agentId: string,
  seenFrameId: string | null,
): Promise<View | null> {
  const { browser } = sources;
  if (!browser) return null;
  const address = await browser.address(agentId);
  if (!address) return null;
  const view = await browser.view(agentId);
  if (!view.preview) return null;
  const service = webPreviewAt(address, await sources.listServices(view.preview.workspaceId));
  if (!service) return null;
  const frameId = view.frame ? `web-${view.frame.frameId}` : null;
  return {
    preview: {
      kind: "web",
      id: view.preview.browserId,
      platform: "web",
      device: service.scriptName,
    },
    frameId,
    frame:
      view.frame && frameId !== seenFrameId
        ? {
            dataBase64: view.frame.dataBase64,
            mimeType: view.frame.mimeType,
            width: view.frame.width,
            height: view.frame.height,
          }
        : null,
    paused: view.paused,
  };
}

export async function readAgentPreviewActivity(
  sources: AgentPreviewActivitySources,
  agentId: string,
  seenFrameId: string | null,
): Promise<View> {
  const native = sources.native.current(agentId);
  const browsedAt = sources.browser?.lastUsedAt(agentId) ?? null;
  if (browsedAt !== null && browsedAt > (native?.lastUsedAt ?? 0)) {
    const web = await webView(sources, agentId, seenFrameId);
    if (web) return web;
  }
  if (!native) return NOTHING;
  const { frame } = native;
  return {
    preview: {
      kind: "native",
      id: native.preview,
      platform: native.platform,
      device: native.label,
    },
    frameId: frame?.id ?? null,
    frame:
      frame && frame.id !== seenFrameId
        ? {
            dataBase64: frame.dataBase64,
            mimeType: frame.mimeType,
            width: frame.width,
            height: frame.height,
          }
        : null,
    paused: null,
  };
}

export class AgentPreviewActivitySession {
  constructor(
    private readonly options: {
      sources: AgentPreviewActivitySources | undefined;
      /** The session is open and may see this computer's previews. */
      allowed(): boolean;
      emitForSource(message: SessionOutboundMessage, source?: object): void;
    },
  ) {}

  dispatch(msg: SessionInboundMessage, source?: object): Promise<void> | undefined {
    if (msg.type !== "agent.preview_activity.request") return undefined;
    return this.answer(msg.agentId, msg.requestId, msg.seenFrameId ?? null, source);
  }

  private async answer(
    agentId: string,
    requestId: string,
    seenFrameId: string | null,
    source?: object,
  ): Promise<void> {
    const { sources, allowed } = this.options;
    let view = NOTHING;
    if (sources && allowed()) {
      // No card is the truthful answer while the browser or the workspace cannot answer.
      view = await readAgentPreviewActivity(sources, agentId, seenFrameId).catch(() => NOTHING);
      // Access may have ended while the picture was produced.
      if (!allowed()) view = NOTHING;
    }
    this.options.emitForSource(
      { type: "agent.preview_activity.response", payload: { requestId, agentId, ...view } },
      source,
    );
  }
}
