import type { Logger } from "pino";
import {
  ComputerUseAppAccessRequests,
  type AppAccessEvent,
  type AppAccessResult,
} from "./access-requests.js";
import { ComputerControlState, type ComputerControlAction } from "./control.js";
import { ComputerUseError } from "./errors.js";
import {
  createStdioOcuTransport,
  resolveOcuLaunch,
  type OcuTransport,
  type OcuTransportFactory,
} from "./ocu-transport.js";
import { decideComputerUseCall, REQUEST_ACCESS_HINT } from "./policy.js";
import type { ComputerUseSettings } from "./settings.js";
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
   * Per-agent admission. Used to keep background Chords/Song bots off the
   * desktop even while the host owner has the switch on. Absent means allow.
   */
  isAgentAllowed?: (agentId: string) => Promise<boolean>;
  /**
   * Whether the local Owner switched this Bot on for this Windows computer (ADR-0398). Consulted
   * only for an agent `isAgentAllowed` refused. Absent means no Bot.
   */
  isBotSwitchedOn?: (agentId: string) => Promise<boolean>;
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
  /** Test seam for the OS eligibility gate. */
  resolveSupport?: () => ComputerUseSupport;
  /** Test seam. Defaults to a stdio session against the real helper. */
  createTransport?: OcuTransportFactory;
  /** Test seam. Defaults to PATH/`LYRE_COMPUTER_USE_PATH` detection. */
  resolveLaunch?: () => ReturnType<typeof resolveOcuLaunch>;
  now?: () => number;
}

export const COMPUTER_USE_IDLE_MS = 5 * 60_000;
export const COMPUTER_USE_MAX_SESSIONS = 8;
/** How far up a chain of subagents a Stop is looked for. */
const MAX_AGENT_ANCESTORS = 32;

const STOPPED_MESSAGE =
  "The person stopped computer control for this agent or the agent that started it. Do not retry or reach the app another way. Tell them what is unfinished; your next desktop action asks them again.";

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

  constructor(private readonly dependencies: ComputerUseServiceDependencies) {
    this.logger = dependencies.logger.child({ module: "computer-use" });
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
   * desktop when the switch is off or the app is not allowlisted.
   */
  async call(callerAgentId: string, name: string, input: unknown): Promise<ComputerUseResult> {
    this.assertUsable();
    const support = this.support();
    if (!support.supported) {
      throw new ComputerUseError(
        "COMPUTER_USE_UNSUPPORTED_OS",
        `Computer use needs macOS ${support.minimumMacosVersion ?? COMPUTER_USE_MINIMUM_MACOS} or later on this computer.`,
      );
    }
    await this.assertAgentAllowed(callerAgentId);
    let settings = this.dependencies.readSettings();
    let decision = decideComputerUseCall(settings, name, input);

    if (decision.app) {
      await this.trackAncestors(callerAgentId);
      if (this.control.isStopped(callerAgentId, decision.app)) {
        await this.askToContinue(callerAgentId, decision.app);
        // The answer can take minutes, so the switch and the allowlist are read again.
        this.assertUsable();
        settings = this.dependencies.readSettings();
        decision = decideComputerUseCall(settings, name, input);
        // A newer Stop than the one just answered still holds.
        if (decision.app && this.control.isStopped(callerAgentId, decision.app))
          throw new ComputerUseError("COMPUTER_USE_STOPPED", STOPPED_MESSAGE);
      }
    }

    const action = decision.app ? this.control.begin(callerAgentId, decision.app) : null;
    let result: unknown;
    try {
      result = await this.callHelper(callerAgentId, decision.ocuTool, input, action);
    } finally {
      action?.end();
    }

    if (decision.ocuTool === "list_apps") {
      return withAllowlistNote(result, settings.appAllowlist);
    }
    this.logger.info(
      { tool: decision.ocuTool, app: decision.app, agentId: callerAgentId },
      "computer-use call completed",
    );
    return normalizeResult(result);
  }

  /** The application this agent is controlling now, or null. */
  controlling(callerAgentId: string): string | null {
    if (this.disposed || !this.dependencies.readSettings().enabled) return null;
    return this.control.controlling(callerAgentId);
  }

  /**
   * The person's Stop, for this agent and the agents it started. Anything they have in flight is
   * answered stopped, their helper sessions end, and their next actions ask the person again.
   * False when none of them ever acted here.
   */
  async stopControl(callerAgentId: string): Promise<boolean> {
    const covered = this.control.stop(callerAgentId);
    if (covered.length === 0) return false;
    this.logger.info(
      { agentId: callerAgentId, agents: covered.length },
      "computer-use control stopped by the person",
    );
    for (const agentId of covered) this.accessRequests.dispose(agentId);
    await Promise.all(
      covered.map((agentId) =>
        this.closeSession(agentId).catch((error) => {
          this.logger.warn({ error }, "computer-use session close after stop failed");
        }),
      ),
    );
    return true;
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
    await this.assertAgentAllowed(callerAgentId);
    // So a Stop above this agent also withdraws the question it is waiting on.
    await this.trackAncestors(callerAgentId);
    return this.accessRequests.request({ agentId: callerAgentId, ...input });
  }

  private async assertAgentAllowed(callerAgentId: string): Promise<void> {
    if (
      this.dependencies.isAgentAllowed &&
      !(await this.dependencies.isAgentAllowed(callerAgentId))
    ) {
      if (await this.dependencies.isBotSwitchedOn?.(callerAgentId)) return;
      throw new ComputerUseError(
        "COMPUTER_USE_AGENT_NOT_ALLOWED",
        "This agent is not allowed to control the desktop. Start the task in a project agent instead.",
      );
    }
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
function withAllowlistNote(raw: unknown, appAllowlist: string[]): ComputerUseResult {
  const result = normalizeResult(raw);
  const note =
    appAllowlist.length === 0
      ? "No applications are allowlisted on this computer, so every app-scoped tool will be refused."
      : `Allowlisted applications: ${appAllowlist.join(", ")}. Do not control apps that are not in this list.`;
  result.content = [...result.content, { type: "text", text: `${note} ${REQUEST_ACCESS_HINT}` }];
  return result;
}
