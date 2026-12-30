import type { BrowserToolsBroker } from "../../../../server/browser-tools/broker.js";
import {
  LiveBrowserError,
  type LiveBrowserChannelPort,
  type LiveBrowserStream,
  type LiveFrame,
  type LiveInputEvent,
} from "./contracts.js";

export const LIVE_STREAM_MIN_INTERVAL_MS = 50;
export const LIVE_STREAM_ACK_TIMEOUT_MS = 2000;
export const LIVE_STREAM_BACKOFF_MS = [500, 1000, 2000, 4000, 8000] as const;
const PAUSED_POLL_MS = 150;

type Broker = Pick<BrowserToolsBroker, "execute" | "supportsCommand">;

export interface ElectronTabGrant {
  browserId: string;
  workspaceId: string;
  active: boolean;
}

export interface ElectronTabChannelDeps {
  broker: Broker;
  /** The bot's explicit computer grant. Re-checked before every frame and every input. */
  grant(botId: string): Promise<ElectronTabGrant | null>;
  /**
   * The tab the Bot's last browser action targeted, from the broker's own activity. A target in
   * another workspace is not shown: the grant covers one workspace, so the view says it cannot
   * show that page instead of silently showing the granted tab.
   */
  target?(botId: string): Promise<{ browserId: string; workspaceId: string } | null>;
  now?: () => number;
  sleep?(ms: number): Promise<void>;
}

interface TabFrame {
  frame: LiveFrame | null;
  paused: boolean;
  viewportWidth: number;
  viewportHeight: number;
}

/**
 * Owner's Amble tab through the existing browser broker: the desktop main process produces JPEG
 * frames (q70, max 1280x800) and injects trusted input, so no second browser stack exists.
 * Interactive only while a connected desktop host advertises `live_frame` and `live_input`;
 * otherwise it falls back to a passive PNG screenshot and take-over is a hold.
 */
export function createElectronTabChannel(
  deps: ElectronTabChannelDeps,
): LiveBrowserChannelPort & { readonly secretSafe: boolean } {
  const sleep = deps.sleep ?? ((ms: number) => new Promise<void>((r) => setTimeout(r, ms)));
  const now = deps.now ?? Date.now;
  let frameId = 0;
  const viewers = new Map<string, { close(reason: string): void }>();
  // While a person holds control, the tab they took stays put even if the Bot's turn ends and the
  // activity record drops its target. It is cleared when the stream closes.
  const holdTargets = new Map<string, { browserId: string; workspaceId: string }>();

  async function activeGrant(botId: string, signal?: AbortSignal): Promise<ElectronTabGrant> {
    const grant = await deps.grant(botId).catch(() => null);
    if (!grant?.active || signal?.aborted) throw new LiveBrowserError("BOT_LIVE_REVOKED");
    const held = holdTargets.get(botId);
    if (held) return { ...grant, browserId: held.browserId };
    // The Bot may have opened or switched to another tab through the same broker. Follow the tab
    // its last action targeted, but never leave the workspace the Owner granted.
    const target = await deps.target?.(botId).catch(() => null);
    if (target && target.workspaceId !== grant.workspaceId)
      throw new LiveBrowserError("BOT_LIVE_OTHER_WORKSPACE");
    return { ...grant, browserId: target?.browserId ?? grant.browserId };
  }

  /**
   * With more than one desktop app connected, the broker learns which one holds a tab from a tab
   * list, and forgets it when this computer restarts. A tab it cannot place is listed once, then
   * the same command is sent again.
   */
  async function onTab(input: Parameters<Broker["execute"]>[0]) {
    const result = await deps.broker.execute(input);
    if (result.ok || result.error.code !== "browser_tab_not_found") return result;
    await deps.broker.execute({ ...input, command: { command: "list_tabs", args: {} } });
    // Listing takes a moment; access may have been revoked meanwhile.
    await activeGrant(input.agentId!);
    return deps.broker.execute(input);
  }

  async function liveFrame(botId: string, signal?: AbortSignal): Promise<TabFrame> {
    const grant = await activeGrant(botId, signal);
    const result = await onTab({
      agentId: botId,
      workspaceId: grant.workspaceId,
      command: { command: "live_frame", args: { browserId: grant.browserId } },
    });
    // The grant may have been revoked while the frame was produced: discard it.
    await activeGrant(botId, signal);
    if (!result.ok || result.result.command !== "live_frame")
      throw new LiveBrowserError("BOT_LIVE_UNAVAILABLE");
    const shot = result.result;
    if (shot.paused || !shot.dataBase64)
      return {
        frame: null,
        paused: true,
        viewportWidth: shot.viewportWidth,
        viewportHeight: shot.viewportHeight,
      };
    frameId += 1;
    return {
      frame: {
        frameId,
        dataBase64: shot.dataBase64,
        mimeType: shot.mimeType,
        width: Math.max(1, shot.width),
        height: Math.max(1, shot.height),
      },
      paused: false,
      viewportWidth: shot.viewportWidth,
      viewportHeight: shot.viewportHeight,
    };
  }

  async function legacyScreenshot(botId: string, signal?: AbortSignal): Promise<LiveFrame> {
    const grant = await activeGrant(botId, signal);
    const result = await onTab({
      agentId: botId,
      workspaceId: grant.workspaceId,
      command: {
        command: "screenshot",
        args: { browserId: grant.browserId, fullPage: false },
      },
    });
    if (!result.ok || result.result.command !== "screenshot")
      throw new LiveBrowserError("BOT_LIVE_UNAVAILABLE");
    const shot = result.result;
    frameId += 1;
    return {
      frameId,
      dataBase64: shot.dataBase64,
      mimeType: shot.mimeType,
      width: Math.max(1, shot.width),
      height: Math.max(1, shot.height),
    };
  }

  const supportsFrames = () => deps.broker.supportsCommand("live_frame");
  const supportsInput = () => deps.broker.supportsCommand("live_input");

  return {
    get interactive() {
      return supportsFrames() && supportsInput();
    },
    get secretSafe() {
      return supportsFrames();
    },
    async screenshot(botId, signal) {
      if (!supportsFrames()) return legacyScreenshot(botId, signal);
      const tab = await liveFrame(botId, signal);
      if (!tab.frame) throw new LiveBrowserError("BOT_LIVE_PAUSED");
      return tab.frame;
    },
    async openStream(botId, handlers): Promise<LiveBrowserStream> {
      if (!(supportsFrames() && supportsInput()))
        throw new LiveBrowserError("BOT_LIVE_UNAVAILABLE");
      const heldTab = await activeGrant(botId);
      // One viewer per bot: a second stream replaces the first.
      viewers.get(botId)?.close("replaced");
      // Freeze the tab this person took, even if the Bot's turn ends while they hold it.
      holdTargets.set(botId, { browserId: heldTab.browserId, workspaceId: heldTab.workspaceId });
      let closed = false;
      let pausedReason: "secret" | null = null;
      let acked = -1;
      let ackWaiter: (() => void) | null = null;
      let last = { frameWidth: 1, frameHeight: 1, viewportWidth: 1, viewportHeight: 1 };
      const close = (reason: string, notify = true) => {
        if (closed) return;
        closed = true;
        if (viewers.get(botId) === viewer) {
          viewers.delete(botId);
          holdTargets.delete(botId);
        }
        ackWaiter?.();
        if (notify) handlers.onClose(reason);
      };
      const viewer = { close: (reason: string) => close(reason) };
      viewers.set(botId, viewer);

      const waitForAck = async (id: number) => {
        if (acked >= id || closed) return;
        let wake: () => void = () => undefined;
        const woke = new Promise<void>((resolve) => {
          wake = resolve;
        });
        ackWaiter = wake;
        const timer = setTimeout(wake, LIVE_STREAM_ACK_TIMEOUT_MS);
        await woke;
        clearTimeout(timer);
        ackWaiter = null;
      };

      void (async () => {
        let failures = 0;
        for (;;) {
          if (closed) return;
          const started = now();
          try {
            const tab = await liveFrame(botId);
            if (closed) return;
            failures = 0;
            if (tab.paused || !tab.frame) {
              pausedReason = "secret";
              await sleep(PAUSED_POLL_MS);
              continue;
            }
            pausedReason = null;
            last = {
              frameWidth: tab.frame.width,
              frameHeight: tab.frame.height,
              viewportWidth: tab.viewportWidth || tab.frame.width,
              viewportHeight: tab.viewportHeight || tab.frame.height,
            };
            handlers.onFrame(tab.frame);
            // Backpressure: the next frame is produced only after this one is acknowledged.
            await waitForAck(tab.frame.frameId);
            const wait = LIVE_STREAM_MIN_INTERVAL_MS - (now() - started);
            if (wait > 0) await sleep(wait);
          } catch (error) {
            if (closed) return;
            if (error instanceof LiveBrowserError && error.code === "BOT_LIVE_REVOKED")
              return close("revoked");
            const delay = LIVE_STREAM_BACKOFF_MS[failures];
            if (delay === undefined) return close("unavailable");
            failures += 1;
            await sleep(delay);
          }
        }
      })();

      // One event at a time: a key up must never overtake its key down.
      let typing: Promise<unknown> = Promise.resolve();
      return {
        paused: () => pausedReason,
        ack(id) {
          acked = Math.max(acked, id);
          ackWaiter?.();
        },
        input(event: LiveInputEvent) {
          if (closed) return;
          const scale = last;
          typing = typing.then(async () => {
            if (closed) return;
            await sendInput(botId, event, scale).catch((error) => {
              if (error instanceof LiveBrowserError && error.code === "BOT_LIVE_REVOKED")
                close("revoked");
            });
            return null;
          });
        },
        close: () => close("closed", false),
      };
    },
  };

  async function sendInput(
    botId: string,
    event: LiveInputEvent,
    scale: {
      frameWidth: number;
      frameHeight: number;
      viewportWidth: number;
      viewportHeight: number;
    },
  ): Promise<void> {
    const grant = await activeGrant(botId);
    // Frame pixels to CSS pixels of the tab viewport.
    const toX = (x: number) => Math.round((x * scale.viewportWidth) / scale.frameWidth);
    const toY = (y: number) => Math.round((y * scale.viewportHeight) / scale.frameHeight);
    let mapped;
    if (event.type === "mouse")
      mapped = {
        type: "mouse" as const,
        action: event.action,
        x: toX(event.x),
        y: toY(event.y),
        ...(event.button ? { button: event.button } : {}),
      };
    else if (event.type === "wheel")
      mapped = {
        type: "wheel" as const,
        x: toX(event.x),
        y: toY(event.y),
        deltaX: event.deltaX,
        deltaY: event.deltaY,
      };
    else if (event.type === "key")
      mapped = { type: "key" as const, action: event.action, key: event.key };
    else mapped = { type: "text" as const, text: event.text };
    await onTab({
      agentId: botId,
      workspaceId: grant.workspaceId,
      command: { command: "live_input", args: { browserId: grant.browserId, event: mapped } },
    });
  }
}
