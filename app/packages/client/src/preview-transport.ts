import { z } from "zod";
import { PreviewLeaseSchema, PreviewLeaseStatusSchema } from "@amble/protocol/preview-idle";
import { PreviewReportContextSchema } from "@amble/protocol/preview-report-context";
import {
  PreviewAuthResponseSchema,
  type PreviewAuthIntent,
} from "@amble/protocol/preview-authentication";
import {
  PREVIEW_CREDIT_WINDOW,
  PreviewDenialSchema,
  type PreviewOffer,
} from "@amble/protocol/client-preview";
import {
  RENDERED_PREVIEW_CHUNK_BYTES,
  RENDERED_PREVIEW_MAX_FRAME_BYTES,
  RenderedPreviewClosedSchema,
  RenderedPreviewFrameHeadSchema,
  RenderedPreviewInputAckSchema,
  RenderedPreviewVideoAckSchema,
  RenderedPreviewOpenedSchema,
  type RenderedPreviewInput,
} from "@amble/protocol/rendered-preview";

/** An open admitted byte channel to the host's preview endpoint. */
export interface HostedByteChannel {
  send(data: string | ArrayBuffer): Promise<void>;
  message(listener: (data: string | ArrayBuffer) => void): () => void;
  closed(listener: (code: number) => void): () => void;
  close(): void;
}

export interface PreviewAuthControl {
  operation: "status" | "begin" | "complete" | "cancel";
  attemptId?: string;
  intent?: PreviewAuthIntent;
}

export interface HostedPreviewTarget {
  workspaceId: string;
  scriptName: string;
}

export interface HostedPreviewAuthority {
  offer: PreviewOffer;
  credential: string;
}

type PreviewChannel = HostedByteChannel;

export interface HostedPreviewPorts {
  openChannel(offer: PreviewOffer, signal?: AbortSignal): Promise<PreviewChannel>;
  exchange(channel: PreviewChannel, request: unknown): Promise<unknown>;
}

const LeaseSchema = PreviewLeaseSchema;
const ActiveSchema = z.object({
  active: z.literal(true),
  idleDeadlineAt: z.number().finite().optional(),
  appRunning: z.boolean().optional(),
  idleStopFailed: z.boolean().optional(),
  // Optional passive response extension: old hosts keep ordinary viewing.
  reportContext: z.unknown().optional(),
});

function admitted<T>(response: unknown, schema: z.ZodType<T>): T {
  if (
    response &&
    typeof response === "object" &&
    "type" in response &&
    response.type === "amble.preview.source-changed"
  )
    throw new Error("PREVIEW_SOURCE_CHANGED");
  const denied = PreviewDenialSchema.safeParse(response);
  if (denied.success) throw new Error(denied.data.code);
  return schema.parse(response);
}

/** One bounded JPEG response per encrypted preview channel. */
async function readRenderedFrame(
  channel: PreviewChannel,
  request: unknown,
  expectedRenderId: string,
  keepOpen = false,
): Promise<Uint8Array> {
  return new Promise<Uint8Array>((resolve, reject) => {
    let done = false;
    let head: z.infer<typeof RenderedPreviewFrameHeadSchema> | undefined;
    const chunks: Uint8Array[] = [];
    let received = 0;
    const finish = (error: Error | null, bytes?: Uint8Array) => {
      if (done) return;
      done = true;
      clearTimeout(timeout);
      offMessage();
      offClose();
      if (error || !keepOpen) channel.close();
      if (error) reject(error);
      else resolve(bytes!);
    };
    const offMessage = channel.message((data) => {
      if (data === JSON.stringify({ type: "amble.preview.source-changed" })) {
        finish(new Error("PREVIEW_SOURCE_CHANGED"));
        return;
      }
      if (!head) {
        if (typeof data !== "string" || data.length > 4096) {
          finish(new Error("PREVIEW_ACCESS_DENIED"));
          return;
        }
        let parsed: unknown;
        try {
          parsed = JSON.parse(data);
        } catch {
          finish(new Error("PREVIEW_DISCONNECTED"));
          return;
        }
        const denial = PreviewDenialSchema.safeParse(parsed);
        if (denial.success) {
          finish(new Error(denial.data.code));
          return;
        }
        const result = RenderedPreviewFrameHeadSchema.safeParse(parsed);
        if (!result.success || result.data.renderId !== expectedRenderId) {
          finish(new Error("PREVIEW_ACCESS_DENIED"));
          return;
        }
        head = result.data;
        return;
      }
      if (
        typeof data === "string" ||
        data.byteLength === 0 ||
        data.byteLength > RENDERED_PREVIEW_CHUNK_BYTES ||
        chunks.length >= head.chunkCount
      ) {
        finish(new Error("PREVIEW_ACCESS_DENIED"));
        return;
      }
      const chunk = new Uint8Array(data);
      received += chunk.byteLength;
      if (received > RENDERED_PREVIEW_MAX_FRAME_BYTES || received > head.byteLength) {
        finish(new Error("PREVIEW_BUFFER_LIMIT"));
        return;
      }
      chunks.push(chunk);
      if (chunks.length !== head.chunkCount) return;
      if (received !== head.byteLength) {
        finish(new Error("PREVIEW_ACCESS_DENIED"));
        return;
      }
      const bytes = new Uint8Array(received);
      let offset = 0;
      for (const part of chunks) {
        bytes.set(part, offset);
        offset += part.byteLength;
      }
      finish(null, bytes);
    });
    const offClose = channel.closed(() => finish(new Error("PREVIEW_DISCONNECTED")));
    const timeout = setTimeout(() => finish(new Error("PREVIEW_CONNECTION_TIMEOUT")), 15000);
    void channel
      .send(JSON.stringify(request))
      .catch(() => finish(new Error("PREVIEW_DISCONNECTED")));
  });
}

/**
 * Host admission remains the existing project-scoped preview lease. Credentials
 * and the lease token stay in the Amble page; neither is sent to preview content.
 */
export function createHostedPreviewTransport(ports: HostedPreviewPorts) {
  const open = async (
    authority: HostedPreviewAuthority,
    target: HostedPreviewTarget | undefined,
    signal?: AbortSignal,
    options: { persistentFrames?: boolean } = {},
  ) => {
    const scope = target
      ? { remote: { workspaceId: target.workspaceId, scriptName: target.scriptName } }
      : {};
    const request = async (type: string, includeReportContext?: true) => {
      const channel = await ports.openChannel(
        authority.offer,
        type === "amble.preview.close" ? undefined : signal,
      );
      try {
        return await ports.exchange(channel, {
          type,
          credential: authority.credential,
          ...(type !== "amble.preview.open" ? { token: lease.token } : {}),
          ...(type === "amble.preview.status" && lease.renewable ? { renewLease: true } : {}),
          ...scope,
          ...(includeReportContext ? { includeReportContext: true } : {}),
        });
      } finally {
        channel.close();
      }
    };
    // The open exchange uses no token. Keep it separate so no client-supplied
    // target or lease can enter a later operation by accident.
    const opening = await ports.openChannel(authority.offer, signal);
    let lease: z.infer<typeof LeaseSchema>;
    try {
      lease = admitted(
        await ports.exchange(opening, {
          type: "amble.preview.open",
          credential: authority.credential,
          ...scope,
        }),
        LeaseSchema,
      );
    } finally {
      opening.close();
    }
    if (lease.expiresAt <= Date.now()) throw new Error("PREVIEW_SESSION_EXPIRED");
    let closed = false;
    let idleStatusSupported = true;
    let renderedId: string | undefined;
    const streams = new Set<PreviewChannel>();
    let frameChannel: PreviewChannel | undefined;
    let frameBusy = false;
    const active = () => {
      if (closed) throw new Error("PREVIEW_ACCESS_REVOKED");
      if (lease.expiresAt <= Date.now()) throw new Error("PREVIEW_SESSION_EXPIRED");
      signal?.throwIfAborted();
    };
    return {
      get expiresAt() {
        return lease.expiresAt;
      },
      async authentication(input: PreviewAuthControl, renderId: string, callSignal?: AbortSignal) {
        const current = () => {
          active();
          callSignal?.throwIfAborted();
          if (renderId !== renderedId) throw new Error("PREVIEW_AUTH_CHANGED");
        };
        current();
        const channel = await ports.openChannel(authority.offer, callSignal ?? signal);
        const abort = () => channel.close();
        callSignal?.addEventListener("abort", abort, { once: true });
        signal?.addEventListener("abort", abort, { once: true });
        try {
          current();
          const reply = await ports.exchange(channel, {
            type: `amble.preview.auth.${input.operation}`,
            credential: authority.credential,
            token: lease.token,
            ...scope,
            renderId,
            ...(input.operation === "status" ? { includePreviewAuthentication: true } : {}),
            ...(input.attemptId ? { attemptId: input.attemptId } : {}),
            ...(input.intent ? { intent: input.intent } : {}),
          });
          current();
          const denied = PreviewDenialSchema.safeParse(reply);
          if (
            denied.success &&
            denied.data.code === "PREVIEW_ACCESS_DENIED" &&
            input.operation === "status"
          )
            return { type: "amble.preview.auth.status" as const, state: "unavailable" as const };
          return admitted(reply, PreviewAuthResponseSchema);
        } finally {
          callSignal?.removeEventListener("abort", abort);
          signal?.removeEventListener("abort", abort);
          channel.close();
        }
      },
      async reportContext() {
        active();
        // Explicit report operation only. Old hosts cannot distinguish an
        // unknown flag from denied access, so never retry a denial unflagged.
        const status = admitted(await request("amble.preview.status", true), ActiveSchema);
        active();
        const context = PreviewReportContextSchema.safeParse(status.reportContext);
        return context.success ? context.data : undefined;
      },
      async state() {
        active();
        // A host may attach the optional report context to any status; ordinary status ignores it.
        const { reportContext: _ignored, ...ordinary } = (await request(
          "amble.preview.status",
        )) as {
          reportContext?: unknown;
        };
        const status = admitted(ordinary, PreviewLeaseStatusSchema);
        active();
        if (lease.renewable && status.expiresAt !== undefined) {
          if (status.expiresAt <= Date.now()) throw new Error("PREVIEW_SESSION_EXPIRED");
          lease.expiresAt = status.expiresAt;
          lease.idleSettings = status.idleSettings ?? lease.idleSettings;
        }
        let idle = status;
        if (idleStatusSupported) {
          try {
            idle = admitted(await request("amble.preview.idle-status"), ActiveSchema);
            active();
          } catch (error) {
            if (!(error instanceof Error) || error.message !== "PREVIEW_ACCESS_DENIED") throw error;
            // Older hosts do not recognize idle-status. The successful status
            // above still proves this lease, and the next poll repeats it.
            idleStatusSupported = false;
          }
        }
        return {
          state: idle.appRunning === false ? "stopped" : "ready",
          ...(idle.appRunning === false ? { code: "PREVIEW_APP_STOPPED" } : {}),
          idleDeadlineAt: idle.idleDeadlineAt ?? status.idleDeadlineAt,
          idleStopFailed: idle.idleStopFailed === true,
          idleSettings: lease.idleSettings,
        };
      },
      async keepRunning() {
        active();
        const reply = admitted(await request("amble.preview.keep-running"), ActiveSchema);
        active();
        return { idleDeadlineAt: reply.idleDeadlineAt ?? 0 };
      },
      async connect() {
        active();
        const channel = await ports.openChannel(authority.offer, signal);
        try {
          admitted(
            await ports.exchange(channel, {
              type: "amble.preview.connect",
              credential: authority.credential,
              token: lease.token,
              ...scope,
              flowControl: "credit-v1",
              receiveWindow: PREVIEW_CREDIT_WINDOW,
            }),
            z.object({
              ready: z.literal(true),
              flowControl: z.literal("credit-v1"),
              receiveWindow: z.literal(PREVIEW_CREDIT_WINDOW),
            }),
          );
          active();
          streams.add(channel);
          channel.closed(() => streams.delete(channel));
          return channel;
        } catch (error) {
          channel.close();
          throw error;
        }
      },
      async renderOpen(width: number, height: number, initialPath?: string) {
        active();
        if (renderedId) throw new Error("PREVIEW_ACCESS_DENIED");
        const channel = await ports.openChannel(authority.offer, signal);
        try {
          const opened = admitted(
            await ports.exchange(channel, {
              type: "amble.preview.render.open",
              credential: authority.credential,
              token: lease.token,
              ...scope,
              width,
              height,
              ...(initialPath ? { initialPath } : {}),
            }),
            RenderedPreviewOpenedSchema,
          );
          active();
          renderedId = opened.renderId;
          return opened;
        } finally {
          channel.close();
        }
      },
      async renderFrame(renderId: string) {
        active();
        if (renderId !== renderedId) throw new Error("PREVIEW_ACCESS_DENIED");
        if (frameBusy) throw new Error("PREVIEW_BUFFER_LIMIT");
        frameBusy = true;
        let channel: PreviewChannel | undefined;
        try {
          channel = frameChannel ?? (await ports.openChannel(authority.offer, signal));
          if (!frameChannel && options.persistentFrames) {
            frameChannel = channel;
            channel.closed(() => {
              if (frameChannel === channel) frameChannel = undefined;
              streams.delete(channel!);
            });
          }
          streams.add(channel);
          active();
          return await readRenderedFrame(
            channel,
            {
              type: "amble.preview.render.frame",
              credential: authority.credential,
              token: lease.token,
              ...scope,
              renderId,
              ...(options.persistentFrames ? { persistent: true } : {}),
            },
            renderId,
            options.persistentFrames === true,
          );
        } catch (error) {
          if (frameChannel === channel) frameChannel = undefined;
          channel?.close();
          throw error;
        } finally {
          frameBusy = false;
          if (!options.persistentFrames && channel) {
            streams.delete(channel);
            channel.close();
          }
        }
      },
      async renderVideo(renderId: string, sessionId: string) {
        active();
        if (renderId !== renderedId) throw new Error("PREVIEW_ACCESS_DENIED");
        const channel = await ports.openChannel(authority.offer, signal);
        try {
          const ack = admitted(
            await ports.exchange(channel, {
              type: "amble.preview.render.video",
              credential: authority.credential,
              token: lease.token,
              ...scope,
              renderId,
              sessionId,
            }),
            RenderedPreviewVideoAckSchema,
          );
          active();
          if (ack.renderId !== renderId) throw new Error("PREVIEW_ACCESS_DENIED");
        } finally {
          channel.close();
        }
      },
      async renderInput(renderId: string, event: RenderedPreviewInput) {
        active();
        if (renderId !== renderedId) throw new Error("PREVIEW_ACCESS_DENIED");
        const channel = await ports.openChannel(authority.offer, signal);
        try {
          const ack = admitted(
            await ports.exchange(channel, {
              type: "amble.preview.render.input",
              credential: authority.credential,
              token: lease.token,
              ...scope,
              renderId,
              event,
            }),
            RenderedPreviewInputAckSchema,
          );
          if (ack.renderId !== renderId) throw new Error("PREVIEW_ACCESS_DENIED");
        } finally {
          channel.close();
        }
      },
      async renderClose(renderId: string) {
        if (!renderedId || renderId !== renderedId) return;
        renderedId = undefined;
        const channel = await ports.openChannel(authority.offer, signal);
        try {
          const ack = admitted(
            await ports.exchange(channel, {
              type: "amble.preview.render.close",
              credential: authority.credential,
              token: lease.token,
              ...scope,
              renderId,
            }),
            RenderedPreviewClosedSchema,
          );
          if (ack.renderId !== renderId) throw new Error("PREVIEW_ACCESS_DENIED");
        } finally {
          channel.close();
        }
      },
      async close() {
        if (closed) return;
        closed = true;
        for (const stream of streams) stream.close();
        streams.clear();
        if (lease.expiresAt <= Date.now()) return;
        if (renderedId) {
          const id = renderedId;
          renderedId = undefined;
          const channel = await ports.openChannel(authority.offer).catch(() => null);
          if (channel) {
            await ports
              .exchange(channel, {
                type: "amble.preview.render.close",
                credential: authority.credential,
                token: lease.token,
                ...scope,
                renderId: id,
              })
              .catch(() => undefined);
            channel.close();
          }
        }
        await request("amble.preview.close").catch(() => undefined);
      },
    };
  };
  return {
    open: (
      authority: HostedPreviewAuthority,
      target: HostedPreviewTarget,
      signal?: AbortSignal,
      options: { persistentFrames?: boolean } = {},
    ) => open(authority, target, signal, options),
    openAppOnly: (
      authority: HostedPreviewAuthority,
      signal?: AbortSignal,
      options: { persistentFrames?: boolean } = {},
    ) => open(authority, undefined, signal, options),
  };
}

export type HostedPreviewSession = Awaited<
  ReturnType<ReturnType<typeof createHostedPreviewTransport>["open"]>
>;
