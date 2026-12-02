import { ipcMain, type WebContents } from "electron";
import log from "electron-log/main";
import {
  PreviewRtcEngineDaemonMessageSchema,
  type PreviewRtcEngineHostMessage,
} from "@getpaseo/protocol/preview-rtc";
import {
  NativeVideoEngineDaemonMessageSchema,
  type NativeVideoEngineHostMessage,
} from "@getpaseo/protocol/native-preview-video";
import { resolveRtcLocalServerId } from "./local-channel.js";
import { DesktopPreviewRtcEngine } from "./rtc-engine.js";
import { openRenderedBrowser, type RenderedBrowser } from "./rendered-browser.js";
import { getRemoteIdeHost, type RemoteIdeHost } from "../../app-development/vscodium/index.js";
import {
  RenderedPreviewEngineDaemonMessageSchema,
  type RenderedPreviewEngineHostMessage,
  type RenderedPreviewEngineDaemonMessage,
} from "@getpaseo/protocol/rendered-preview";
import type { PreviewAuthCapturedIntent } from "@getpaseo/protocol/preview-authentication";

export const PREVIEW_RTC_HOST_EVENT = "preview-rtc-host-message";
export const PREVIEW_RTC_START_COMMAND = "lyre:preview-rtc:start";
export const PREVIEW_RTC_FORWARD_COMMAND = "lyre:preview-rtc:forward";
export const PREVIEW_RTC_STOP_COMMAND = "lyre:preview-rtc:stop";
export const PREVIEW_RTC_STATUS_COMMAND = "lyre:preview-rtc:status";

export interface RegisterPreviewRtcIpcOptions {
  isTrustedRequest(event: Electron.IpcMainInvokeEvent): boolean;
  engine?: DesktopPreviewRtcEngine;
  resolveLocalServerId?: () => Promise<string | null>;
  /** Test seam; production reads the VSCodium feature's registered host. */
  remoteIde?: () => RemoteIdeHost | null;
}

/** Electron main owns only the no-capture peer; daemon session authority stays in the renderer. */
export function registerPreviewRtcIpc(options: RegisterPreviewRtcIpcOptions): () => Promise<void> {
  const engine = options.engine ?? new DesktopPreviewRtcEngine();
  const resolveLocalServerId = options.resolveLocalServerId ?? resolveRtcLocalServerId;
  const remoteIde = options.remoteIde ?? getRemoteIdeHost;
  let owner: WebContents | null = null;
  let serverId: string | null = null;
  let epoch = 0;
  const rendered = new Map<
    string,
    { controller: AbortController; browser: RenderedBrowser; releaseIde?: () => void }
  >();
  const openingRendered = new Map<string, AbortController>();
  interface AuthDelivery {
    renderId: string;
    controller: AbortController;
    epoch: number;
    timer: ReturnType<typeof setTimeout>;
  }
  const authDeliveries = new Map<string, AuthDelivery>();

  const trusted = (event: Electron.IpcMainInvokeEvent) => {
    if (!options.isTrustedRequest(event)) throw new Error("PREVIEW_RTC_UNTRUSTED_SENDER");
  };
  const stop = () => {
    epoch++;
    owner = null;
    serverId = null;
    engine.stopAll();
    for (const delivery of authDeliveries.values()) {
      clearTimeout(delivery.timer);
      delivery.controller.abort();
    }
    authDeliveries.clear();
    for (const controller of openingRendered.values()) controller.abort();
    openingRendered.clear();
    for (const entry of rendered.values()) {
      entry.controller.abort();
      engine.unbindVideo?.(entry.browser);
      void entry.browser.close();
      entry.releaseIde?.();
    }
    rendered.clear();
  };

  const openRendered = async (
    message: Extract<
      RenderedPreviewEngineDaemonMessage,
      { type: "preview.render.engine.open.request" }
    >,
    ownsForwarding: () => boolean,
    result: (ok: boolean, jpegBase64?: string) => boolean,
  ): Promise<{ ok: boolean }> => {
    if (
      rendered.size + openingRendered.size >= 16 ||
      rendered.has(message.renderId) ||
      openingRendered.has(message.renderId)
    ) {
      result(false);
      return { ok: false };
    }
    const controller = new AbortController();
    openingRendered.set(message.renderId, controller);
    // A port that belongs to the Amble-run IDE carries its connection cookie from
    // Electron main; the daemon and the viewer never see it.
    const ide = remoteIde();
    const ideCookie = ide?.cookieFor(message.port) ?? null;
    let releaseIde: (() => void) | undefined = ideCookie ? ide?.retain() : undefined;
    try {
      const browser = await openRenderedBrowser({
        port: message.port,
        width: message.width,
        height: message.height,
        signal: controller.signal,
        ...(message.initialPath ? { initialPath: message.initialPath } : {}),
        ...(ideCookie ? { engineCookie: { name: ideCookie.name, value: ideCookie.value } } : {}),
      });
      if (
        !ownsForwarding() ||
        controller.signal.aborted ||
        openingRendered.get(message.renderId) !== controller
      ) {
        await browser.close();
        result(false);
        return { ok: false };
      }
      openingRendered.delete(message.renderId);
      rendered.set(message.renderId, { controller, browser, releaseIde });
      releaseIde = undefined;
      result(true);
      return { ok: true };
    } catch {
      result(false);
      return { ok: false };
    } finally {
      releaseIde?.();
      if (openingRendered.get(message.renderId) === controller)
        openingRendered.delete(message.renderId);
    }
  };

  const openIde = async (
    message: Extract<
      RenderedPreviewEngineDaemonMessage,
      { type: "preview.render.engine.ide.request" }
    >,
    ownsForwarding: () => boolean,
    sendOwned: (message: RenderedPreviewEngineHostMessage) => boolean,
  ): Promise<{ ok: boolean }> => {
    let ide: Awaited<ReturnType<RemoteIdeHost["open"]>> | undefined;
    try {
      ide = await remoteIde()?.open(message.folder);
    } catch {
      ide = undefined;
    }
    if (!ownsForwarding()) return { ok: false };
    sendOwned({
      type: "preview.render.engine.result",
      payload: {
        requestId: message.requestId,
        renderId: message.renderId,
        ok: ide !== undefined,
        ...(ide ? { ide: { port: ide.port, runtimeId: ide.runtimeId, path: ide.path } } : {}),
      },
    });
    return { ok: ide !== undefined };
  };

  const closeRendered = async (renderId: string) => {
    openingRendered.get(renderId)?.abort();
    openingRendered.delete(renderId);
    const entry = rendered.get(renderId);
    rendered.delete(renderId);
    entry?.controller.abort();
    if (entry) {
      engine.unbindVideo?.(entry.browser);
      await entry.browser.close();
      entry.releaseIde?.();
    }
  };
  const forwardRendered = async (
    message: RenderedPreviewEngineDaemonMessage,
    ownsForwarding: () => boolean,
    sendOwned: (message: PreviewRtcEngineHostMessage | RenderedPreviewEngineHostMessage) => boolean,
    staged?: AuthDelivery,
  ): Promise<{ ok: boolean }> => {
    if (message.type === "preview.render.engine.auth.abort") {
      const delivery = authDeliveries.get(message.requestId);
      if (delivery?.renderId === message.renderId && delivery.epoch === epoch)
        delivery.controller.abort();
      return { ok: true };
    }
    if (message.type === "preview.render.engine.close") {
      await closeRendered(message.renderId);
      return { ok: true };
    }
    const result = (
      ok: boolean,
      jpegBase64?: string,
      authIntent?: PreviewAuthCapturedIntent | null,
    ) =>
      sendOwned({
        type: "preview.render.engine.result",
        payload: {
          requestId: message.requestId,
          renderId: message.renderId,
          ok,
          ...(jpegBase64 ? { jpegBase64 } : {}),
          ...(authIntent !== undefined ? { authIntent } : {}),
        },
      });
    if (message.type === "preview.render.engine.open.request")
      return openRendered(message, ownsForwarding, result);
    if (message.type === "preview.render.engine.ide.request")
      return openIde(message, ownsForwarding, sendOwned);
    const entry = rendered.get(message.renderId);
    if (!entry) {
      result(false);
      return { ok: false };
    }
    const entryIsCurrent = () =>
      ownsForwarding() &&
      !entry.controller.signal.aborted &&
      rendered.get(message.renderId) === entry;
    try {
      if (
        message.type === "preview.render.engine.auth.status.request" ||
        message.type === "preview.render.engine.auth.complete.request"
      ) {
        return await forwardRenderedAuthentication(message, entry, ownsForwarding, result, staged);
      }
      if (message.type === "preview.render.engine.video.request") {
        const ok = entryIsCurrent() && engine.bindVideo(message.sessionId, entry.browser);
        result(ok);
        return { ok };
      }
      if (message.type === "preview.render.engine.frame.request") {
        const bytes = await entry.browser.capture();
        if (!entryIsCurrent()) return { ok: false };
        result(true, Buffer.from(bytes).toString("base64"));
      } else {
        await entry.browser.input(message.event);
        if (!entryIsCurrent()) return { ok: false };
        result(true);
      }
      return { ok: true };
    } catch {
      // A cancelled request has already retired at the host. Acknowledge transport
      // without emitting a late engine result (or triggering the renderer fallback).
      if (staged?.controller.signal.aborted) return { ok: true };
      result(false);
      return { ok: false };
    }
  };

  type SendOwned = (
    message:
      | PreviewRtcEngineHostMessage
      | RenderedPreviewEngineHostMessage
      | NativeVideoEngineHostMessage,
  ) => boolean;
  const forwardNative = async (
    message: ReturnType<typeof NativeVideoEngineDaemonMessageSchema.parse>,
    ownsForwarding: () => boolean,
    sendOwned: SendOwned,
  ): Promise<{ ok: boolean }> => {
    if (message.type === "preview.native.engine.close") {
      engine.closeNativeVideo(message.sourceId);
      return { ok: true };
    }
    let ok = false;
    try {
      if (message.type === "preview.native.engine.bind.request")
        ok = engine.bindNativeVideo(message);
      else if (message.type === "preview.native.engine.unit.request")
        ok = await engine.nativeVideoUnit(message);
      else ok = await engine.nativeVideoFrame(message);
    } catch {
      ok = false;
    }
    if (!ownsForwarding()) {
      engine.closeNativeVideo(message.sourceId);
      return { ok: false };
    }
    sendOwned({
      type: "preview.native.engine.response",
      payload: { requestId: message.requestId, sourceId: message.sourceId, ok },
    });
    return { ok };
  };
  const forwardRtc = async (
    message: ReturnType<typeof PreviewRtcEngineDaemonMessageSchema.parse>,
    ownsForwarding: () => boolean,
    sendOwned: SendOwned,
  ): Promise<{ ok: boolean }> => {
    if (message.type === "preview.rtc.engine.open.request") {
      log.info("[PreviewRtc] engine open received by Electron");
      if (message.hostIdentity.serverId !== serverId || message.requestId !== message.sessionId) {
        log.warn("[PreviewRtc] engine open rejected by Electron identity check");
        return { ok: false };
      }
      const signals: Array<
        Extract<PreviewRtcEngineHostMessage, { type: "preview.rtc.engine.signal" }>
      > = [];
      let opening = true;
      const ready = await engine.open(
        message,
        (signal) => {
          if (signal.kind === "offer") log.info("[PreviewRtc] Electron offer created");
          const outgoing = {
            type: "preview.rtc.engine.signal" as const,
            payload: { sessionId: message.sessionId, signal },
          };
          if (opening) {
            if (signals.length < 32) signals.push(outgoing);
          } else sendOwned(outgoing);
        },
        () =>
          sendOwned({
            type: "preview.rtc.engine.ended",
            payload: { sessionId: message.sessionId },
          }),
      );
      log.info("[PreviewRtc] Electron peer load finished", { ready });
      if (!ownsForwarding()) {
        engine.stop(message.sessionId);
        log.warn("[PreviewRtc] engine open owner changed before response");
        return { ok: false };
      }
      sendOwned({
        type: "preview.rtc.engine.open.response",
        payload: { requestId: message.requestId, sessionId: message.sessionId, ready },
      });
      log.info("[PreviewRtc] engine open response sent", { ready });
      opening = false;
      if (ready) for (const signal of signals) sendOwned(signal);
      return { ok: ready };
    }
    if (message.type === "preview.rtc.engine.signal") {
      if (message.payload.signal.kind === "answer")
        log.info("[PreviewRtc] Electron answer received");
      return { ok: engine.signal(message.payload.sessionId, message.payload.signal) };
    }
    if (message.type === "preview.rtc.engine.stop") {
      engine.stop(message.payload.sessionId);
      return { ok: true };
    }
    return { ok: false };
  };
  const forwardRenderedAuthentication = async (
    message: Extract<
      RenderedPreviewEngineDaemonMessage,
      {
        type:
          | "preview.render.engine.auth.status.request"
          | "preview.render.engine.auth.complete.request";
      }
    >,
    entry: { controller: AbortController; browser: RenderedBrowser },
    ownsForwarding: () => boolean,
    result: (
      ok: boolean,
      jpegBase64?: string,
      authIntent?: PreviewAuthCapturedIntent | null,
    ) => boolean,
    staged?: AuthDelivery,
  ): Promise<{ ok: boolean }> => {
    if (!entry.browser.authenticationIntent || !entry.browser.completeAuthentication)
      throw new Error("PREVIEW_ACCESS_UNAVAILABLE");
    let intent: PreviewAuthCapturedIntent | null | undefined;
    if (message.type === "preview.render.engine.auth.status.request") {
      intent = await entry.browser.authenticationIntent();
    } else {
      const delivery = staged;
      if (
        !delivery ||
        delivery.controller.signal.aborted ||
        authDeliveries.get(message.requestId) !== delivery
      )
        return { ok: true };
      const assertCurrent = () => {
        if (
          !ownsForwarding() ||
          entry.controller.signal.aborted ||
          rendered.get(message.renderId) !== entry ||
          delivery.controller.signal.aborted ||
          authDeliveries.get(message.requestId) !== delivery
        )
          throw new Error("PREVIEW_AUTH_CHANGED");
        if (Date.now() >= message.signal.deadline.expiresAt)
          throw new Error("PREVIEW_AUTH_EXPIRED");
      };
      assertCurrent();
      await entry.browser.completeAuthentication(message.signal, { assertCurrent });
    }
    if (
      !ownsForwarding() ||
      entry.controller.signal.aborted ||
      rendered.get(message.renderId) !== entry
    )
      return { ok: false };
    result(true, undefined, intent);
    return { ok: true };
  };
  ipcMain.handle(PREVIEW_RTC_START_COMMAND, async (event, raw: unknown) => {
    trusted(event);
    if (
      !raw ||
      typeof raw !== "object" ||
      Object.keys(raw).length !== 1 ||
      typeof (raw as { serverId?: unknown }).serverId !== "string"
    )
      throw new Error("PREVIEW_RTC_LOCAL_OWNER_REQUIRED");
    const requested = (raw as { serverId: string }).serverId;
    const actual = await resolveLocalServerId();
    if (!actual || requested !== actual) throw new Error("PREVIEW_RTC_LOCAL_OWNER_REQUIRED");
    if (owner === event.sender && serverId === actual) return { ok: true };
    if (owner) stop();
    owner = event.sender;
    serverId = actual;
    const ownedEpoch = ++epoch;
    owner.once("destroyed", () => {
      if (epoch === ownedEpoch) stop();
    });
    owner.on("did-start-navigation", (_event, _url, sameDocument, mainFrame) => {
      if (mainFrame && !sameDocument && epoch === ownedEpoch) stop();
    });
    return { ok: true };
  });

  ipcMain.handle(PREVIEW_RTC_FORWARD_COMMAND, async (event, raw: unknown) => {
    trusted(event);
    if (!owner || event.sender !== owner || !serverId) return { ok: false };
    const forwardingEpoch = epoch;
    // Stage only bounded auth completion after authenticating the exact current
    // owner, before any async identity lookup can reorder cancellation.
    const candidate = RenderedPreviewEngineDaemonMessageSchema.safeParse(raw);
    let staged: AuthDelivery | undefined;
    if (
      candidate.success &&
      candidate.data.type === "preview.render.engine.auth.complete.request"
    ) {
      const message = candidate.data;
      if (authDeliveries.size >= 128 || authDeliveries.has(message.requestId)) return { ok: false };
      const controller = new AbortController();
      staged = {
        renderId: message.renderId,
        controller,
        epoch: forwardingEpoch,
        timer: setTimeout(
          () => {
            controller.abort();
            if (authDeliveries.get(message.requestId) === staged)
              authDeliveries.delete(message.requestId);
          },
          Math.max(0, Math.min(8000, message.signal.deadline.expiresAt - Date.now())),
        ),
      };
      staged.timer.unref();
      authDeliveries.set(message.requestId, staged);
    }
    try {
      if ((await resolveLocalServerId()) !== serverId) {
        stop();
        return { ok: false };
      }
      if (forwardingEpoch !== epoch || event.sender !== owner) return { ok: false };
      const ownsForwarding = () =>
        forwardingEpoch === epoch && event.sender === owner && !event.sender.isDestroyed();
      const sendOwned = (
        message:
          | PreviewRtcEngineHostMessage
          | RenderedPreviewEngineHostMessage
          | NativeVideoEngineHostMessage,
      ) => {
        if (!ownsForwarding()) return false;
        event.sender.send(`paseo:event:${PREVIEW_RTC_HOST_EVENT}`, message);
        return true;
      };
      const nativeParsed = NativeVideoEngineDaemonMessageSchema.safeParse(raw);
      if (nativeParsed.success) {
        return await forwardNative(nativeParsed.data, ownsForwarding, sendOwned);
      }
      const renderParsed = RenderedPreviewEngineDaemonMessageSchema.safeParse(raw);
      if (renderParsed.success)
        return await forwardRendered(renderParsed.data, ownsForwarding, sendOwned, staged);
      const parsed = PreviewRtcEngineDaemonMessageSchema.safeParse(raw);
      if (!parsed.success) return { ok: false };
      return await forwardRtc(parsed.data, ownsForwarding, sendOwned);
    } finally {
      if (
        staged &&
        candidate.success &&
        candidate.data.type === "preview.render.engine.auth.complete.request"
      ) {
        clearTimeout(staged.timer);
        staged.controller.abort();
        if (authDeliveries.get(candidate.data.requestId) === staged)
          authDeliveries.delete(candidate.data.requestId);
      }
    }
  });

  ipcMain.handle(PREVIEW_RTC_STOP_COMMAND, (event) => {
    trusted(event);
    if (event.sender === owner) stop();
    return { ok: true };
  });
  ipcMain.handle(PREVIEW_RTC_STATUS_COMMAND, async (event) => {
    trusted(event);
    if (serverId && (await resolveLocalServerId()) !== serverId) stop();
    return {
      active: event.sender === owner && serverId !== null,
      previewAuthentication: true,
      ...(remoteIde() ? { ideEngine: true } : {}),
    };
  });
  return async () => {
    stop();
    engine.close();
    ipcMain.removeHandler(PREVIEW_RTC_START_COMMAND);
    ipcMain.removeHandler(PREVIEW_RTC_FORWARD_COMMAND);
    ipcMain.removeHandler(PREVIEW_RTC_STOP_COMMAND);
    ipcMain.removeHandler(PREVIEW_RTC_STATUS_COMMAND);
  };
}
