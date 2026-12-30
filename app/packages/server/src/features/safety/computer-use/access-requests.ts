import { randomUUID } from "node:crypto";
import {
  ambleControlOf,
  isAppAllowlisted,
  MAX_ALLOWED_APPS,
  MAX_APP_NAME_LENGTH,
  normalizeAppName,
  normalizeComputerUseSettings,
  type ComputerUseSettings,
} from "./settings.js";

export const APP_ACCESS_REQUEST_TTL_MS = 5 * 60_000;
/** How long an issued id stays recognizable, so a late or duplicate answer is still consumed here. */
const KNOWN_REQUEST_TTL_MS = 15 * 60_000;
const MAX_KNOWN_REQUESTS = 1024;
const MAX_REASON_LENGTH = 200;
// eslint-disable-next-line no-control-regex -- control characters are exactly what is refused.
const CONTROL_CHARACTERS = /[\u0000-\u001f\u007f]/;

/** Everything a client sees. Carries no setting beyond the app the agent named. */
export type AppAccessEvent =
  | {
      type: "requested";
      requestId: string;
      agentId: string;
      app: string;
      reason?: string;
      /** The person stopped this agent and it wants to continue. */
      resume?: true;
      /** One action on Amble: an Allow covers only that action and adds nothing to the list. */
      once?: true;
      /** With `once`, the tool and arguments the Allow is for. */
      action?: string;
    }
  | {
      type: "resolved";
      requestId: string;
      agentId: string;
      app: string;
      state: "allowed" | "denied" | "expired";
    };

export type AppAccessUnavailableReason =
  | "invalid_app"
  | "disabled"
  | "list_full"
  | "request_pending"
  | "no_prompt_surface"
  /** Amble's own windows and processes, which no Allow can make controllable. */
  | "protected_app"
  /** Amble asks on every action, so a list entry would change nothing. */
  | "ask_each_time"
  /** A window title, not a running application the helper can be pinned to. */
  | "not_an_application";

export type AppAccessResult =
  | { status: "already_allowed" | "allowed" | "denied" | "expired"; app: string }
  | { status: "unavailable"; app: string; reason: AppAccessUnavailableReason };

export interface AppAccessPorts {
  readSettings(): ComputerUseSettings;
  /** Persists the host-owned settings. Called only after an owner allowed one app. */
  saveSettings?(settings: ComputerUseSettings): void;
  emit?(agentId: string, event: AppAccessEvent): void;
  /** False when no attached client can render the prompt; the agent is told instead of waiting. */
  hasPromptSurface?(agentId: string): boolean;
  setTimer?: typeof setTimeout;
}

interface Pending {
  agentId: string;
  app: string;
  once: boolean;
  settled: Promise<AppAccessResult>;
  resolve(result: AppAccessResult): void;
  timer: ReturnType<typeof setTimeout>;
}

/**
 * Lets an agent ask the person to add one app to this computer's allowlist.
 *
 * The agent only names the app. The allowlist is written when an owner
 * answers the prompt with Allow, never from the request itself, so asking grants
 * nothing and a request nobody answers changes nothing. Only the exact name the
 * agent asked for can be added by that answer.
 */
export class ComputerUseAppAccessRequests {
  private readonly pending = new Map<string, Pending>();
  private readonly issued = new Map<string, { agentId: string; expiresAt: number }>();
  constructor(private readonly ports: AppAccessPorts) {}

  /** `resume` asks again for an app that is already allowed, after the person pressed Stop. */
  request(input: {
    agentId: string;
    app: string;
    reason?: string;
    resume?: boolean;
    /** Approve one action on Amble. Needs the Amble switch on; never writes the allowlist. */
    once?: boolean;
    action?: string;
  }): Promise<AppAccessResult> {
    // Checked before whitespace collapses, which would turn a newline into a plain space.
    const app = input.app.trim().replace(/\s+/g, " ");
    if (!app || app.length > MAX_APP_NAME_LENGTH || CONTROL_CHARACTERS.test(input.app.trim())) {
      return Promise.resolve({ status: "unavailable", app: "", reason: "invalid_app" });
    }
    const once = input.once === true;
    const answered = answerWithoutAsking(this.ports.readSettings(), app, {
      once,
      resume: input.resume === true,
    });
    if (answered) return Promise.resolve(answered);
    const existing = this.pendingFor(input.agentId);
    if (existing) {
      // Asking again for the same app waits on the same prompt instead of stacking another.
      return normalizeAppName(existing.app) === normalizeAppName(app)
        ? existing.settled
        : Promise.resolve(unavailable(app, "request_pending"));
    }
    if (
      !this.ports.saveSettings ||
      (this.ports.hasPromptSurface && !this.ports.hasPromptSurface(input.agentId))
    ) {
      return Promise.resolve(unavailable(app, "no_prompt_surface"));
    }

    const requestId = randomUUID();
    this.rememberIssued(input.agentId, requestId);
    const setTimer = this.ports.setTimer ?? setTimeout;
    let resolve!: (result: AppAccessResult) => void;
    const settled = new Promise<AppAccessResult>((done) => {
      resolve = done;
    });
    const timer = setTimer(() => {
      if (!this.take(requestId)) return;
      this.emitResolved(input.agentId, requestId, app, "expired");
      resolve({ status: "expired", app });
    }, APP_ACCESS_REQUEST_TTL_MS);
    if (typeof timer === "object" && typeof timer.unref === "function") timer.unref();
    this.pending.set(requestId, { agentId: input.agentId, app, once, settled, resolve, timer });
    const reason = input.reason?.trim().slice(0, MAX_REASON_LENGTH);
    this.ports.emit?.(input.agentId, {
      type: "requested",
      requestId,
      agentId: input.agentId,
      app,
      ...(reason ? { reason } : {}),
      ...(input.resume ? { resume: true as const } : {}),
      ...(once ? { once: true as const } : {}),
      ...(input.action ? { action: input.action } : {}),
    });
    return settled;
  }

  /**
   * Answer from a client. Only an owner may allow; anyone may decline, because
   * declining cannot widen access. Returns false when the id is not a pending request
   * of this agent, or when a non-owner tried to allow (the prompt stays open).
   */
  respond(input: { agentId: string; requestId: string; allow: boolean; owner: boolean }): boolean {
    const peeked = this.pending.get(input.requestId);
    if (!peeked || peeked.agentId !== input.agentId) return false;
    if (input.allow && !input.owner) return false;
    const entry = this.take(input.requestId);
    if (!entry) return false;
    if (!input.allow) {
      this.emitResolved(entry.agentId, input.requestId, entry.app, "denied");
      entry.resolve({ status: "denied", app: entry.app });
      return true;
    }
    if (entry.once) {
      // Still on and still asking: turning the switch off while the card is open allows nothing.
      const control = ambleControlOf(this.ports.readSettings());
      const stillOn = this.ports.readSettings().enabled && control.enabled;
      this.emitResolved(entry.agentId, input.requestId, entry.app, stillOn ? "allowed" : "denied");
      entry.resolve(
        stillOn
          ? { status: "allowed", app: entry.app }
          : { status: "unavailable", app: entry.app, reason: "disabled" },
      );
      return true;
    }
    const added = this.addToAllowlist(entry.app);
    this.emitResolved(entry.agentId, input.requestId, entry.app, added ? "allowed" : "denied");
    entry.resolve(
      added
        ? { status: "allowed", app: entry.app }
        : { status: "unavailable", app: entry.app, reason: "disabled" },
    );
    return true;
  }

  /** True while any app-access or Amble approval card is waiting for an answer, for any agent. */
  hasPending(): boolean {
    return this.pending.size > 0;
  }

  /** True when this service issued the id for that agent, including a settled request. */
  isAppAccessRequest(agentId: string, requestId: string): boolean {
    const issued = this.issued.get(requestId);
    if (!issued) return false;
    if (issued.expiresAt <= Date.now()) {
      this.issued.delete(requestId);
      return false;
    }
    return issued.agentId === agentId;
  }

  /** Drops everything in flight for an agent (archive, close, revoked access). */
  dispose(agentId: string): void {
    // Deleting the visited entry while iterating a Map is safe.
    for (const [id, entry] of this.pending) {
      if (entry.agentId !== agentId) continue;
      this.take(id);
      this.emitResolved(agentId, id, entry.app, "denied");
      entry.resolve({ status: "denied", app: entry.app });
    }
  }

  /**
   * Drops every request in flight. Stop revokes the host grant, so a card left open from before
   * the Stop must not be answerable afterwards for any agent.
   */
  disposeAll(): void {
    for (const [id, entry] of this.pending) {
      this.take(id);
      this.emitResolved(entry.agentId, id, entry.app, "denied");
      entry.resolve({ status: "denied", app: entry.app });
    }
  }

  /** Re-reads the switch so turning computer use off while a prompt is open adds nothing. */
  private addToAllowlist(app: string): boolean {
    const settings = this.ports.readSettings();
    if (!settings.enabled || !this.ports.saveSettings) return false;
    if (isAppAllowlisted(settings, app)) return true;
    const next = normalizeComputerUseSettings({
      enabled: settings.enabled,
      appAllowlist: [...settings.appAllowlist, app],
      ambleControl: settings.ambleControl,
    });
    if (!isAppAllowlisted(next, app)) return false;
    this.ports.saveSettings(next);
    return true;
  }

  private emitResolved(
    agentId: string,
    requestId: string,
    app: string,
    state: "allowed" | "denied" | "expired",
  ): void {
    this.ports.emit?.(agentId, { type: "resolved", requestId, agentId, app, state });
  }

  private pendingFor(agentId: string): Pending | undefined {
    for (const entry of this.pending.values()) {
      if (entry.agentId === agentId) return entry;
    }
    return undefined;
  }

  private rememberIssued(agentId: string, requestId: string): void {
    const now = Date.now();
    for (const [id, entry] of this.issued) {
      if (entry.expiresAt > now) break;
      this.issued.delete(id);
    }
    while (this.issued.size >= MAX_KNOWN_REQUESTS) {
      const oldest = this.issued.keys().next();
      if (oldest.done) break;
      this.issued.delete(oldest.value);
    }
    this.issued.set(requestId, { agentId, expiresAt: now + KNOWN_REQUEST_TTL_MS });
  }

  private take(requestId: string): Pending | undefined {
    const entry = this.pending.get(requestId);
    if (!entry) return undefined;
    clearTimeout(entry.timer);
    this.pending.delete(requestId);
    return entry;
  }
}

/** The answer the switches and the allowlist already give, or null when the person is asked. */
function answerWithoutAsking(
  settings: ComputerUseSettings,
  app: string,
  mode: { once: boolean; resume: boolean },
): AppAccessResult | null {
  if (!settings.enabled) return unavailable(app, "disabled");
  if (mode.once) {
    return ambleControlOf(settings).enabled ? null : unavailable(app, "protected_app");
  }
  return settledByAllowlist(settings, app, mode.resume);
}

/** The answer the allowlist alone already gives, or null when the person has to be asked. */
function settledByAllowlist(
  settings: ComputerUseSettings,
  app: string,
  resume: boolean,
): AppAccessResult | null {
  if (isAppAllowlisted(settings, app)) {
    return resume ? null : { status: "already_allowed", app };
  }
  return settings.appAllowlist.length >= MAX_ALLOWED_APPS ? unavailable(app, "list_full") : null;
}

function unavailable(app: string, reason: AppAccessUnavailableReason): AppAccessResult {
  return { status: "unavailable", app, reason };
}
