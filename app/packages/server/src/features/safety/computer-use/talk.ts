/**
 * Talk, it clicks: runs one short spoken or typed request on this computer through Amble's
 * existing computer-use permissions and helper. Dry-run captures the app and plans with no
 * input posted. Live gates every step: allow, confirm (one per-action approval bound to this
 * exact plan with a one-use token) or deny (never runs). A Stop ends what is running and
 * invalidates every waiting confirmation.
 *
 * Adapted from Hermes Conduit desktop (MIT, Copyright (c) 2026 Hermes Conduit), src/main/talkClick.ts.
 * See legal/third-party-notices.txt.
 */
import { randomUUID } from "node:crypto";
import { spawn } from "node:child_process";
import { OWNER_TALK_CALLER, type ComputerUseResult } from "./service.js";
import type { ComputerUseStatus } from "./service.js";
import {
  describeAction,
  gate,
  InstantError,
  planIntent,
  routeUtterance,
  scrollKeys,
  type TalkAction,
  type Verdict,
} from "./talk-click.js";

export type TalkMode = "dry-run" | "live";
export type TalkStepVerdict = Verdict["verdict"];

export interface TalkStepView {
  description: string;
  action: TalkAction;
  verdict: TalkStepVerdict;
  reason: string;
  ran: boolean;
}

export interface TalkResponse {
  ok: boolean;
  route: "instant" | "chat";
  mode: TalkMode;
  status?: "preview" | "needs-confirmation" | "done" | "denied" | "error";
  app?: string;
  steps: TalkStepView[];
  message: string;
  confirmation?: { token: string; actions: string[]; reasons: string[] };
}

export interface TalkComputerUse {
  status(): ComputerUseStatus;
  callAsOwner(
    name: string,
    input: unknown,
    options?: { ownerApproved?: boolean },
  ): Promise<ComputerUseResult>;
  checkOwnerApp(app: string): void;
  /** Amble in Always ask mode: every command needs the owner's confirmation first. */
  ownerAppNeedsApproval?(app: string): boolean;
  /** Registers a source of waiting owner approvals, so no agent can act on Amble while one waits. */
  addApprovalSource?(source: () => boolean): void;
  stopControl(callerAgentId: string): Promise<boolean>;
}

export interface TalkServiceDependencies {
  service: TalkComputerUse;
  platform?: NodeJS.Platform;
  now?: () => number;
  launchApp?: (app: string) => Promise<void>;
  confirmationTtlMs?: number;
  callerId?: string;
}

interface PendingConfirmation {
  command: string;
  app: string;
  steps: TalkStepView[];
  at: number;
  epoch: number;
}

const DEFAULT_CONFIRMATION_TTL_MS = 5 * 60_000;
const MAX_COMMAND_CHARS = 2100;
const MAX_APP_CHARS = 120;

export function isInstantCommand(text: string) {
  return routeUtterance(text).route === "instant";
}

/** Opens an allowlisted application with the computer's normal launcher. */
export function launchApplication(
  app: string,
  platform: NodeJS.Platform = process.platform,
): Promise<void> {
  return new Promise((resolve, reject) => {
    let command: string;
    let args: string[];
    if (platform === "darwin") {
      command = "open";
      args = ["-a", app];
    } else if (platform === "win32") {
      command = process.env.ComSpec ?? "cmd.exe";
      args = ["/d", "/s", "/c", `start "" "${app.replace(/"/g, "")}"`];
    } else {
      command = "gtk-launch";
      args = [app];
    }
    const child = spawn(command, args, { detached: true, stdio: "ignore", windowsHide: true });
    child.once("error", reject);
    child.once("spawn", () => {
      child.unref();
      resolve();
    });
  });
}

function resultMessage(result: ComputerUseResult): string | null {
  const text = result.content
    .map((block) => (typeof block.text === "string" ? block.text : ""))
    .filter(Boolean)
    .join("\n")
    .trim();
  if (result.isError) return text || "The action failed.";
  return null;
}

export class TalkService {
  private readonly service: TalkComputerUse;
  private readonly platform: NodeJS.Platform;
  private readonly now: () => number;
  private readonly launchApp: (app: string) => Promise<void>;
  private readonly confirmationTtlMs: number;
  private readonly callerId: string;
  private readonly pending = new Map<string, PendingConfirmation>();
  private readonly memory = { lastScroll: null as { at: number; notches: number } | null };
  private epoch = 0;

  constructor(deps: TalkServiceDependencies) {
    this.service = deps.service;
    this.platform = deps.platform ?? process.platform;
    this.now = deps.now ?? Date.now;
    this.launchApp = deps.launchApp ?? ((app) => launchApplication(app, this.platform));
    this.confirmationTtlMs = deps.confirmationTtlMs ?? DEFAULT_CONFIRMATION_TTL_MS;
    // The confirmation card is drawn in the Amble window, so it counts as a waiting approval.
    deps.service.addApprovalSource?.(() => this.pending.size > 0);
    this.callerId = deps.callerId ?? OWNER_TALK_CALLER;
  }

  async request(input: { command: string; app: string; mode: TalkMode }): Promise<TalkResponse> {
    const command = input.command.trim().slice(0, MAX_COMMAND_CHARS);
    const app = input.app.trim().slice(0, MAX_APP_CHARS);
    const mode = input.mode;
    const base = { route: "instant" as const, mode, app, steps: [] as TalkStepView[] };
    if (!command || !app) {
      return { ...base, ok: false, status: "error", message: "Write a command and an app first." };
    }
    const routed = routeUtterance(command, {
      lastScroll: this.memory.lastScroll,
      now: this.now(),
      platform: this.platform,
    });
    if (routed.route === "chat") {
      return {
        route: "chat",
        mode,
        steps: [],
        ok: true,
        message: "Not an instant command. Paste it into an Amble chat to continue.",
      };
    }
    try {
      const actions = planIntent(routed.intent);
      const needsApproval = this.service.ownerAppNeedsApproval?.(app) === true;
      if (needsApproval) {
        // Reading Amble is itself an action it asks about, so only validate the target here.
        this.service.checkOwnerApp(app);
      } else if (routed.intent.kind !== "open") {
        // A read of the app: validates the allowlist, platform and app identity, posts no input.
        const capture = await this.service.callAsOwner("desktop_get_app_state", { app });
        const failed = resultMessage(capture);
        if (failed) return { ...base, ok: false, status: "error", message: failed };
      } else {
        this.service.checkOwnerApp(String(actions[0]!.args.app));
      }
      const steps: TalkStepView[] = actions.map((action) => {
        const gated = gate(action, { platform: this.platform });
        const verdict =
          needsApproval && gated.verdict === "allow"
            ? { verdict: "confirm" as const, reason: "Amble asks before every action" }
            : gated;
        return {
          description: describeAction(action),
          action,
          verdict: verdict.verdict,
          reason: verdict.reason,
          ran: false,
        };
      });
      if (mode === "dry-run") {
        const lines = steps.map((step) =>
          step.verdict === "allow"
            ? step.description
            : step.verdict === "deny"
              ? `${step.description} (refused: ${step.reason})`
              : `${step.description} (would ask: ${step.reason})`,
        );
        return {
          ...base,
          steps,
          ok: true,
          status: "preview",
          message: `Dry run in ${app}, nothing posted: ${lines.join("; ")}`,
        };
      }
      const denied = steps.find((step) => step.verdict === "deny");
      if (denied) {
        return {
          ...base,
          steps,
          ok: false,
          status: "denied",
          message: `Refused: ${denied.reason}.`,
        };
      }
      if (steps.some((step) => step.verdict === "confirm")) {
        const token = randomUUID();
        this.pending.set(token, { command, app, steps, at: this.now(), epoch: this.epoch });
        return {
          ...base,
          steps,
          ok: false,
          status: "needs-confirmation",
          message: `Confirm before running: ${steps
            .filter((step) => step.verdict === "confirm")
            .map((step) => `${step.description} (${step.reason})`)
            .join("; ")}`,
          confirmation: {
            token,
            actions: steps.map((step) => step.description),
            reasons: steps.filter((step) => step.verdict === "confirm").map((step) => step.reason),
          },
        };
      }
      return await this.execute(base, steps, this.epoch, false);
    } catch (error) {
      if (error instanceof InstantError) {
        return { ...base, ok: false, status: "denied", message: error.message };
      }
      const message = error instanceof Error ? error.message : String(error);
      return { ...base, ok: false, status: "error", message };
    }
  }

  async confirm(token: string, approve: boolean): Promise<TalkResponse> {
    const pending = this.pending.get(token);
    this.pending.delete(token);
    if (!pending) {
      return {
        ok: false,
        route: "instant",
        mode: "live",
        status: "denied",
        steps: [],
        message: "That confirmation has expired or was already used.",
      };
    }
    const base = {
      route: "instant" as const,
      mode: "live" as const,
      app: pending.app,
      steps: pending.steps.map((step) => ({ ...step, ran: false })),
    };
    if (this.now() - pending.at > this.confirmationTtlMs || pending.epoch !== this.epoch) {
      return { ...base, ok: false, status: "denied", message: "That confirmation has expired." };
    }
    if (!approve) {
      return {
        ...base,
        ok: false,
        status: "denied",
        message: "Not done: it wasn't confirmed.",
      };
    }
    return await this.execute(base, pending.steps, pending.epoch, true);
  }

  async stop(): Promise<{ ok: true }> {
    this.epoch += 1;
    this.pending.clear();
    this.memory.lastScroll = null;
    await this.service.stopControl(this.callerId).catch(() => false);
    return { ok: true };
  }

  dispose(): void {
    this.epoch += 1;
    this.pending.clear();
  }

  private async execute(
    base: { route: "instant"; mode: TalkMode; app: string; steps: TalkStepView[] },
    steps: TalkStepView[],
    epoch: number,
    ownerApproved: boolean,
  ): Promise<TalkResponse> {
    const out = steps.map((step) => ({ ...step, ran: false }));
    const stillCurrent = () => this.epoch === epoch;
    for (const step of out) {
      if (!stillCurrent()) {
        return { ...base, steps: out, ok: false, status: "denied", message: "Stopped." };
      }
      step.ran = true;
      try {
        const failure = await this.runAction(step.action, base.app, ownerApproved);
        if (failure) {
          step.ran = step.action.action !== "scroll";
          return { ...base, steps: out, ok: false, status: "error", message: failure };
        }
      } catch (error) {
        return {
          ...base,
          steps: out,
          ok: false,
          status: "error",
          message: error instanceof Error ? error.message : String(error),
        };
      }
    }
    return {
      ...base,
      steps: out,
      ok: true,
      status: "done",
      message: `Done in ${base.app}: ${out.map((step) => step.description).join("; ")}`,
    };
  }

  private async runAction(
    action: TalkAction,
    app: string,
    ownerApproved: boolean,
  ): Promise<string | null> {
    const options = { ownerApproved };
    switch (action.action) {
      case "type": {
        const result = await this.service.callAsOwner(
          "desktop_type_text",
          {
            app,
            text: String(action.args.text ?? ""),
          },
          options,
        );
        return resultMessage(result);
      }
      case "key": {
        const result = await this.service.callAsOwner(
          "desktop_press_key",
          {
            app,
            key: String(action.args.keys ?? ""),
          },
          options,
        );
        return resultMessage(result);
      }
      case "scroll": {
        for (const key of scrollKeys(action)) {
          const result = await this.service.callAsOwner("desktop_press_key", { app, key }, options);
          const failed = resultMessage(result);
          if (failed) return failed;
        }
        const direction = String(action.args.direction) === "up" ? -1 : 1;
        const notches =
          typeof action.args.pages === "number"
            ? direction * Math.max(1, Math.round(Math.abs(action.args.pages) * 4))
            : direction * Number(action.args.notches ?? 3);
        this.memory.lastScroll = { at: this.now(), notches };
        return null;
      }
      case "launch_app": {
        const target = String(action.args.app ?? "");
        this.service.checkOwnerApp(target);
        await this.launchApp(target);
        return null;
      }
      default:
        return "That action is unavailable.";
    }
  }
}
