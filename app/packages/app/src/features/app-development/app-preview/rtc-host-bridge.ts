import type { SessionOutboundMessage } from "@getpaseo/protocol/messages";
import {
  PreviewRtcEngineDaemonMessageSchema,
  PreviewRtcEngineHostMessageSchema,
  type PreviewRtcEngineDaemonMessage,
  type PreviewRtcEngineHostMessage,
} from "@getpaseo/protocol/preview-rtc";
import {
  RenderedPreviewEngineDaemonMessageSchema,
  RenderedPreviewEngineHostMessageSchema,
  type RenderedPreviewEngineDaemonMessage,
  type RenderedPreviewEngineHostMessage,
} from "@getpaseo/protocol/rendered-preview";

import {
  NativeVideoEngineDaemonMessageSchema,
  NativeVideoEngineResponseSchema,
  type NativeVideoEngineDaemonMessage,
  type NativeVideoEngineHostMessage,
} from "@getpaseo/protocol/native-preview-video";

export interface PreviewRtcDaemonClient {
  getLastServerInfoMessage?(): {
    features?: { previewAuthentication?: boolean; previewRenderedIde?: boolean };
  } | null;
  readonly isConnected: boolean;
  sendPreviewRtcEngineMessage(
    message:
      | PreviewRtcEngineHostMessage
      | RenderedPreviewEngineHostMessage
      | NativeVideoEngineHostMessage,
  ): void;
  subscribeRawMessages(handler: (message: SessionOutboundMessage) => void): () => void;
}

export interface DesktopPreviewRtcBridge {
  start(input: { serverId: string }): Promise<unknown>;
  forward(
    message:
      | PreviewRtcEngineDaemonMessage
      | RenderedPreviewEngineDaemonMessage
      | NativeVideoEngineDaemonMessage,
  ): Promise<unknown>;
  stop(): Promise<unknown>;
  status?: () => Promise<{ active: boolean; previewAuthentication?: true; ideEngine?: true }>;
  onMessage(handler: (message: unknown) => void): Promise<() => void> | (() => void);
}

export interface StartPreviewRtcHostBridgeInput {
  serverId: string;
  client: PreviewRtcDaemonClient;
  host: DesktopPreviewRtcBridge;
  /** Test seam; production probes the Electron owner every ten seconds. */
  livenessIntervalMs?: number;
  /** Notify the reporter when the Electron owner disappears while the effect remains mounted. */
  onStopped?: () => void;
}

/**
 * Relays only the preview engine grammar between the authenticated local daemon
 * session and trusted Electron main. The daemon, not this renderer, decides who
 * may open a project preview and binds each data channel to PrivatePreviewHost.
 */
export async function startPreviewRtcHostBridge({
  serverId,
  client,
  host,
  livenessIntervalMs = 10_000,
  onStopped,
}: StartPreviewRtcHostBridgeInput): Promise<{ stop(): Promise<void> }> {
  if (!serverId || !client.isConnected || typeof host.onMessage !== "function")
    throw new Error("PREVIEW_RTC_LOCAL_OWNER_REQUIRED");

  let stopped = false;
  let ready = false;
  let registered = false;
  let registrationResolve: ((value: boolean) => void) | null = null;
  let registrationTimer: ReturnType<typeof setTimeout> | null = null;
  const registration = new Promise<boolean>((resolve) => {
    registrationResolve = resolve;
  });
  const requestId = `preview-rtc-register-${Date.now()}-${Math.random()}`;
  const offHostSubscription = host.onMessage((raw) => {
    if (stopped || !client.isConnected) return;
    const parsed = PreviewRtcEngineHostMessageSchema.safeParse(raw);
    const rendered = RenderedPreviewEngineHostMessageSchema.safeParse(raw);
    const native = NativeVideoEngineResponseSchema.safeParse(raw);
    if (!parsed.success && !rendered.success && !native.success) return;
    try {
      const message = parsed.data ?? rendered.data ?? native.data!;
      client.sendPreviewRtcEngineMessage(message);
    } catch {
      void stop();
    }
  });
  const offHost = () => {
    if (typeof offHostSubscription === "function") offHostSubscription();
    else void offHostSubscription.then((release) => release()).catch(() => undefined);
  };
  const offClient = client.subscribeRawMessages((raw) => {
    if (stopped) return;
    const parsed = PreviewRtcEngineDaemonMessageSchema.safeParse(raw);
    const rendered = RenderedPreviewEngineDaemonMessageSchema.safeParse(raw);
    const native = NativeVideoEngineDaemonMessageSchema.safeParse(raw);
    if (!parsed.success && !rendered.success && !native.success) return;
    const message = parsed.success ? parsed.data : (rendered.data ?? native.data!);
    if (message.type === "preview.rtc.engine.register.response") {
      if (message.payload.requestId === requestId) {
        registered = message.payload.registered;
        registrationResolve?.(registered);
        registrationResolve = null;
      }
      return;
    }
    if (!registered) return;
    if (message.type === "preview.rtc.engine.open.request")
      console.info("[PreviewRtc] engine open received by renderer");
    void host
      .forward(message)
      .then((result) => {
        if (message.type === "preview.rtc.engine.open.request")
          console.info("[PreviewRtc] engine open forwarded to Electron", {
            accepted: Boolean(
              result && typeof result === "object" && (result as { ok?: unknown }).ok === true,
            ),
          });
        if (
          stopped ||
          !result ||
          typeof result !== "object" ||
          (result as { ok?: unknown }).ok !== false
        )
          return undefined;
        if (native.success && native.data.type !== "preview.native.engine.close") {
          client.sendPreviewRtcEngineMessage({
            type: "preview.native.engine.response",
            payload: {
              requestId: native.data.requestId,
              sourceId: native.data.sourceId,
              ok: false,
            },
          });
        }
        if (rendered.success && rendered.data.type !== "preview.render.engine.close") {
          client.sendPreviewRtcEngineMessage({
            type: "preview.render.engine.result",
            payload: {
              requestId: rendered.data.requestId,
              renderId: rendered.data.renderId,
              ok: false,
            },
          });
        }
        return undefined;
      })
      .catch(() => {
        void stop();
      });
  });
  let healthTimer: ReturnType<typeof setInterval> | null = null;
  let checking = false;
  const stop = async () => {
    if (stopped) return;
    stopped = true;
    if (registrationTimer) clearTimeout(registrationTimer);
    if (healthTimer) clearInterval(healthTimer);
    if (registered && client.isConnected) {
      try {
        client.sendPreviewRtcEngineMessage({
          type: "preview.rtc.engine.unregister.request",
          requestId,
        });
      } catch {
        /* The daemon connection already ended. */
      }
    }
    registrationResolve?.(false);
    registrationResolve = null;
    offClient();
    offHost();
    await host.stop().catch(() => undefined);
    if (ready) {
      try {
        onStopped?.();
      } catch {
        /* A reporter callback cannot keep the owner alive. */
      }
    }
  };
  try {
    await host.start({ serverId });
    if (stopped) throw new Error("PREVIEW_RTC_HOST_STOPPED");
    const authentication =
      client.getLastServerInfoMessage?.()?.features?.previewAuthentication === true &&
      (await host.status?.())?.previewAuthentication === true;
    if (stopped) throw new Error("PREVIEW_RTC_HOST_STOPPED");
    // An older running daemon rejects the unknown field, so send it only after the
    // daemon advertises the capability.
    const ideEngine =
      client.getLastServerInfoMessage?.()?.features?.previewRenderedIde === true &&
      (await host.status?.())?.ideEngine === true;
    if (stopped) throw new Error("PREVIEW_RTC_HOST_STOPPED");
    client.sendPreviewRtcEngineMessage({
      type: "preview.rtc.engine.register.request",
      requestId,
      ...(authentication ? { previewAuthentication: true as const } : {}),
      ...(ideEngine ? { ideEngine: true as const } : {}),
    });
    registrationTimer = setTimeout(() => registrationResolve?.(false), 5_000);
    if (!(await registration)) throw new Error("PREVIEW_RTC_ENGINE_REGISTRATION_FAILED");
    clearTimeout(registrationTimer);
    registrationTimer = null;
    if (host.status)
      healthTimer = setInterval(() => {
        if (stopped || checking) return;
        if (!client.isConnected) {
          void stop();
          return;
        }
        checking = true;
        void host.status!()
          .then((status) => {
            if (!status.active) void stop();
            return undefined;
          })
          .catch(() => {
            void stop();
          })
          .finally(() => {
            checking = false;
          });
      }, livenessIntervalMs);
    ready = true;
    return { stop };
  } catch (error) {
    await stop();
    throw error;
  }
}
