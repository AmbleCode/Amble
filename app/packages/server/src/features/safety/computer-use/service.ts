import type { Logger } from "pino";
import {
  ComputerUseAppAccessRequests,
  type AppAccessEvent,
  type AppAccessResult,
  type AppAccessUnavailableReason,
} from "./access-requests.js";
import {
  isHelperDesktopAppName,
  isOwnedDesktopApp,
  isOwnedDesktopAppName,
  normalizeDesktopAppName,
  parseRunningDesktopApps,
  readOcuText,
  resolveDesktopAppTarget,
  resolveOwnedDesktopIdentity,
  type DesktopAppRefusal,
  type OwnedDesktopIdentity,
  type RunningDesktopApp,
} from "./app-identity.js";
import {
  COMPUTER_CONTROL_ACTIVE_MS,
  ComputerControlState,
  type ComputerControlAction,
} from "./control.js";
import { ComputerUseError } from "./errors.js";
import {
  createStdioOcuTransport,
  resolveOcuLaunch,
  type OcuTransport,
  type OcuTransportFactory,
} from "./ocu-transport.js";
import { decideComputerUseCall, REQUEST_ACCESS_HINT, type ComputerUseDecision } from "./policy.js";
import { ambleControlOf, type ComputerUseSettings } from "./settings.js";
import {
  COMPUTER_USE_MINIMUM_MACOS,
  resolveComputerUseSupport,
  type ComputerUseSupport,
} from "./support.js";

/** Read-only projection for paired clients. The allowlist stays local. */
export interface ComputerUseState {
  enabled: boolean;
}

export interface ComputerUseStatus {
  enabled: boolean;
  appAllowlist: string[];
  /** Whether an agent may target Amble itself, and how it is approved. Off by default. */
  ambleControl: { enabled: boolean; mode: "ask" | "allowed_apps"; bots: boolean };
  /** Whether a helper binary is resolvable on this computer. */
  helperInstalled: boolean;
  /** Whether this OS can run the bundled helper at all. */
  supported: boolean;
  /** Present when unsupported, so the UI can name the requirement. */
  minimumMacosVersion?: string;
}

/**
 * What the model receives. Mirrors the helper's MCP result so image blocks from
 * `get_app_state` survive to the provider.
 */
export interface ComputerUseResult {
  content: Array<{ type: string; text?: string; [key: string]: unknown }>;
  isError?: boolean;
}

export interface ComputerUseServiceDependencies {
  /** Host-owned settings, read at call time so a toggle applies to the next call. */
  readSettings: () => ComputerUseSettings;
  logger: Logger;
  /**
   * Per-agent admission. Used to keep background Chords/Bot bots off the
   * desktop even while the host owner has the switch on. Absent means allow.
   */
  isAgentAllowed?: (agentId: string) => Promise<boolean>;
  /**
   * Whether the local Owner switched this Bot on for this Windows computer (ADR-0398). Consulted
   * only for an agent `isAgentAllowed` refused. Absent means no Bot.
   */
  isBotSwitchedOn?: (agentId: string) => Promise<boolean>;
  /** "Amble permissions" off for the owner's own agent: any app, with no Bot switch. */
  ambleOff?: (agentId: string) => Promise<boolean>;
  /**
   * The agent that started this one as its subagent, so a Stop on it covers this one too. A
   * failure refuses the action. Absent means no agent has a parent.
   */
  parentOf?: (agentId: string) => Promise<string | null>;
  /**
   * Persists the host-owned settings. Used only after the local owner allowed one
   * app an agent asked for; absent means agents cannot ask.
   */
  saveSettings?: (settings: ComputerUseSettings) => void;
  /** Delivers an app-access prompt or its outcome to the agent's clients. */
  emitAccessEvent?: (agentId: string, event: AppAccessEvent) => void;
  hasPromptSurface?: (agentId: string) => boolean;
  /**
   * True while any owner approval other than this feature's own cards is waiting: an agent's tool
   * permission, a sign-in or key card. Absent means none. Amble is refused as a target while one
   * waits, because the card is drawn in the window the agent would be clicking.
   */
  hasPendingOwnerApproval?: () => boolean;
  /** Test seam for the OS eligibility gate. */
  resolveSupport?: () => ComputerUseSupport;
  /** Test seam. Defaults to a stdio session against the real helper. */
  createTransport?: OcuTransportFactory;
  /** Test seam. Defaults to PATH/`LYRE_COMPUTER_USE_PATH` detection. */
  resolveLaunch?: () => ReturnType<typeof resolveOcuLaunch>;
  /** Test seam. Defaults to this process's platform. */
  platform?: NodeJS.Platform;
  /** Test seam. Defaults to Amble's own pids and process names on this computer. */
  ownedIdentity?: () => OwnedDesktopIdentity;
  now?: () => number;
}

export const COMPUTER_USE_IDLE_MS = 5 * 60_000;
export const COMPUTER_USE_MAX_SESSIONS = 8;
/** The fixed caller id used by the local owner's Talk, it clicks panel. */
export const OWNER_TALK_CALLER = "owner-talk";
/** How far up a chain of subagents a Stop is looked for. */
const MAX_AGENT_ANCESTORS = 32;

const STOPPED_MESSAGE =
  "The person stopped computer control on this computer. Do not retry or reach an app another way. Tell them what is unfinished; your next desktop action asks them again.";
const BOT_AMBLE_MESSAGE =
  "Bots may not control Amble on this computer. The owner can allow it in the Bots settings. Do not try another way to reach Amble.";
const PROTECTED_MESSAGE =
  "Amble's own windows, processes and approval prompts cannot be controlled by an agent. Do not try another way to reach Amble.";
const APPROVAL_PENDING_MESSAGE =
  "An approval is waiting for the person in Amble, so Amble cannot be controlled right now. Wait for them to answer it. Do not retry in a loop and do not try another way to reach Amble.";
const AMBLE_NOT_APPROVED_MESSAGE =
  "The person did not approve controlling Amble for this action. Do not ask again unless they request it, and do not try another way to reach Amble.";
const ACCESS_REFUSAL_REASONS: Partial<Record<DesktopAppRefusal, AppAccessUnavailableReason>> = {
  owned_by_amble: "protected_app",
  title_only: "not_an_application",
  unidentified: "invalid_app",
};

interface BoundSession {
  transport: OcuTransport;
  lastUsedAt: number;
  idleTimer: NodeJS.Timeout;
}

/**
 * Owns one helper session per calling agent.
 *
 * Sessions are per agent because element indices from `get_app_state` are only
 * valid in the session that produced them; two agents interleaving on one
 * session would invalidate each other's indices. A session is closed after a
 * bounded idle period and on service shutdown.
 */
export class ComputerUseService {
  private readonly sessions = new Map<string, BoundSession>();
  private readonly createTransport: OcuTransportFactory;
  private readonly resolveLaunch: () => ReturnType<typeof resolveOcuLaunch>;
  private readonly logger: Logger;
  private disposed = false;
  /** Prompts that let an agent ask the local owner to allowlist one app. */
  readonly accessRequests: ComputerUseAppAccessRequests;
  private readonly control: ComputerControlState;
  private readonly platform: NodeJS.Platform;
  private readonly ownedIdentity: () => OwnedDesktopIdentity;
  private readonly approvalSources: Array<() => boolean> = [];
  private ambleInFlight = 0;
  private lastAmbleInputAt = Number.NEGATIVE_INFINITY;

  constructor(private readonly dependencies: ComputerUseServiceDependencies) {
    this.logger = dependencies.logger.child({ module: "computer-use" });
    this.platform = dependencies.platform ?? process.platform;
    this.ownedIdentity = dependencies.ownedIdentity ?? (() => resolveOwnedDesktopIdentity());
    this.control = new ComputerControlState(() => this.now());
    this.accessRequests = new ComputerUseAppAccessRequests({
      readSettings: dependencies.readSettings,
      ...(dependencies.saveSettings ? { saveSettings: dependencies.saveSettings } : {}),
      ...(dependencies.emitAccessEvent ? { emit: dependencies.emitAccessEvent } : {}),
      ...(dependencies.hasPromptSurface ? { hasPromptSurface: dependencies.hasPromptSurface } : {}),
    });
    this.resolveLaunch = dependencies.resolveLaunch ?? (() => resolveOcuLaunch());
    this.createTransport =
      dependencies.createTransport ??
      (async () => {
        const launch = this.resolveLaunch();
        if (!launch) {
          throw new ComputerUseError(
            "COMPUTER_USE_HELPER_UNAVAILABLE",
            "The bundled Open Computer Use helper is missing from this Amble installation. Reinstall or update Amble, then try again.",
          );
        }
        return createStdioOcuTransport(launch);
      });
  }

  state(): ComputerUseState {
    return { enabled: this.dependencies.readSettings().enabled };
  }

  status(): ComputerUseStatus {
    const settings = this.dependencies.readSettings();
    const support = this.support();
    return {
      enabled: settings.enabled,
      appAllowlist: [...settings.appAllowlist],
      ambleControl: ambleControlOf(settings),
      helperInstalled: this.resolveLaunch() !== null,
      supported: support.supported,
      ...(support.minimumMacosVersion ? { minimumMacosVersion: support.minimumMacosVersion } : {}),
    };
  }

  private support() {
    return this.dependencies.resolveSupport?.() ?? resolveComputerUseSupport();
  }

  /**
   * Enforce the host policy, then call the helper. The call never reaches the
   * desktop when the switch is off, the app is not allowlisted, the name is Amble's own, or the
   * person's Stop revoked the host grant.
   */
  async call(callerAgentId: string, name: string, input: unknown): Promise<ComputerUseResult> {
    return this.executeCall(callerAgentId, name, input, true);
  }

  /**
   * Talk, it clicks: the local owner's own request. Same switch, allowlist, protected-app,
   * platform and Stop checks as an agent call, but no agent admission or agent prompt.
   */
  async callAsOwner(
    name: string,
    input: unknown,
    options: { ownerApproved?: boolean } = {},
  ): Promise<ComputerUseResult> {
    return this.executeCall(OWNER_TALK_CALLER, name, input, false, options.ownerApproved === true);
  }

  /** Validates an app target for Talk (allowlisted, not Amble, switch and platform on). */
  checkOwnerApp(app: string): void {
    this.assertUsable();
    const support = this.support();
    if (!support.supported) {
      throw new ComputerUseError(
        "COMPUTER_USE_UNSUPPORTED_OS",
        `Computer use needs macOS ${support.minimumMacosVersion ?? COMPUTER_USE_MINIMUM_MACOS} or later on this computer.`,
      );
    }
    const decision = decideComputerUseCall(
      this.dependencies.readSettings(),
      "desktop_get_app_state",
      { app },
      this.ambleNameFor(false),
    );
    if (decision.app) this.assertNotOwned(decision.app, false);
    if (this.isAmbleName(app)) this.assertNoPendingApproval();
  }

  /**
   * True when a call on this app needs the owner's approval for each action: Amble, in Always ask
   * mode. Talk, it clicks has no conversation to show a card in, so it asks through its own
   * confirmation and then passes `ownerApproved` to `callAsOwner`.
   */
  ownerAppNeedsApproval(app: string): boolean {
    const settings = this.dependencies.readSettings();
    const control = ambleControlOf(settings);
    return this.isAmbleName(app) && settings.enabled && control.enabled;
  }

  /**
   * Another source of waiting owner approvals, for example Talk's confirmation. While it reports
   * one, no call may target Amble.
   */
  addApprovalSource(source: () => boolean): void {
    this.approvalSources.push(source);
  }

  private async executeCall(
    callerAgentId: string,
    name: string,
    input: unknown,
    admitAgent: boolean,
    ownerApproved = false,
  ): Promise<ComputerUseResult> {
    this.assertUsable();
    const support = this.support();
    if (!support.supported) {
      throw new ComputerUseError(
        "COMPUTER_USE_UNSUPPORTED_OS",
        `Computer use needs macOS ${support.minimumMacosVersion ?? COMPUTER_USE_MINIMUM_MACOS} or later on this computer.`,
      );
    }
    // Talk, it clicks and agents follow the main Amble switch; a Bot also needs the Bots switch.
    const { anyApp, viaBot } = await this.admitCaller(callerAgentId, admitAgent);
    const settings = this.dependencies.readSettings();
    let decision = decideComputerUseCall(
      settings,
      name,
      input,
      this.ambleNameFor(viaBot, anyApp),
      anyApp,
    );
    let callInput = input;
    let controlApp: string | null = null;
    let controlPid: number | null = null;
    let authorizedAt = 0;

    if (decision.app) {
      this.assertNotOwned(decision.app, viaBot, anyApp);
      await this.trackAncestors(callerAgentId);
      if (this.isAmbleName(decision.app)) {
        // Amble permissions off: no card per action. Nothing reaches Amble while some other
        // chat's card is up, so this cannot answer somebody else's request.
        if (anyApp) this.assertNoPendingApproval();
        else
          await this.admitAmble(callerAgentId, decision.app, {
            canShowCard: admitAgent,
            ownerApproved,
            action: describeAmbleAction(name, input),
          });
        decision = this.reassess(name, input, viaBot, anyApp);
      }
      if (decision.app && this.control.isStopped(callerAgentId, decision.app)) {
        decision = await this.passStop(callerAgentId, decision, {
          name,
          input,
          admitAgent,
          viaBot,
          anyApp,
        });
      }
      // Resolve the approved name to a process on Windows, and only ever send that identity to
      // the helper. A name the helper would match against a window title never reaches it.
      const resolvedName = decision.app;
      if (!resolvedName) {
        throw new ComputerUseError(
          "COMPUTER_USE_INPUT_INVALID",
          `${name} requires an "app" naming one of the allowlisted applications.`,
        );
      }
      const target = await this.resolveTarget(callerAgentId, resolvedName, input, viaBot);
      if (this.control.isStopped(callerAgentId, target.app)) {
        await this.closeSession(callerAgentId);
        throw new ComputerUseError("COMPUTER_USE_STOPPED", STOPPED_MESSAGE);
      }
      // The last check before the action starts: no approval card may be on screen for Amble.
      if (this.isAmbleName(target.app) || this.isAmbleName(resolvedName)) {
        this.assertNoPendingApproval();
      }
      // The level checked above; a Stop landing before `begin` still stops this action.
      authorizedAt = this.control.stopLevel(callerAgentId);
      controlApp = target.app;
      controlPid = target.pid;
      callInput = target.input;
    }

    const action = controlApp ? this.control.begin(callerAgentId, controlApp, authorizedAt) : null;
    const result = await this.sendToHelper(callerAgentId, decision.ocuTool, callInput, {
      action,
      onAmble:
        !!controlApp && (this.isAmbleName(controlApp) || this.isAmbleName(decision.app ?? "")),
      unlocked: anyApp,
      // The switches are read once more with nothing left to await, so turning one off, or a card
      // appearing while the helper started, stops this action too.
      stillAllowed: () => void this.reassess(name, input, viaBot, anyApp),
    });

    if (decision.ocuTool === "list_apps") {
      return withAllowlistNote(result, settings, anyApp);
    }
    if (controlApp && controlPid !== null) {
      assertResultIdentity(result, controlApp, controlPid);
    }
    this.logger.info(
      { tool: decision.ocuTool, app: controlApp, agentId: callerAgentId },
      "computer-use call completed",
    );
    return normalizeResult(result);
  }

  /** The last checks and the helper call, counting an action on Amble while it is in flight. */
  private async sendToHelper(
    callerAgentId: string,
    ocuTool: string,
    input: unknown,
    call: {
      action: ComputerControlAction | null;
      onAmble: boolean;
      /** Amble permissions off: the input does not lock settings or approval answers. */
      unlocked: boolean;
      stillAllowed: () => void;
    },
  ): Promise<unknown> {
    let sent = false;
    try {
      return await this.callHelper(callerAgentId, ocuTool, input, call.action, () => {
        call.stillAllowed();
        if (!call.onAmble) return;
        this.assertNoPendingApproval();
        if (call.unlocked) return;
        sent = true;
        this.ambleInFlight += 1;
        this.lastAmbleInputAt = this.now();
      });
    } finally {
      if (sent) {
        this.ambleInFlight -= 1;
        this.lastAmbleInputAt = this.now();
      }
      call.action?.end();
    }
  }

  /**
   * Reads the switch, mode and allowlist again after an answer that can take minutes, and decides
   * again with them.
   */
  /** Who is calling: the owner's Run, an agent, or a Bot, and whether the app list applies. */
  private async admitCaller(
    callerAgentId: string,
    admitAgent: boolean,
  ): Promise<{ anyApp: boolean; viaBot: boolean }> {
    if (!admitAgent) return { anyApp: false, viaBot: false };
    const anyApp = (await this.dependencies.ambleOff?.(callerAgentId)) === true;
    return { anyApp, viaBot: await this.assertAgentAllowed(callerAgentId, anyApp) };
  }

  private reassess(
    name: string,
    input: unknown,
    viaBot: boolean,
    anyApp: boolean,
  ): ComputerUseDecision {
    this.assertUsable();
    const decision = decideComputerUseCall(
      this.dependencies.readSettings(),
      name,
      input,
      this.ambleNameFor(viaBot, anyApp),
      anyApp,
    );
    if (decision.app) this.assertNotOwned(decision.app, viaBot, anyApp);
    return decision;
  }

  /** The person pressed Stop: an agent asks again, the owner's own Run resumes past it. */
  private async passStop(
    callerAgentId: string,
    decision: ComputerUseDecision,
    call: { name: string; input: unknown; admitAgent: boolean; viaBot: boolean; anyApp: boolean },
  ): Promise<ComputerUseDecision> {
    const app = decision.app;
    if (!app) return decision;
    if (!call.admitAgent) {
      // The owner pressed Run themselves in Settings; their new request resumes past Stop.
      this.control.resume(callerAgentId, app, this.control.stopLevel(callerAgentId));
      return decision;
    }
    await this.askToContinue(callerAgentId, app);
    const next = this.reassess(call.name, call.input, call.viaBot, call.anyApp);
    // A newer Stop than the one just answered still holds.
    if (next.app && this.control.isStopped(callerAgentId, next.app)) {
      throw new ComputerUseError("COMPUTER_USE_STOPPED", STOPPED_MESSAGE);
    }
    return next;
  }

  /** The application this agent is controlling now, or null. */
  controlling(callerAgentId: string): string | null {
    if (this.disposed || !this.dependencies.readSettings().enabled) return null;
    return this.control.controlling(callerAgentId);
  }

  /**
   * The person's Stop. It revokes the host grant, so every agent's later action is refused, not
   * only the agent whose line was pressed: a detached agent, a caller on another computer and an
   * app-access card left open all lose the grant with it. Everything in flight is answered
   * stopped, every helper session ends, and an Owner Allow starts one application again.
   * False when nothing on this host has acted.
   */
  async stopControl(callerAgentId: string): Promise<boolean> {
    const covered = this.control.stop(callerAgentId);
    if (covered.length === 0) return false;
    this.logger.info(
      { agentId: callerAgentId, agents: covered.length },
      "computer-use control stopped by the person",
    );
    this.accessRequests.disposeAll();
    const agents = new Set([...covered, ...this.sessions.keys()]);
    await Promise.all(
      [...agents].map((agentId) =>
        this.closeSession(agentId).catch((error) => {
          this.logger.warn({ error }, "computer-use session close after stop failed");
        }),
      ),
    );
    return true;
  }

  /** Withdraw an agent's waiting app-access card, for example when its Bot is switched off. */
  withdrawAgentAccess(callerAgentId: string): void {
    this.accessRequests.dispose(callerAgentId);
  }

  /**
   * Resolve the approved name to the process the helper will act on. On Windows the helper's own
   * running-app list supplies process identities; the call is then rewritten to the pid, so no
   * window title is ever consulted. Other platforms keep their established name matching.
   */
  private async resolveTarget(
    callerAgentId: string,
    app: string,
    input: unknown,
    viaBot: boolean,
  ): Promise<{ app: string; input: unknown; pid: number | null }> {
    if (this.platform !== "win32") return { app, input, pid: null };
    const running = await this.listRunningApps(callerAgentId);
    if (!running) {
      throw new ComputerUseError(
        "COMPUTER_USE_APP_IDENTITY_UNAVAILABLE",
        "Amble could not read the running applications on this computer, so the action was refused. Try again, or tell the person the computer-use helper is not answering.",
      );
    }
    const target = resolveDesktopAppTarget({
      requested: app,
      running,
      owned: this.ownedIdentity(),
      allowAmble: this.ambleTargetable(viaBot),
    });
    if (!target.ok) throw desktopTargetError(target.reason, app);
    // Only Amble's own typed name can reach Amble, because only that name went through its
    // approval. A different name that resolves to an Amble pid is refused.
    if (!this.isAmbleName(app) && isOwnedDesktopApp(target, this.ownedIdentity())) {
      throw new ComputerUseError("COMPUTER_USE_APP_PROTECTED", PROTECTED_MESSAGE);
    }
    return {
      app: target.name,
      input: { ...normalizeArguments(input), app: String(target.pid) },
      pid: target.pid,
    };
  }

  /** The running applications as the helper lists them, or null when the answer is unusable. */
  private async listRunningApps(callerAgentId: string): Promise<RunningDesktopApp[] | null> {
    const session = await this.sessionFor(callerAgentId);
    const raw = await session.transport.callTool("list_apps", {});
    const text = readOcuText(raw);
    return text === null ? null : parseRunningDesktopApps(text);
  }

  /**
   * The helper is never a target. Amble's own windows and processes are not one either, whatever
   * the allowlist says, unless the owner switched Amble control on and this is an agent call.
   */
  private assertNotOwned(app: string, viaBot: boolean, anyApp = false): void {
    if (isHelperDesktopAppName(app)) {
      throw new ComputerUseError("COMPUTER_USE_APP_PROTECTED", PROTECTED_MESSAGE);
    }
    if (isOwnedDesktopAppName(app, this.ownedIdentity()) && !this.ambleTargetable(viaBot, anyApp)) {
      throw new ComputerUseError(
        "COMPUTER_USE_APP_PROTECTED",
        viaBot && this.ambleTargetable(false) ? BOT_AMBLE_MESSAGE : PROTECTED_MESSAGE,
      );
    }
  }

  /**
   * The owner switched Amble control on, and computer use itself is on. A Bot also needs the
   * separate Bots switch.
   */
  private ambleTargetable(viaBot: boolean, anyApp = false): boolean {
    const settings = this.dependencies.readSettings();
    const control = ambleControlOf(settings);
    return settings.enabled && control.enabled && (!viaBot || control.bots || anyApp);
  }

  /** The name test for the policy, only for a caller that may target Amble at all. */
  private ambleNameFor(viaBot: boolean, anyApp = false): ((app: string) => boolean) | undefined {
    return this.ambleTargetable(viaBot, anyApp) ? this.isAmbleName : undefined;
  }

  /** Amble's own names, not the helper's: the helper is refused before this matters. */
  private readonly isAmbleName = (app: string): boolean =>
    !isHelperDesktopAppName(app) && isOwnedDesktopAppName(app, this.ownedIdentity());

  /**
   * Refuses while any approval waits for the person, in this feature or elsewhere. The card is
   * drawn in the Amble window an agent would be clicking, and an operating-system click cannot be
   * told from the person's own, so nothing may reach Amble until the card is gone.
   */
  private assertNoPendingApproval(): void {
    if (this.hasPendingApproval()) {
      throw new ComputerUseError("COMPUTER_USE_APPROVAL_PENDING", APPROVAL_PENDING_MESSAGE);
    }
  }

  /**
   * Admission for an agent action that targets Amble: the person approves this one action here,
   * before it runs and never during it. Talk, it clicks has no conversation to show a card in; its
   * own confirmation is the card, and it says so with `ownerApproved`.
   */
  private async admitAmble(
    callerAgentId: string,
    app: string,
    call: { canShowCard: boolean; ownerApproved: boolean; action: string },
  ): Promise<void> {
    this.assertNoPendingApproval();
    const level = this.control.stopLevel(callerAgentId);
    if (!call.canShowCard && !call.ownerApproved) {
      throw new ComputerUseError("COMPUTER_USE_APP_NOT_ALLOWED", AMBLE_NOT_APPROVED_MESSAGE);
    }
    if (call.canShowCard) {
      const answer = await this.accessRequests.request({
        agentId: callerAgentId,
        app,
        once: true,
        action: call.action,
      });
      if (answer.status !== "allowed") {
        throw new ComputerUseError("COMPUTER_USE_APP_NOT_ALLOWED", AMBLE_NOT_APPROVED_MESSAGE);
      }
    }
    if (!ambleControlOf(this.dependencies.readSettings()).enabled) {
      throw new ComputerUseError("COMPUTER_USE_APP_PROTECTED", PROTECTED_MESSAGE);
    }
    // This approval is the owner's Allow for this action, so a Stop before it is answered for.
    this.control.resume(callerAgentId, app, level);
    this.assertNoPendingApproval();
  }

  /** True while any owner approval waits on this computer. */
  hasPendingApproval(): boolean {
    return (
      this.accessRequests.hasPending() ||
      this.dependencies.hasPendingOwnerApproval?.() === true ||
      this.approvalSources.some((source) => source())
    );
  }

  /**
   * Records agent input that did not come through this service but can reach the Amble window:
   * agent control through remote desktop (ADR-0165).
   */
  noteDesktopInput(): void {
    this.lastAmbleInputAt = this.now();
  }

  /**
   * True while agent input may be reaching Amble, or did within `windowMs`. A Stop does not clear
   * it: a click already sent can still be on its way.
   */
  isAmbleUnderControl(windowMs: number = COMPUTER_CONTROL_ACTIVE_MS): boolean {
    return this.ambleInFlight > 0 || this.now() - this.lastAmbleInputAt < windowMs;
  }

  /** Whether a typed name is Amble's own, for a settings check. */
  isAmbleAppName(app: string): boolean {
    return this.isAmbleName(app);
  }

  /**
   * Refuse an app-access request that names Amble or only a window title, so the card cannot
   * invite the owner to allow something no computer-control call could ever target.
   */
  private async inspectAccessRequest(
    callerAgentId: string,
    app: string,
    viaBot: boolean,
  ): Promise<AppAccessResult | null> {
    if (isHelperDesktopAppName(app)) {
      return { status: "unavailable", app, reason: "protected_app" };
    }
    if (isOwnedDesktopAppName(app, this.ownedIdentity())) {
      // Amble asks on each action, so a list entry would change nothing.
      const reason = this.ambleTargetable(viaBot) ? "ask_each_time" : "protected_app";
      return { status: "unavailable", app, reason };
    }
    if (this.platform !== "win32") return null;
    let running: RunningDesktopApp[] | null;
    try {
      running = await this.listRunningApps(callerAgentId);
    } catch {
      // The request itself grants nothing; the call it enables still resolves the identity.
      return null;
    }
    if (!running) return null;
    const target = resolveDesktopAppTarget({
      requested: app,
      running,
      owned: this.ownedIdentity(),
      allowAmble: this.ambleTargetable(viaBot),
    });
    if (target.ok) return null;
    const reason = ACCESS_REFUSAL_REASONS[target.reason] ?? null;
    return reason ? { status: "unavailable", app, reason } : null;
  }

  /** Records the agents that started this one, nearest first. */
  private async trackAncestors(callerAgentId: string): Promise<void> {
    const seen = new Set([callerAgentId]);
    let current = callerAgentId;
    while (seen.size <= MAX_AGENT_ANCESTORS) {
      const parent = await this.dependencies.parentOf?.(current);
      if (!parent || seen.has(parent)) break;
      seen.add(parent);
      current = parent;
    }
    seen.delete(callerAgentId);
    this.control.track(callerAgentId, [...seen]);
  }

  private async askToContinue(callerAgentId: string, app: string): Promise<void> {
    const level = this.control.stopLevel(callerAgentId);
    const answer = await this.accessRequests.request({ agentId: callerAgentId, app, resume: true });
    if (answer.status !== "allowed") {
      throw new ComputerUseError("COMPUTER_USE_STOPPED", STOPPED_MESSAGE);
    }
    this.control.resume(callerAgentId, app, level);
  }

  /** One helper call. A Stop pressed at any point turns it into a stopped refusal. */
  private async callHelper(
    callerAgentId: string,
    ocuTool: string,
    input: unknown,
    action: ComputerControlAction | null,
    beforeSend: () => void,
  ): Promise<unknown> {
    const assertNotStopped = () => {
      if (action?.stopped()) throw new ComputerUseError("COMPUTER_USE_STOPPED", STOPPED_MESSAGE);
    };
    let result: unknown;
    try {
      const session = await this.sessionFor(callerAgentId);
      // A Stop during session startup found nothing to close, so this one is closed here.
      if (action?.stopped()) await this.closeSession(callerAgentId);
      assertNotStopped();
      beforeSend();
      result = await session.transport.callTool(ocuTool, normalizeArguments(input));
    } catch (error) {
      assertNotStopped();
      throw error;
    }
    assertNotStopped();
    return result;
  }

  /**
   * Ask the local owner to allow one app. Waits for the answer, so the caller is the
   * agent's own tool call. Applies the same platform and per-agent gates as `call`.
   */
  async requestAppAccess(
    callerAgentId: string,
    input: { app: string; reason?: string },
  ): Promise<AppAccessResult> {
    this.assertUsable();
    const support = this.support();
    if (!support.supported) {
      throw new ComputerUseError(
        "COMPUTER_USE_UNSUPPORTED_OS",
        `Computer use needs macOS ${support.minimumMacosVersion ?? COMPUTER_USE_MINIMUM_MACOS} or later on this computer.`,
      );
    }
    const viaBot = await this.assertAgentAllowed(callerAgentId);
    // So a Stop above this agent also withdraws the question it is waiting on.
    await this.trackAncestors(callerAgentId);
    const refusal = await this.inspectAccessRequest(callerAgentId, input.app, viaBot);
    if (refusal) return refusal;
    return this.accessRequests.request({ agentId: callerAgentId, ...input });
  }

  /** Refuses an agent the host keeps off the desktop; true for a Bot the owner switched on. */
  private async assertAgentAllowed(callerAgentId: string, lifted = false): Promise<boolean> {
    if (
      this.dependencies.isAgentAllowed &&
      !(await this.dependencies.isAgentAllowed(callerAgentId))
    ) {
      if (lifted || (await this.dependencies.isBotSwitchedOn?.(callerAgentId))) return true;
      throw new ComputerUseError(
        "COMPUTER_USE_AGENT_NOT_ALLOWED",
        "This agent is not allowed to control the desktop. Start the task in a project agent instead.",
      );
    }
    return false;
  }

  /** Close one agent's helper session, if any. */
  async closeSession(callerAgentId: string): Promise<void> {
    const session = this.sessions.get(callerAgentId);
    if (!session) return;
    this.sessions.delete(callerAgentId);
    clearTimeout(session.idleTimer);
    await session.transport.close();
  }

  async dispose(): Promise<void> {
    this.disposed = true;
    const sessions = [...this.sessions.values()];
    this.sessions.clear();
    for (const session of sessions) {
      clearTimeout(session.idleTimer);
      await session.transport.close();
    }
  }

  private assertUsable(): void {
    if (this.disposed) {
      throw new ComputerUseError(
        "COMPUTER_USE_HELPER_UNAVAILABLE",
        "Computer use is shutting down on this computer.",
      );
    }
  }

  private async sessionFor(callerAgentId: string): Promise<BoundSession> {
    const existing = this.sessions.get(callerAgentId);
    if (existing) {
      this.touch(existing);
      return existing;
    }
    if (this.sessions.size >= COMPUTER_USE_MAX_SESSIONS) {
      await this.evictLeastRecentlyUsed();
    }
    const transport = await this.createTransport();
    const session: BoundSession = {
      transport,
      lastUsedAt: this.now(),
      idleTimer: this.scheduleIdleClose(callerAgentId),
    };
    this.sessions.set(callerAgentId, session);
    return session;
  }

  private touch(session: BoundSession): void {
    session.lastUsedAt = this.now();
    clearTimeout(session.idleTimer);
  }

  private scheduleIdleClose(callerAgentId: string): NodeJS.Timeout {
    const timer = setTimeout(() => {
      void this.closeSession(callerAgentId).catch((error) => {
        this.logger.warn({ error }, "computer-use idle session close failed");
      });
    }, COMPUTER_USE_IDLE_MS);
    if (typeof timer.unref === "function") timer.unref();
    return timer;
  }

  private async evictLeastRecentlyUsed(): Promise<void> {
    let oldestId: string | undefined;
    let oldestAt = Number.POSITIVE_INFINITY;
    for (const [agentId, session] of this.sessions) {
      if (session.lastUsedAt < oldestAt) {
        oldestAt = session.lastUsedAt;
        oldestId = agentId;
      }
    }
    if (oldestId !== undefined) await this.closeSession(oldestId);
  }

  private now(): number {
    return this.dependencies.now?.() ?? Date.now();
  }
}

const RESULT_IDENTITY = /^App=(.*) \(pid (\d+)\)$/m;

/**
 * The helper answers an app query with `App=<name> (pid N)`. The pid is what Amble pinned, but a
 * process that exited between the running-app list and the call makes the helper fall through to
 * its window-title path. Refuse a result that names a different process instead of handing it to
 * the model, even though the action itself also carries `expected_pid`.
 */
function assertResultIdentity(raw: unknown, app: string, pid: number): void {
  // An error result is a failure; its message is safe and the caller may act on it.
  const text = readOcuText(raw);
  if (text === null) return;
  const match = RESULT_IDENTITY.exec(text);
  if (
    match &&
    Number(match[2]) === pid &&
    normalizeDesktopAppName(match[1] ?? "") === normalizeDesktopAppName(app)
  ) {
    return;
  }
  throw new ComputerUseError(
    "COMPUTER_USE_APP_IDENTITY_UNAVAILABLE",
    `The application changed while the action was being sent, so the result was refused. Call desktop_get_app_state again.`,
  );
}

function desktopTargetError(reason: DesktopAppRefusal, requested: string): ComputerUseError {
  switch (reason) {
    case "owned_by_amble":
      return new ComputerUseError("COMPUTER_USE_APP_PROTECTED", PROTECTED_MESSAGE);
    case "title_only":
      return new ComputerUseError(
        "COMPUTER_USE_APP_NOT_RUNNING",
        `"${requested}" matches a window title, not a running application. Window titles are not applications; call desktop_list_apps and use an application name it reports.`,
      );
    case "not_running":
      return new ComputerUseError(
        "COMPUTER_USE_APP_NOT_RUNNING",
        `"${requested}" is not a running application on this computer. Call desktop_list_apps and use an application name it reports; opening the app first is what makes it controllable.`,
      );
    default:
      return new ComputerUseError(
        "COMPUTER_USE_APP_IDENTITY_UNAVAILABLE",
        `Amble could not tell which application "${requested}" is, so the action was refused.`,
      );
  }
}

/** Forward the model's arguments unchanged; the helper validates its own fields. */
function normalizeArguments(input: unknown): Record<string, unknown> {
  if (typeof input !== "object" || input === null || Array.isArray(input)) return {};
  return input as Record<string, unknown>;
}

function normalizeResult(raw: unknown): ComputerUseResult {
  if (typeof raw === "object" && raw !== null) {
    const record = raw as { content?: unknown; isError?: unknown };
    const content = Array.isArray(record.content)
      ? (record.content.filter(isContentBlock) as ComputerUseResult["content"])
      : [];
    const result: ComputerUseResult = { content };
    if (record.isError === true) result.isError = true;
    return result;
  }
  return { content: [{ type: "text", text: String(raw) }] };
}

function isContentBlock(value: unknown): boolean {
  return (
    typeof value === "object" &&
    value !== null &&
    typeof (value as { type?: unknown }).type === "string"
  );
}

/**
 * `list_apps` is the one call that does not require an allowlisted app, so it
 * must say which apps are allowed. Without this the model would see every
 * running app and assume all of them are usable.
 */
function withAllowlistNote(
  raw: unknown,
  settings: ComputerUseSettings,
  anyApp: boolean,
): ComputerUseResult {
  const appAllowlist = settings.appAllowlist;
  const amble = ambleControlOf(settings);
  const result = normalizeResult(raw);
  if (anyApp) {
    result.content = [
      ...result.content,
      { type: "text", text: `Any application may be controlled. ${ambleNote(amble)}` },
    ];
    return result;
  }
  const note =
    appAllowlist.length === 0
      ? "No applications are allowlisted on this computer, so every app-scoped tool will be refused."
      : `Allowlisted applications: ${appAllowlist.join(", ")}. Do not control apps that are not in this list.`;
  result.content = [
    ...result.content,
    {
      type: "text",
      text: `${note} ${ambleNote(amble)} ${REQUEST_ACCESS_HINT}`,
    },
  ];
  return result;
}

function ambleNote(amble: ReturnType<typeof ambleControlOf>): string {
  if (!amble.enabled) return "Amble itself and its approval prompts can never be controlled.";
  return "Amble can be controlled only when the person approves each action, and never while an approval is waiting. The helper itself can never be controlled.";
}

const MAX_ACTION_DESCRIPTION = 400;

/** What the person is approving: the tool and its arguments, cut off visibly when long. */
function describeAmbleAction(name: string, input: unknown): string {
  const { app: _app, ...args } = normalizeArguments(input);
  const text = `${name.replace(/^desktop_/, "").replace(/_/g, " ")} ${JSON.stringify(args)}`;
  return text.length > MAX_ACTION_DESCRIPTION
    ? `${text.slice(0, MAX_ACTION_DESCRIPTION)}… (cut off, ${text.length} characters)`
    : text;
}
