import { randomBytes } from "node:crypto";
import {
  NativeVideoRequestSchema,
  type NativeVideoRequest,
} from "@amble/protocol/native-preview-video";
import {
  NativePreviewViewportSchema,
  type NativePreviewBinding,
} from "@amble/protocol/native-preview";
import type {
  PreviewRtcSessions,
  NativePreviewLease,
  PreviewSocket,
} from "../../mobile-viewer/client-preview/index.js";
import type { NativeEncodedVideoSource, NativePreviewVideoChannelAdapter } from "./channel.js";
import type { NativeInteractionFrame } from "./interaction.js";
import { createNativePreviewFramePump } from "./frame-pump.js";
import type { AndroidVideoAccessUnit } from "./android-video.js";

export interface NativeMediaEngine {
  open(input: {
    sourceId: string;
    sessionId: string;
    width: number;
    height: number;
    signal: AbortSignal;
  }): Promise<{
    frame(frame: NativeInteractionFrame, signal: AbortSignal): Promise<void>;
    unit?(unit: AndroidVideoAccessUnit, signal: AbortSignal): Promise<void>;
    close(): Promise<void>;
  }>;
}
interface Owner {
  principalId: string;
  /** Canonical host-authenticated identity, never supplied by the viewer. */
  accountingPrincipalId?: string;
  socket: PreviewSocket;
  lease: NativePreviewLease;
  /** Must recheck the host's original native grant and current socket ownership. */
  authorized(): boolean;
}
interface Record {
  owner: Owner;
  rtcId?: string;
  transport?: "relay";
  releaseClient?: () => void;
  controller: AbortController;
  source?: Awaited<ReturnType<NativeMediaEngine["open"]>>;
  pump?: ReturnType<typeof createNativePreviewFramePump>;
  encoded?: NativeEncodedVideoSource;
  captureLease?: NativePreviewLease;
  release?: Promise<void>;
  abort?: () => void;
}
export function sameNativeBinding(a: NativePreviewBinding, b: NativePreviewBinding): boolean {
  return (
    [
      "projectId",
      "workspaceId",
      "targetId",
      "deviceId",
      "sessionId",
      "grantId",
      "generation",
      "grant",
    ] as const
  ).every((key) => a[key] === b[key]);
}

/** Distinct native media admission. Never resolves or opens a web preview lease.
 * It owns a second native capture lease; closing video leaves PNG/input usable.
 */
export class NativeMediaSessions {
  private live = new Map<NativePreviewLease, Record>();
  private closed = false;
  constructor(
    private readonly deps: {
      adapter: NativePreviewVideoChannelAdapter;
      rtc: Pick<
        PreviewRtcSessions,
        "open" | "viewerSignal" | "closeForViewer" | "mayBindNativeVideo"
      >;
      engine: NativeMediaEngine;
      /** Disabled until the complete desktop/browser transport is qualified. */
      enabled(): boolean;
      relayAllowed?(): boolean;
      getTurnServers?(): Promise<unknown>;
      reserveRelayClient?(principalId: string): () => void;
    },
  ) {}
  private allowed(owner: Owner): boolean {
    try {
      owner.lease.assertAuthorized("frame");
      return !this.closed && !owner.lease.signal.aborted && owner.authorized();
    } catch {
      return false;
    }
  }
  async request(owner: Owner, raw: unknown): Promise<string[] | null> {
    // Host already bounds bytes and authenticates before invoking this seam.
    if (!this.allowed(owner)) throw new Error("PREVIEW_ACCESS_DENIED");
    const parsed = NativeVideoRequestSchema.safeParse(raw);
    if (!parsed.success) return null;
    const request = parsed.data;
    if (!sameNativeBinding(owner.lease, request.binding)) throw new Error("PREVIEW_ACCESS_DENIED");
    if (request.type === "amble.native.video.open") return this.open(owner, request);
    const record = this.live.get(owner.lease);
    if (
      !record ||
      record.owner.principalId !== owner.principalId ||
      record.owner.socket !== owner.socket ||
      record.rtcId !== request.sessionId ||
      !this.allowed(owner)
    )
      throw new Error("PREVIEW_ACCESS_DENIED");
    if (request.type === "amble.native.video.close") {
      await this.release(record);
      return [
        JSON.stringify({
          type: "amble.native.video.closed",
          requestId: request.requestId,
          sessionId: request.sessionId,
        }),
      ];
    }
    const accepted = await this.deps.rtc.viewerSignal(
      owner.principalId,
      owner.socket,
      request.sessionId,
      request.signal,
    );
    return [
      JSON.stringify({
        type: "amble.native.video.signal.ack",
        requestId: request.requestId,
        accepted,
      }),
    ];
  }
  private async open(
    owner: Owner,
    request: Extract<NativeVideoRequest, { type: "amble.native.video.open" }>,
  ): Promise<string[]> {
    if (!this.deps.enabled() || this.closed || this.live.size >= 8 || this.live.has(owner.lease))
      return [
        JSON.stringify({
          type: "amble.native.video.opened",
          requestId: request.requestId,
          status: "denied",
          code: "PREVIEW_ACCESS_UNAVAILABLE",
        }),
      ];
    if (
      !NativePreviewViewportSchema.safeParse(owner.lease.viewport).success ||
      owner.lease.viewport.width * owner.lease.viewport.height > 4_000_000
    )
      return [
        JSON.stringify({
          type: "amble.native.video.opened",
          requestId: request.requestId,
          status: "denied",
          code: "PREVIEW_ACCESS_UNAVAILABLE",
        }),
      ];
    if (
      request.transport &&
      (!this.deps.relayAllowed?.() ||
        !this.deps.getTurnServers ||
        !this.deps.reserveRelayClient ||
        !owner.accountingPrincipalId)
    )
      return [
        JSON.stringify({
          type: "amble.native.video.opened",
          requestId: request.requestId,
          status: "denied",
          code: "PREVIEW_ACCESS_DENIED",
        }),
      ];
    const record: Record = {
      owner,
      transport: request.transport,
      controller: new AbortController(),
    };
    this.live.set(owner.lease, record);
    const abort = () => {
      void this.release(record).catch(() => {
        return undefined;
      });
    };
    record.abort = abort;
    owner.lease.signal.addEventListener("abort", abort, { once: true });
    const target = {
      workspaceId: owner.lease.workspaceId,
      scriptName: `native-${owner.lease.targetId}`,
    };
    const authorized = async () =>
      this.live.get(owner.lease) === record &&
      !record.controller.signal.aborted &&
      this.allowed(owner) &&
      (!record.transport || this.deps.relayAllowed?.() === true);
    let captureLease: NativePreviewLease | undefined;
    const pendingSignals: import("@amble/protocol/preview-rtc").PreviewRtcSignal[] = [];
    try {
      if (request.transport)
        record.releaseClient = this.deps.reserveRelayClient!(owner.accountingPrincipalId!);
      const result = await this.deps.rtc.open({
        ...(request.transport
          ? {
              transport: request.transport,
              relayAllowed: () => this.deps.relayAllowed?.() === true,
              getTurnServers: this.deps.getTurnServers,
            }
          : {}),
        principalId: owner.principalId,
        ownerSource: owner.socket,
        target,
        nativeBinding: request.binding,
        authorized,
        deliver: (signal) => {
          if (!record.rtcId) {
            if (pendingSignals.length < 32) pendingSignals.push(signal);
            else abort();
            return;
          }
          if (this.allowed(owner) && (!record.transport || this.deps.relayAllowed?.() === true))
            void Promise.resolve(
              owner.socket.send(
                JSON.stringify({
                  type: "amble.native.video.signal",
                  binding: request.binding,
                  sessionId: record.rtcId,
                  signal,
                }),
              ),
            ).catch(abort);
        },
        ended: abort,
      });
      if (result.status !== "opened") throw new Error("PREVIEW_ACCESS_UNAVAILABLE");
      record.rtcId = result.sessionId;
      if (
        result.transport !== request.transport ||
        (request.transport ? !result.iceServers?.length : result.iceServers !== undefined)
      )
        throw new Error("PREVIEW_ACCESS_UNAVAILABLE");
      for (const signal of pendingSignals) {
        if (!(await authorized())) throw new Error("PREVIEW_ACCESS_DENIED");
        await owner.socket.send(
          JSON.stringify({
            type: "amble.native.video.signal",
            binding: request.binding,
            sessionId: result.sessionId,
            signal,
          }),
        );
      }
      if (
        !(await authorized()) ||
        !(await this.deps.rtc.mayBindNativeVideo({
          principalId: owner.principalId,
          ownerSource: owner.socket,
          sessionId: result.sessionId,
          binding: request.binding,
        }))
      )
        throw new Error("PREVIEW_ACCESS_DENIED");
      captureLease = await this.deps.adapter.open({
        principalId: owner.principalId,
        target,
        targetId: owner.lease.targetId,
        grant: owner.lease.grant,
        transport: "local",
        signal: record.controller.signal,
        version: 2,
      });
      // The dedicated capture lease has its own session ID but must resolve the
      // same live native grant, device, project, target and generation.
      if (!sameNativeBinding({ ...captureLease, sessionId: owner.lease.sessionId }, owner.lease))
        throw new Error("PREVIEW_ACCESS_DENIED");
      record.source = await this.deps.engine.open({
        sourceId: randomBytes(24).toString("base64url"),
        sessionId: result.sessionId,
        ...owner.lease.viewport,
        signal: record.controller.signal,
      });
      if (!(await authorized())) {
        await record.source.close();
        record.source = undefined;
        throw new Error("PREVIEW_ACCESS_DENIED");
      }
      const encoded =
        record.source.unit && this.deps.adapter.startEncodedVideo
          ? await this.deps.adapter.startEncodedVideo({
              lease: captureLease,
              signal: record.controller.signal,
              deliver: async (unit, signal) => {
                if (!(await authorized())) throw new Error("PREVIEW_ACCESS_DENIED");
                await record.source!.unit!(unit, signal);
                if (!(await authorized())) throw new Error("PREVIEW_ACCESS_DENIED");
              },
            })
          : null;
      if (encoded) {
        record.encoded = encoded;
        record.captureLease = captureLease;
        captureLease = undefined;
        void encoded.done
          .catch(() => {
            return undefined;
          })
          .finally(abort);
      } else {
        record.pump = createNativePreviewFramePump({
          adapter: this.deps.adapter,
          lease: captureLease,
          deliver: async (frame, signal) => {
            if (!(await authorized())) throw new Error("PREVIEW_ACCESS_DENIED");
            await record.source!.frame(frame, signal);
            if (!(await authorized())) throw new Error("PREVIEW_ACCESS_DENIED");
          },
        });
        captureLease = undefined;
        void record.pump.done
          .catch(() => {
            return undefined;
          })
          .finally(abort);
      }
      return [
        JSON.stringify({
          type: "amble.native.video.opened",
          requestId: request.requestId,
          status: "opened",
          version: 1,
          binding: request.binding,
          sessionId: result.sessionId,
          ...(result.transport
            ? { transport: result.transport, iceServers: result.iceServers }
            : {}),
        }),
      ];
    } catch {
      if (record.rtcId) this.deps.rtc.closeForViewer(owner.principalId, owner.socket, record.rtcId);
      captureLease?.close();
      await this.release(record);
      return [
        JSON.stringify({
          type: "amble.native.video.opened",
          requestId: request.requestId,
          status: "denied",
          code: "PREVIEW_ACCESS_UNAVAILABLE",
        }),
      ];
    }
  }
  private release(record: Record): Promise<void> {
    if (record.release) return record.release;
    // Assign before callbacks: closing RTC invokes its ended handler synchronously.
    record.release = (async () => {
      await Promise.resolve();
      record.controller.abort();
      if (record.abort) record.owner.lease.signal.removeEventListener("abort", record.abort);
      if (this.live.get(record.owner.lease) === record) this.live.delete(record.owner.lease);
      record.pump?.stop();
      record.encoded?.stop();
      record.captureLease?.close();
      if (record.rtcId) {
        this.deps.rtc.closeForViewer(record.owner.principalId, record.owner.socket, record.rtcId);
        if (this.allowed(record.owner)) {
          try {
            await record.owner.socket.send(
              JSON.stringify({
                type: "amble.native.video.ended",
                binding: this.bindingOf(record.owner.lease),
                sessionId: record.rtcId,
              }),
            );
          } catch {
            /* Socket loss must not skip source cleanup. */
          }
        }
      }
      await record.pump?.done.catch(() => void 0);
      await record.encoded?.done.catch(() => void 0);
      try {
        await record.source?.close();
      } finally {
        record.releaseClient?.();
        record.releaseClient = undefined;
      }
      return void 0;
    })();
    return record.release;
  }
  private bindingOf(lease: NativePreviewLease): NativePreviewBinding {
    const { projectId, workspaceId, targetId, deviceId, sessionId, grantId, generation, grant } =
      lease;
    return { projectId, workspaceId, targetId, deviceId, sessionId, grantId, generation, grant };
  }
  async closeAll(): Promise<void> {
    this.closed = true;
    await Promise.all([...this.live.values()].map((record) => this.release(record)));
  }
}
