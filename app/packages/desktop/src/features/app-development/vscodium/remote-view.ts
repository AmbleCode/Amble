import { randomUUID } from "node:crypto";
import { z } from "zod";
import {
  createHostedPreviewTransport,
  type HostedPreviewPorts,
  type HostedPreviewSession,
} from "@getpaseo/client/internal/preview-transport";
import { RenderedPreviewInputSchema } from "@getpaseo/protocol/rendered-preview";
import type { PreviewOffer } from "@getpaseo/protocol/client-preview";

/** Mirrors the host's reserved preview target for a project's embedded IDE. */
const IDE_TARGET_SCRIPT = "amble-ide";

const id = z.string().min(1).max(200);
const viewerId = z.string().regex(/^[a-f0-9]{32}$/u);
const request = z.discriminatedUnion("action", [
  z.strictObject({
    action: z.literal("open"),
    serverId: id,
    workspaceId: z.string().min(1).max(4096),
    width: z.number().int().positive().max(4096),
    height: z.number().int().positive().max(4096),
  }),
  z.strictObject({ action: z.literal("state"), viewerId }),
  z.strictObject({ action: z.literal("frame"), viewerId }),
  z.strictObject({ action: z.literal("input"), viewerId, event: RenderedPreviewInputSchema }),
  z.strictObject({ action: z.literal("close"), viewerId }),
]);

/** Failures travel as data: a thrown IPC error loses the bounded code. */
export type RemoteIdeViewReply = { ok: true; value?: unknown } | { ok: false; code: string };

export interface RemoteIdeViewDeps {
  /** The saved pairing for that computer. Its credential never leaves this process. */
  connection(
    serverId: string,
  ): Promise<{ offer: PreviewOffer; credential: string; isCurrent(): boolean } | undefined>;
  ports: HostedPreviewPorts;
}

interface Viewer {
  session: HostedPreviewSession;
  renderId: string;
  isCurrent(): boolean;
  controller: AbortController;
}

function failureCode(error: unknown): string {
  const message = error instanceof Error ? error.message : "";
  return /^[A-Z][A-Z0-9_]{2,63}$/u.test(message) ? message : "PREVIEW_DISCONNECTED";
}

/**
 * The desktop app's view of an IDE running on another computer. A browser or phone
 * keeps its own pairing, but the desktop app's pairings are held here, so the
 * stream is opened here and only pictures and input cross to the window.
 */
export class RemoteIdeViews {
  private readonly viewers = new Map<string, Viewer>();
  private selection = 0;

  constructor(private readonly deps: RemoteIdeViewDeps) {}

  async handle(input: unknown): Promise<RemoteIdeViewReply> {
    try {
      const parsed = request.safeParse(input);
      if (!parsed.success) throw new Error("PREVIEW_ACCESS_DENIED");
      const value = await this.run(parsed.data);
      return value === undefined ? { ok: true } : { ok: true, value };
    } catch (error) {
      return { ok: false, code: failureCode(error) };
    }
  }

  private async run(input: z.infer<typeof request>): Promise<unknown> {
    if (input.action === "open") return this.open(input);
    if (input.action === "close") return this.close(input.viewerId);
    const viewer = this.viewers.get(input.viewerId);
    if (!viewer) throw new Error("PREVIEW_ACCESS_REVOKED");
    if (!viewer.isCurrent()) {
      await this.close(input.viewerId);
      throw new Error("PREVIEW_ACCESS_REVOKED");
    }
    if (input.action === "state") return viewer.session.state();
    if (input.action === "frame") return viewer.session.renderFrame(viewer.renderId);
    return viewer.session.renderInput(viewer.renderId, input.event);
  }

  private async open(input: {
    serverId: string;
    workspaceId: string;
    width: number;
    height: number;
  }): Promise<{ viewerId: string }> {
    const selection = ++this.selection;
    await this.closeViewers();
    const connection = await this.deps.connection(input.serverId);
    if (!connection) throw new Error("OWNER_REPAIR_REQUIRED");
    const controller = new AbortController();
    let session: HostedPreviewSession | undefined;
    try {
      session = await createHostedPreviewTransport(this.deps.ports).open(
        connection,
        { workspaceId: input.workspaceId, scriptName: IDE_TARGET_SCRIPT },
        controller.signal,
        // Every host that streams an IDE also keeps one channel open for its frames.
        { persistentFrames: true },
      );
      const opened = await session.renderOpen(input.width, input.height);
      if (selection !== this.selection) throw new Error("PREVIEW_SUPERSEDED");
      const viewer = randomUUID().replaceAll("-", "");
      this.viewers.set(viewer, {
        session,
        renderId: opened.renderId,
        isCurrent: () => connection.isCurrent(),
        controller,
      });
      return { viewerId: viewer };
    } catch (error) {
      controller.abort();
      await session?.close().catch(() => undefined);
      throw error;
    }
  }

  private async close(key: string): Promise<undefined> {
    const viewer = this.viewers.get(key);
    if (!viewer) return undefined;
    this.viewers.delete(key);
    await viewer.session.renderClose(viewer.renderId).catch(() => undefined);
    await viewer.session.close().catch(() => undefined);
    viewer.controller.abort();
    return undefined;
  }

  async closeViewers(): Promise<void> {
    await Promise.all([...this.viewers.keys()].map((key) => this.close(key)));
  }
}
