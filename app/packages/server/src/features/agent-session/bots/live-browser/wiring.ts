import path from "node:path";
import { promises as fs } from "node:fs";
import type { BrowserToolsBroker } from "../../../../server/browser-tools/broker.js";
import type { BotsRunInitiator } from "../run-audit/index.js";
import {
  LiveBrowserError,
  type LiveBrowserAuditPort,
  type LiveBrowserHoldStore,
} from "./contracts.js";
import { LiveBrowserControl } from "./control.js";
import { FileLiveFrameStore, createLiveFrameRecorder } from "./frames.js";
import { createLiveBrowserControlGate } from "./gate.js";
import { createBotsTerminalInputGate } from "./terminal-gate.js";
import { LiveBrowserHelp } from "./help.js";
import { BotsLiveBrowserHost } from "./host.js";
import { LiveBrowserSessionService } from "./session.js";
import { TakeoverAccess } from "./takeover-access.js";
import { createElectronTabChannel } from "./electron-channel.js";
import { TeachRecorder } from "../teach-recorder/recorder.js";
import { FileTeachDraftStore } from "../teach-recorder/drafts.js";
import { AgentBrowserActivity } from "../../agent-browser-preview/index.js";

export interface BotsLiveBrowserWiringDeps {
  paseoHome: string;
  /** The raw broker. The gate wraps it for bot actions; passive screenshots use it directly. */
  broker: Pick<BrowserToolsBroker, "execute" | "getRegisteredClientCount" | "supportsCommand">;
  audit: LiveBrowserAuditPort;
  /** The agent's current turn, or null when idle. Enables the browser preview (ADR-0362). */
  turnId?(agentId: string): string | null;
  /** Host-determined: is this agent an enrolled Chords bot? */
  isBotAgent(agentId: string): Promise<boolean>;
  /** The bot's explicit computer grant, or null. Revocation and pause make this null/disabled. */
  grant(botId: string): Promise<{ browserId: string; workspaceId: string; active: boolean } | null>;
  /** Initiator of the bot's current run, from host state only. */
  initiator(botId: string): BotsRunInitiator;
  announce(botId: string, text: string): Promise<void>;
  /** Existing Activity "Needs your input" and push path for a Bot waiting in its browser. */
  raiseAttention?(botId: string): Promise<void>;
  clearAttention?(botId: string): Promise<void>;
  /** False when the holder is no longer an Owner (role downgrade). Absent = unchecked. */
  principalIsOwner?(principalId: string): boolean;
  sweepIntervalMs?: number;
  log?(entry: Record<string, unknown>, message: string): void;
}

class FileHoldStore implements LiveBrowserHoldStore {
  constructor(private readonly file: string) {}
  async load(): Promise<string[]> {
    try {
      const parsed: unknown = JSON.parse(await fs.readFile(this.file, "utf8"));
      return Array.isArray(parsed) ? parsed.filter((x): x is string => typeof x === "string") : [];
    } catch {
      return [];
    }
  }
  async save(heldBotIds: string[]): Promise<void> {
    await fs.mkdir(path.dirname(this.file), { recursive: true, mode: 0o700 });
    const temp = `${this.file}.tmp`;
    await fs.writeFile(temp, JSON.stringify(heldBotIds), { mode: 0o600 });
    await fs.rename(temp, this.file);
  }
}

/** Composes control, gate, session, help, frame store and the RPC host from host-owned ports. */
export function createBotsLiveBrowserWiring(deps: BotsLiveBrowserWiringDeps) {
  // A Bot with no browser grant that asks a person for help still gets one tab they can take over:
  // the tab it was just driving, only while that request is open. The person acts, not the Bot, and
  // nothing here gives the Bot browser access.
  const grant: BotsLiveBrowserWiringDeps["grant"] = async (botId) => {
    const own = await deps.grant(botId);
    if (own?.active) return own;
    const status = control.get(botId).request?.status;
    if (status !== "waiting" && status !== "taken") return own;
    const tab = activity?.current(botId);
    return tab ? { browserId: tab.browserId, workspaceId: tab.workspaceId, active: true } : own;
  };
  const grantActive = async (botId: string) => (await grant(botId))?.active === true;
  const control = new LiveBrowserControl({
    audit: deps.audit,
    store: new FileHoldStore(path.join(deps.paseoHome, "bot", "live-browser", "holds.json")),
    grantActive: (botId) => grantActive(botId).catch(() => false),
  });
  // Watches the one broker both `browser_*` tools and Bot computer actions use, so the view can
  // follow the exact tab the Bot's last action targeted (a new tab, a popup, or a switch).
  const activity = deps.turnId
    ? new AgentBrowserActivity({ broker: deps.broker, turnId: deps.turnId })
    : undefined;
  const channel = createElectronTabChannel({
    broker: deps.broker,
    grant,
    target: async (botId) => {
      const current = activity?.current(botId);
      return current ? { browserId: current.browserId, workspaceId: current.workspaceId } : null;
    },
  });
  const frames = new FileLiveFrameStore(path.join(deps.paseoHome, "bot", "live-browser", "frames"));
  const recordFrame = createLiveFrameRecorder({
    store: frames,
    capture: (botId) => channel.screenshot(botId),
    captureBlocked: (botId) => {
      const state = control.get(botId);
      // Without a host that withholds pixels while a secret field is focused, nothing is stored.
      return state.holder === "human" || state.recoveryRequired || !channel.secretSafe;
    },
    log: (entry) => deps.log?.(entry, "Live browser frame not stored"),
  });
  const takeover = new TakeoverAccess(
    path.join(deps.paseoHome, "bot", "live-browser", "takeover-access.json"),
  );
  const session = new LiveBrowserSessionService({ control, channel, grantActive, takeover });
  const drafts = new FileTeachDraftStore(deps.paseoHome);
  // ADR-0182 and ADR-0162: Owner-held recording through the existing broker `evaluate` command, with
  // Owner-only drafts on this computer. No agent tool reaches either.
  const recorder = new TeachRecorder({
    control,
    grantActive,
    drafts,
    supported: () => channel.secretSafe && deps.broker.supportsCommand("evaluate"),
    async evaluate(botId, functionSource) {
      const tabGrant = await grant(botId);
      if (!tabGrant?.active) throw new LiveBrowserError("BOT_LIVE_REVOKED");
      const result = await deps.broker.execute({
        agentId: botId,
        workspaceId: tabGrant.workspaceId,
        command: {
          command: "evaluate",
          args: { browserId: tabGrant.browserId, function: functionSource },
        },
      });
      if (!result.ok || result.result.command !== "evaluate")
        throw new LiveBrowserError("BOT_LIVE_RECORD_UNAVAILABLE");
      return result.result.resultJson;
    },
  });
  const host = new BotsLiveBrowserHost({
    session,
    control,
    frames,
    grantActive,
    recorder,
    activity,
  });
  const help = new LiveBrowserHelp({
    control,
    announce: deps.announce,
    attention: deps.raiseAttention,
    clearAttention: deps.clearAttention,
  });
  const api = {
    activity,
    control,
    session,
    host,
    /** Wrap the broker given to the Bot computer service so human control refuses bot actions. */
    gate: (broker: Pick<BrowserToolsBroker, "execute">) =>
      createLiveBrowserControlGate(
        broker,
        control,
        async (agentId) => ((await deps.isBotAgent(agentId)) ? agentId : null),
        recordFrame,
      ),
    /** Refuses a Bot's terminal input tools while a person holds the computer (same hold as the browser). */
    assertTerminalInput: createBotsTerminalInputGate(control, (agentId) =>
      deps.isBotAgent(agentId),
    ),
    channel,
    frames,
    recorder,
    /**
     * The live view can open only while a connected host can produce pixels. A view-only host
     * (one that lists and focuses targets but cannot screenshot) is not a live view.
     */
    channelAvailable: () =>
      deps.broker.supportsCommand("live_frame") || deps.broker.supportsCommand("screenshot"),
    /**
     * A person can take over only on the desktop tab channel: frames plus trusted input. A
     * headless or view-only host has no page the person can work in.
     */
    helpAvailable: () => channel.interactive,
    /** Ends holds whose grant or Owner role is gone; removes frames of removed bots. */
    sweep: async () => {
      for (const botId of control.heldBotIds()) {
        const principal = control.heldPrincipal(botId);
        const ownerGone = principal !== null && deps.principalIsOwner?.(principal) === false;
        if (ownerGone || !(await grantActive(botId).catch(() => false)))
          await Promise.all([recorder.end(botId), session.revoke(botId)]);
      }
    },
    sweepFrames: async () => {
      for (const botId of await frames.botIds())
        if (!(await deps.isBotAgent(botId).catch(() => true))) await frames.deleteBot(botId);
    },
    /** A removed Bot's recorded lessons go with it (ADR-0162 decision 15). */
    sweepDrafts: async () => {
      for (const botId of new Set(await drafts.allBotIds()))
        if (!(await deps.isBotAgent(botId).catch(() => true))) await drafts.deleteBot(botId);
      await drafts.sweep();
    },
    /** Starts the revocation sweep (5 s), the removed-bot sweeps (1 h) and draft retention. */
    start(): () => void {
      const timers = [
        setInterval(() => void api.sweep().catch(() => undefined), deps.sweepIntervalMs ?? 5000),
        setInterval(() => void api.sweepFrames().catch(() => undefined), 60 * 60 * 1000),
        setInterval(() => void api.sweepDrafts().catch(() => undefined), 60 * 60 * 1000),
      ];
      for (const timer of timers) (timer as unknown as { unref?: () => void }).unref?.();
      return () => {
        timers.forEach((timer) => clearInterval(timer));
        void recorder.dispose();
      };
    },
    init: () => control.init(),
    requestHelp: (botId: string, reason: string, signal?: AbortSignal) => {
      // No interactive channel: refuse now rather than leave the Bot waiting ten minutes for a
      // person whose view cannot open. The tool reports BOT_LIVE_UNAVAILABLE and stops this step.
      if (!api.helpAvailable()) throw new LiveBrowserError("BOT_LIVE_UNAVAILABLE");
      return help.request(botId, deps.initiator(botId), reason, signal);
    },
    /** Grant revoked or bot paused. */
    revoke: async (botId: string) => {
      await recorder.end(botId);
      await session.revoke(botId);
    },
  };
  return api;
}
