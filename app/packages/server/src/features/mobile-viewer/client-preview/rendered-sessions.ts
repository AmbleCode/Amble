import { randomBytes } from "node:crypto";
import type { RenderedPreviewInput } from "@getpaseo/protocol/rendered-preview";
import { PreviewNavigationPathSchema } from "@getpaseo/protocol/preview-navigation";
import type { PreviewSessions, PreviewTarget } from "./sessions.js";
import type {
  PreviewAuthCapturedIntent,
  PreviewAuthSignal,
} from "@getpaseo/protocol/preview-authentication";

export interface RenderedPreviewEngine {
  supportsAuthentication?(): boolean;
  open(input: {
    port: number;
    signal: AbortSignal;
    width: number;
    height: number;
    initialPath?: string;
  }): Promise<{
    closedSignal?: AbortSignal;
    capture(): Promise<Uint8Array>;
    bindVideo?(sessionId: string): Promise<void>;
    input(event: RenderedPreviewInput): Promise<void>;
    close(): Promise<void>;
    authenticationIntent?(): Promise<PreviewAuthCapturedIntent | null>;
    completeAuthentication?(signal: PreviewAuthSignal, delivery?: AbortSignal): Promise<void>;
  }>;
}

interface RenderSession {
  lifetime: AbortController;
  principalId: string;
  token: string;
  target: PreviewTarget;
  signal: AbortSignal;
  browser: Awaited<ReturnType<RenderedPreviewEngine["open"]>>;
  busy: boolean;
  onAbort: () => void;
}

/**
 * Binds a host-rendered browser to the exact existing preview lease and pinned
 * runtime. The engine receives only the host-resolved loopback port, never a
 * client URL, credential or project path. Every frame/input repeats lease
 * resolution so access loss and runtime replacement stop delivery.
 */
export class RenderedPreviewSessions {
  activeCount(): number {
    return this.live.size + this.openingPrincipals.size;
  }
  private readonly live = new Map<string, RenderSession>();
  private readonly openingPrincipals = new Set<string>();
  private closed = false;

  constructor(
    private readonly leases: Pick<PreviewSessions, "resolve">,
    private readonly engine: RenderedPreviewEngine,
  ) {}

  async open(input: {
    principalId: string;
    token: string;
    target: PreviewTarget;
    width: number;
    height: number;
    initialPath?: string;
  }): Promise<{ renderId: string }> {
    if (
      this.closed ||
      this.live.size >= 16 ||
      !validViewport(input) ||
      (input.initialPath !== undefined &&
        !PreviewNavigationPathSchema.safeParse(input.initialPath).success) ||
      this.openingPrincipals.has(input.principalId)
    )
      throw new Error("PREVIEW_ACCESS_DENIED");
    const lease = this.leases.resolve(input);
    if (lease.signal.aborted) throw new Error("PREVIEW_ACCESS_REVOKED");
    this.openingPrincipals.add(input.principalId);
    let browser: Awaited<ReturnType<RenderedPreviewEngine["open"]>>;
    try {
      // A principal owns one rendered view. A new approved lease replaces a
      // stale tab without accumulating hidden Chromium guests on the host.
      await Promise.all(
        [...this.live]
          .filter(([, record]) => record.principalId === input.principalId)
          .map(([id]) => this.close(id)),
      );
      const current = this.leases.resolve(input);
      if (current.signal !== lease.signal || current.signal.aborted)
        throw new Error("PREVIEW_ACCESS_REVOKED");
      browser = await this.engine.open({
        port: lease.port,
        signal: lease.signal,
        width: input.width,
        height: input.height,
        ...(input.initialPath ? { initialPath: input.initialPath } : {}),
      });
    } finally {
      this.openingPrincipals.delete(input.principalId);
    }
    try {
      const current = this.leases.resolve(input);
      if (
        this.closed ||
        current.signal !== lease.signal ||
        current.signal.aborted ||
        browser.closedSignal?.aborted ||
        this.live.size >= 16
      )
        throw new Error("PREVIEW_ACCESS_REVOKED");
      const renderId = randomBytes(24).toString("base64url");
      const onAbort = () => {
        void this.close(renderId);
      };
      const record: RenderSession = {
        lifetime: new AbortController(),
        principalId: input.principalId,
        token: input.token,
        target: { ...input.target },
        signal: lease.signal,
        browser,
        busy: false,
        onAbort,
      };
      this.live.set(renderId, record);
      lease.signal.addEventListener("abort", onAbort, { once: true });
      browser.closedSignal?.addEventListener("abort", onAbort, { once: true });
      return { renderId };
    } catch (error) {
      await browser.close();
      throw error;
    }
  }

  private require(input: {
    renderId: string;
    principalId: string;
    token: string;
    target: PreviewTarget;
  }) {
    const record = this.live.get(input.renderId);
    if (
      !record ||
      this.closed ||
      record.principalId !== input.principalId ||
      record.token !== input.token ||
      record.target.workspaceId !== input.target.workspaceId ||
      record.target.scriptName !== input.target.scriptName ||
      record.signal.aborted
    )
      throw new Error("PREVIEW_ACCESS_DENIED");
    const current = this.leases.resolve(input);
    if (current.signal !== record.signal) throw new Error("PREVIEW_ACCESS_DENIED");
    return record;
  }

  assert(input: {
    renderId: string;
    principalId: string;
    token: string;
    target: PreviewTarget;
  }): void {
    this.require(input);
  }

  async authenticationIntent(input: Parameters<RenderedPreviewSessions["require"]>[0]) {
    const record = this.require(input);
    if (this.engine.supportsAuthentication?.() === false || !record.browser.authenticationIntent)
      throw new Error("PREVIEW_ACCESS_UNAVAILABLE");
    const intent = await record.browser.authenticationIntent();
    this.require(input);
    return intent;
  }
  authenticationLifetime(input: Parameters<RenderedPreviewSessions["require"]>[0]): AbortSignal {
    return this.require(input).lifetime.signal;
  }

  async completeAuthentication(
    input: Parameters<RenderedPreviewSessions["require"]>[0],
    signal: PreviewAuthSignal,
    delivery?: AbortSignal,
  ) {
    const record = this.require(input);
    if (!record.browser.completeAuthentication) throw new Error("PREVIEW_ACCESS_UNAVAILABLE");
    if (delivery?.aborted) throw delivery.reason;
    await record.browser.completeAuthentication(signal, delivery);
    this.require(input);
  }

  async frame(input: {
    renderId: string;
    principalId: string;
    token: string;
    target: PreviewTarget;
  }) {
    const record = this.require(input);
    if (record.busy) throw new Error("PREVIEW_BUFFER_LIMIT");
    record.busy = true;
    try {
      const bytes = await record.browser.capture();
      this.require(input);
      if (bytes.length === 0 || bytes.length > 1024 * 1024) throw new Error("PREVIEW_BUFFER_LIMIT");
      return bytes;
    } finally {
      record.busy = false;
    }
  }

  async video(input: {
    renderId: string;
    principalId: string;
    token: string;
    target: PreviewTarget;
    sessionId: string;
  }) {
    const record = this.require(input);
    if (!record.browser.bindVideo) throw new Error("PREVIEW_ACCESS_UNAVAILABLE");
    await record.browser.bindVideo(input.sessionId);
    this.require(input);
  }

  async input(request: {
    renderId: string;
    principalId: string;
    token: string;
    target: PreviewTarget;
    event: RenderedPreviewInput;
  }) {
    const record = this.require(request);
    await record.browser.input(request.event);
    this.require(request);
  }

  async close(renderId: string) {
    const record = this.live.get(renderId);
    if (!record) return;
    this.live.delete(renderId);
    record.lifetime.abort();
    record.signal.removeEventListener("abort", record.onAbort);
    record.browser.closedSignal?.removeEventListener("abort", record.onAbort);
    await record.browser.close();
  }

  async closeOwned(input: {
    renderId: string;
    principalId: string;
    token: string;
    target: PreviewTarget;
  }) {
    this.require(input);
    await this.close(input.renderId);
  }

  async closeAll() {
    this.closed = true;
    await this.stopActive();
  }
  async stopActive() {
    await Promise.all([...this.live.keys()].map((renderId) => this.close(renderId)));
  }
}

function validViewport(input: { width: number; height: number }) {
  return (
    Number.isInteger(input.width) &&
    input.width >= 320 &&
    input.width <= 1920 &&
    Number.isInteger(input.height) &&
    input.height >= 240 &&
    input.height <= 1080
  );
}
