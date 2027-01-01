import { randomBytes } from "node:crypto";
import { z } from "zod";
import {
  NATIVE_PREVIEW_CHANNEL_VERSION,
  type NativePreviewInput,
} from "@getpaseo/protocol/native-preview";
import {
  NativePreviewRequirementSchema,
  NativePreviewTargetSchema,
  type NativePreviewRequirement,
  type NativePreviewState,
  type NativePreviewTarget,
  type NativePreviewUpdateMode,
} from "@getpaseo/protocol/native-preview-control";
import type { AgentManager } from "../../../server/agent/agent-manager.js";
import type { AgentWorkflowAccess } from "../../agent-session/agent-workflow-discovery/index.js";
import { AgentPreviewUse } from "./use.js";
import type { NativePreviewLease } from "../../mobile-viewer/client-preview/index.js";
import type {
  createNativeWorkspaceHost,
  NativeListedPreview,
  NativePreviewControlFactory,
  NativePreviewWorkspaceControl,
} from "../native-app-preview/index.js";

type Host = ReturnType<typeof createNativeWorkspaceHost>;

export interface AgentPreviewServiceDependencies {
  /** Access for the person who started the agent, with its placement fence (`current`). */
  resolveAccess(agentId: string): Promise<AgentWorkflowAccess | null>;
  previews: Pick<Host, "factory" | "listPreviews" | "agentAllowed" | "agentChannel">;
  /** The owner's browser tools switch. */
  enabled(): boolean;
  /** The owner's list of agents allowed to use the browser tools. */
  decide(
    caller: { agentId: string; workspaceId: string },
    command: string,
  ): { allowed: true } | { allowed: false; message: string };
  /** Workspace services; web previews are ordinary browser tabs on their proxy URL. */
  listServices(workspaceId: string): Promise<
    Array<{
      scriptName: string;
      type?: string;
      lifecycle: string;
      proxyUrl?: string | null;
      exitCode?: number | null;
      terminalId?: string | null;
    }>
  >;
  logger?: { warn(fields: Record<string, unknown>, message: string): void };
  /** The agent's current turn, or null when idle. Enables the card above its chat. */
  turnId?(agentId: string): string | null;
}

export interface AgentPreviewCaller {
  agentId: string;
  workspaceId: string;
  signal?: AbortSignal;
}

export type AgentPreviewErrorCode =
  | "preview_disabled"
  | "preview_denied"
  | "preview_not_found"
  | "preview_not_running"
  | "preview_view_only"
  | "preview_not_yours"
  | "preview_busy"
  | "preview_unsupported"
  | "preview_failed";

export class AgentPreviewError extends Error {
  constructor(
    readonly code: AgentPreviewErrorCode,
    message: string,
    /** The host's own diagnostic code, when there is one. */
    readonly reason?: string,
  ) {
    super(message);
    this.name = "AgentPreviewError";
  }
}

export interface AgentPreviewSummary {
  preview: string;
  targetId: string | null;
  phase: NativePreviewState["phase"];
  code?: string;
  screen?: { width: number; height: number };
  viewOnly?: boolean;
  startedByYou: boolean;
  canControl: boolean;
}

export interface AgentPreviewListing {
  previews: AgentPreviewSummary[];
  webPreviews: Array<{
    scriptName: string;
    lifecycle: string;
    url: string | null;
    exitCode?: number;
    terminalId?: string;
  }>;
  available?: NativePreviewTarget[];
  notReady?: NativePreviewRequirement[];
}

export interface AgentPreviewLog {
  preview: string;
  targetId: string | null;
  phase: NativePreviewState["phase"];
  code?: string;
  idleStopped?: boolean;
  failedSteps: string[];
  buildIssues: NonNullable<NativePreviewState["buildDiagnostics"]>["issues"];
  console?: NativePreviewState["runtimeConsole"];
}

/** The handle for a preview a client opened without its own id. */
const DEFAULT_PREVIEW = "default";
const LEASE_IDLE_MS = 5 * 60_000;
/** The host holds eight previews in all; agents leave room for people. */
const MAX_AGENT_PREVIEWS = 4;
const ACTIVE_PHASES_DONE = new Set<NativePreviewState["phase"]>(["stopped", "failed"]);

const REFUSED: Record<string, string> = {
  "text-unsupported": "This preview cannot type that text.",
  "text-too-long": "The text is too long to type at once.",
  "text-no-field": "No text field has focus. Tap one first.",
};

/** An input the preview refused is acknowledged, not thrown, so it has to be read. */
function assertAccepted(replies: readonly unknown[] | void): void {
  for (const reply of replies ?? []) {
    if (typeof reply !== "string") continue;
    const { refused } = JSON.parse(reply) as { refused?: string };
    if (refused)
      throw new AgentPreviewError("preview_unsupported", REFUSED[refused] ?? "Input refused.");
  }
}

const REASONS: Record<string, string> = {
  NATIVE_TARGET_DENIED: "The host refused this target for this workspace.",
  NATIVE_PREVIEW_BUSY:
    "Another preview operation holds this workspace or device. Try again shortly.",
  NATIVE_PREVIEW_UNAVAILABLE: "This host cannot run native previews.",
  NATIVE_PREVIEW_FAILED: "The preview operation failed. The daemon log has the cause.",
  ANDROID_INTERACTION_INVALID:
    "This Android preview does not accept that input. Text is limited to letters, digits, spaces and .,!?@_+-/:= and there are no device buttons.",
  ANDROID_INTERACTION_BUSY: "The previous input or screenshot is still running.",
  IOS_CAPTURE_BUSY: "The previous screenshot is still running.",
  IOS_XCTEST_ELEMENTS_UNAVAILABLE:
    "The simulator's input helper is not running, so its elements cannot be read yet. Try preview_screenshot.",
  IOS_XCTEST_ELEMENTS_BUSY: "The previous input is still running.",
  IOS_XCTEST_ELEMENTS_TIMEOUT: "The simulator did not list its elements in time.",
  IOS_XCTEST_INPUT_BUSY: "The previous input is still running.",
  IOS_XCTEST_INPUT_TIMEOUT: "The simulator did not answer the input in time.",
  IOS_XCTEST_INPUT_INVALID:
    "The simulator rejected this input, for example a point off the screen.",
};

/** A bounded diagnostic code from an error chain. Never free text, which may hold host paths. */
export function previewReason(error: unknown): string | undefined {
  let found: string | undefined;
  for (let current = error, depth = 0; current instanceof Error && depth < 4; depth++) {
    const candidates = [(current as { code?: unknown }).code, current.message];
    const code = candidates.find(
      (value): value is string =>
        typeof value === "string" && /^[A-Z][A-Z0-9_]{2,63}$/u.test(value),
    );
    if (code) found = code;
    current = current.cause;
  }
  return found;
}

/** The causes behind a failure, for the host's own log. Never returned to a caller. */
function causeChain(error: unknown): string[] {
  const causes: string[] = [];
  for (let current = error; current !== undefined && causes.length < 4; ) {
    if (!(current instanceof Error)) {
      causes.push(String(current).slice(0, 256));
      break;
    }
    causes.push(`${current.name}: ${current.message}`.slice(0, 256));
    current = current.cause;
  }
  return causes;
}

function failureFrom(error: unknown, action: string): AgentPreviewError {
  if (error instanceof AgentPreviewError) return error;
  const reason = previewReason(error);
  return new AgentPreviewError(
    "preview_failed",
    `${action} failed. ${(reason && REASONS[reason]) || "Check preview_logs for the app's state."}`,
    reason,
  );
}

interface Admitted {
  caller: AgentPreviewCaller;
  access: AgentWorkflowAccess & { principalId: string };
  current(): boolean;
}

interface Owned {
  agentId: string;
  workspaceId: string;
  targetId: string;
  runtime: NativePreviewWorkspaceControl;
  controller: AbortController;
}

type Channel = ReturnType<Host["agentChannel"]>;

interface Held {
  agentId: string;
  workspaceId: string;
  preview: string;
  channel: Channel;
  lease: NativePreviewLease;
  controller: AbortController;
  inputSequence: number;
  frameSequence: number;
  timer?: ReturnType<typeof setTimeout>;
}

const InventorySchema = z.object({
  targets: z.array(NativePreviewTargetSchema).max(32),
  requirements: z.array(NativePreviewRequirementSchema).max(32),
});

interface Visible {
  preview: string;
  entry: NativeListedPreview;
  canControl: boolean;
}

function summarize(item: Visible, startedByYou: boolean): AgentPreviewSummary {
  const { preview, entry, canControl } = item;
  const { state, running } = entry;
  return {
    preview,
    targetId: state.targetId,
    phase: state.phase,
    ...(state.code ? { code: state.code } : {}),
    ...(running ? { screen: running.viewport, viewOnly: running.viewOnly } : {}),
    startedByYou,
    canControl,
  };
}

function webPreview(
  service: Awaited<ReturnType<AgentPreviewServiceDependencies["listServices"]>>[number],
): AgentPreviewListing["webPreviews"][number] {
  return {
    scriptName: service.scriptName,
    lifecycle: service.lifecycle,
    url: service.proxyUrl ?? null,
    ...(typeof service.exitCode === "number" ? { exitCode: service.exitCode } : {}),
    ...(service.terminalId ? { terminalId: service.terminalId } : {}),
  };
}

function toLog({ preview, entry: { state } }: Visible): AgentPreviewLog {
  return {
    preview,
    targetId: state.targetId,
    phase: state.phase,
    ...(state.code ? { code: state.code } : {}),
    ...(state.idleStopped ? { idleStopped: true } : {}),
    failedSteps: (state.buildTimeline?.current?.steps ?? [])
      .filter((step) => step.status === "failed")
      .map((step) => step.step),
    buildIssues: state.buildDiagnostics?.issues ?? [],
    ...(state.runtimeConsole ? { console: state.runtimeConsole } : {}),
  };
}

/**
 * Agent access to app previews. It adds no preview owner and no input path: starting uses the
 * host's control factory, and viewing and input use a channel lease like any viewer's.
 */
export function createAgentPreviewService(deps: AgentPreviewServiceDependencies) {
  const owned = new Map<string, Owned>();
  const leases = new Map<string, Held>();
  let closed = false;
  // One agent start at a time, so two calls cannot both find a target free.
  let starts: Promise<unknown> = Promise.resolve();

  const ownedKey = (workspaceId: string, preview: string) => `${workspaceId}\0${preview}`;
  const use = new AgentPreviewUse((agentId) => deps.turnId?.(agentId) ?? null);
  /** Device names by workspace and target, learned from inspections. */
  const labels = new Map<string, { label: string; platform: string }>();
  const asked = new Set<string>();

  /** Records what the agent drives, and learns the device's name once if nothing has named it. */
  function note(admitted: Admitted, preview: string, targetId: string): void {
    use.note(admitted.caller, { preview, targetId });
    const key = ownedKey(admitted.caller.workspaceId, targetId);
    if (!deps.turnId || labels.has(key) || asked.has(key)) return;
    asked.add(key);
    // Queued with starts, so naming a device never makes the agent's own start busy.
    starts = starts.then(() => inventoryOf(admitted)).catch(() => {});
  }

  async function admit(caller: AgentPreviewCaller, command: string): Promise<Admitted> {
    const identity = { agentId: caller.agentId, workspaceId: caller.workspaceId };
    if (closed || !deps.enabled())
      throw new AgentPreviewError(
        "preview_disabled",
        "Browser tools are turned off on this host, so preview tools are too.",
      );
    const decision = deps.decide(identity, command);
    if (!decision.allowed) throw new AgentPreviewError("preview_denied", decision.message);
    const unavailable = () =>
      new AgentPreviewError(
        "preview_denied",
        "This needs the person who started this agent to be connected to Amble with access to this workspace.",
      );
    const access = await deps.resolveAccess(caller.agentId);
    const { principalId, current: fence } = access ?? {};
    if (
      !access ||
      !fence ||
      !principalId ||
      access.agentId !== caller.agentId ||
      access.workspaceId !== caller.workspaceId
    )
      throw unavailable();
    const current = () =>
      !closed &&
      deps.enabled() &&
      fence("native-preview") &&
      deps.decide(identity, command).allowed;
    if (!current() || !(await access.authorize("native-preview")) || !current())
      throw unavailable();
    return { caller, access: { ...access, principalId }, current };
  }

  function list(admitted: Admitted): Promise<NativeListedPreview[]> {
    const { access, current, caller } = admitted;
    return deps.previews.listPreviews({
      workspaceId: access.workspaceId,
      projectId: access.projectId,
      signal: caller.signal,
      authorize: async () => current() && (await access.authorize("native-preview")) && current(),
    });
  }

  function allows(
    admitted: Admitted,
    targetId: string,
    scriptName: string,
    grant: "view" | "control",
  ): Promise<boolean> {
    return deps.previews.agentAllowed(admitted.access.principalId, {
      projectId: admitted.access.projectId,
      workspaceId: admitted.access.workspaceId,
      targetId,
      scriptName,
      grant,
    });
  }

  const scriptNameFor = (entry: NativeListedPreview) =>
    entry.running?.scriptName ??
    `native-${entry.state.targetId}${entry.previewId ? `-${entry.previewId}` : ""}`;

  /** Previews in this workspace that the originator may at least view. */
  async function visible(admitted: Admitted) {
    const entries = await list(admitted);
    const result: Visible[] = [];
    for (const entry of entries) {
      const targetId = entry.state.targetId;
      const preview = entry.previewId ?? DEFAULT_PREVIEW;
      // A preview with no target yet has nothing to view and names no device.
      if (!targetId) continue;
      if (!(await allows(admitted, targetId, scriptNameFor(entry), "view"))) continue;
      result.push({
        preview,
        entry,
        canControl:
          entry.running?.viewOnly !== true &&
          (await allows(admitted, targetId, scriptNameFor(entry), "control")),
      });
    }
    return result;
  }

  async function find(admitted: Admitted, preview: string) {
    const match = (await visible(admitted)).find((item) => item.preview === preview);
    if (!match)
      throw new AgentPreviewError(
        "preview_not_found",
        `No preview "${preview}" that you may view is in this workspace. Call preview_list.`,
      );
    return match;
  }

  function dropLease(key: string): void {
    const held = leases.get(key);
    if (!held) return;
    leases.delete(key);
    clearTimeout(held.timer);
    held.controller.abort();
    held.lease.close();
  }

  function dropLeases(match: (held: Held) => boolean): void {
    for (const [key, held] of leases) if (match(held)) dropLease(key);
  }

  function keepAlive(key: string, held: Held): void {
    clearTimeout(held.timer);
    held.timer = setTimeout(() => dropLease(key), LEASE_IDLE_MS);
    held.timer.unref?.();
  }

  async function lease(
    admitted: Admitted,
    preview: string,
    grant: "view" | "control",
  ): Promise<{ held: Held; entry: NativeListedPreview }> {
    const { entry, canControl } = await find(admitted, preview);
    const { state, running } = entry;
    if (!running || state.phase !== "launched")
      throw new AgentPreviewError(
        "preview_not_running",
        `The preview is ${state.phase}, not running. Check preview_logs.`,
        state.code,
      );
    if (grant === "control" && running.viewOnly)
      throw new AgentPreviewError(
        "preview_view_only",
        "This device can be viewed, not controlled.",
      );
    if (grant === "control" && !canControl)
      throw new AgentPreviewError(
        "preview_denied",
        "The person who started this agent may view this preview but has no control grant for it.",
      );
    const { agentId, workspaceId } = admitted.caller;
    const key = [agentId, workspaceId, preview, grant].join("\0");
    const existing = leases.get(key);
    if (existing) {
      try {
        existing.lease.assertAuthorized("frame");
        if (!existing.lease.signal.aborted && existing.lease.targetId === running.targetId) {
          keepAlive(key, existing);
          return { held: existing, entry };
        }
      } catch {
        /* The preview was replaced or authority moved on; admit again below. */
      }
      dropLease(key);
    }
    const channel = deps.previews.agentChannel({
      originPrincipalId: admitted.access.principalId,
      current: admitted.current,
    });
    const controller = new AbortController();
    const opened = await channel.open({
      principalId: `agent:${agentId}`,
      target: { workspaceId, scriptName: running.scriptName },
      targetId: running.targetId,
      grant,
      transport: "local",
      signal: controller.signal,
      version: NATIVE_PREVIEW_CHANNEL_VERSION,
    });
    // A concurrent call may have opened the same lease while this one waited.
    dropLease(key);
    const held: Held = {
      agentId,
      workspaceId,
      preview,
      channel,
      lease: opened,
      controller,
      inputSequence: 0,
      frameSequence: 0,
    };
    leases.set(key, held);
    opened.signal.addEventListener(
      "abort",
      () => {
        if (leases.get(key) === held) dropLease(key);
      },
      { once: true },
    );
    keepAlive(key, held);
    return { held, entry };
  }

  async function open(
    admitted: Admitted,
    previewId: string,
    controller: AbortController,
  ): Promise<NativePreviewWorkspaceControl> {
    const factory: NativePreviewControlFactory = deps.previews.factory;
    const { access } = admitted;
    const identity = {
      agentId: admitted.caller.agentId,
      workspaceId: admitted.caller.workspaceId,
    };
    // Outlives the tool call: a rebuild after a source change asks again.
    const authorized = async () =>
      !closed &&
      deps.enabled() &&
      access.current?.("native-preview") === true &&
      deps.decide(identity, "preview_start").allowed &&
      (await access.authorize("native-preview"));
    const runtime = await factory.open({
      workspaceId: access.workspaceId,
      previewId,
      signal: controller.signal,
      authorized,
      authorizedSetup: () => false,
      inactivityRoute: () => "local",
    });
    runtimeWorkspaces.set(runtime, access.workspaceId);
    return runtime;
  }

  const runtimeWorkspaces = new WeakMap<NativePreviewWorkspaceControl, string>();

  function inspectionFlags() {
    const factory: NativePreviewControlFactory = deps.previews.factory;
    return {
      ...(factory.supportsFlutter ? { includeFlutter: true } : {}),
      ...(factory.supportsWatchos ? { includeWatchos: true } : {}),
      ...(factory.supportsWearos ? { includeWearos: true } : {}),
    };
  }

  async function inspect(runtime: NativePreviewWorkspaceControl) {
    const result = await runtime.request({ kind: "inspect", ...inspectionFlags() });
    if (!result.ok)
      throw new AgentPreviewError(
        "preview_failed",
        REASONS[result.code] ?? "The project could not be inspected.",
        result.code,
      );
    const inventory = InventorySchema.parse(result.inventory);
    for (const target of inventory.targets)
      labels.set(ownedKey(runtimeWorkspaces.get(runtime) ?? "", target.id), {
        label: target.label,
        platform: target.platform,
      });
    return inventory;
  }

  /** A short-lived control, only to read what this project can launch. */
  async function inventoryOf(admitted: Admitted) {
    const controller = new AbortController();
    const runtime = await open(
      admitted,
      `agent-inspect-${randomBytes(4).toString("hex")}`,
      controller,
    );
    try {
      return await inspect(runtime);
    } finally {
      await runtime.dispose().catch(() => {});
      controller.abort();
    }
  }

  async function disposeOwned(key: string): Promise<void> {
    const item = owned.get(key);
    if (!item) return;
    owned.delete(key);
    const preview = key.slice(item.workspaceId.length + 1);
    dropLeases((held) => held.workspaceId === item.workspaceId && held.preview === preview);
    try {
      await item.runtime.dispose();
    } finally {
      item.controller.abort();
    }
  }

  function forget(match: (item: Owned) => boolean): Promise<void> {
    const keys = [...owned].filter(([, item]) => match(item)).map(([key]) => key);
    return Promise.all(
      keys.map((key) =>
        disposeOwned(key).catch((error) => {
          deps.logger?.warn(
            { code: "AGENT_PREVIEW_CLEANUP_FAILED", reason: previewReason(error) ?? "unknown" },
            "An agent's preview did not stop cleanly",
          );
        }),
      ),
    ).then(() => undefined);
  }

  /** Previews the host already released (workspace changed, shutdown) are no longer held. */
  function prune(): void {
    for (const [key, item] of owned) if (item.runtime.signal?.aborted) owned.delete(key);
  }

  /** A live preview of the target stays as it is; the agent's own finished one is cleared. */
  async function assertTargetFree(admitted: Admitted, targetId: string): Promise<void> {
    for (const entry of await list(admitted)) {
      if (entry.state.targetId !== targetId) continue;
      const preview = entry.previewId ?? DEFAULT_PREVIEW;
      const key = ownedKey(admitted.caller.workspaceId, preview);
      const mine = owned.get(key)?.agentId === admitted.caller.agentId;
      if (ACTIVE_PHASES_DONE.has(entry.state.phase)) {
        if (mine) await disposeOwned(key);
        continue;
      }
      // Starting again would reinstall over the app someone may be using.
      throw new AgentPreviewError(
        "preview_busy",
        `This target is already ${entry.state.phase} as preview "${preview}". Use that preview; it is not restarted.`,
      );
    }
  }

  async function startPreview(
    admitted: Admitted,
    input: {
      targetId: string;
      updateMode?: NativePreviewUpdateMode;
      variant?: string;
      scheme?: string;
    },
  ) {
    const previewId = `agent-${randomBytes(4).toString("hex")}`;
    if (
      !(await allows(admitted, input.targetId, `native-${input.targetId}-${previewId}`, "control"))
    )
      throw new AgentPreviewError(
        "preview_denied",
        "Starting a preview needs a control grant for this target, which the person who started this agent does not have.",
      );
    await assertTargetFree(admitted, input.targetId);
    if (owned.size >= MAX_AGENT_PREVIEWS)
      throw new AgentPreviewError(
        "preview_busy",
        "Agents already hold the most previews this host allows them. Stop one first.",
      );
    const controller = new AbortController();
    const runtime = await open(admitted, previewId, controller);
    let kept = false;
    try {
      const inventory = await inspect(runtime);
      const target = inventory.targets.find((item) => item.id === input.targetId);
      const notReady = inventory.requirements.filter((item) => item.status !== "ready");
      if (!target)
        throw new AgentPreviewError(
          "preview_not_found",
          [
            `No target "${input.targetId}" here.`,
            `Available: ${inventory.targets.map((item) => item.id).join(", ") || "none"}.`,
            ...notReady.map((item) => `${item.label}: ${item.detail}`),
          ].join(" "),
        );
      if (!admitted.current() || admitted.caller.signal?.aborted)
        throw new AgentPreviewError("preview_denied", "Authority changed before the start.");
      const flags = inspectionFlags();
      const result = await runtime.request({
        kind: "start",
        targetId: target.id,
        ...flags,
        ...(input.updateMode ? { updateMode: input.updateMode } : {}),
        ...(input.variant ? { variant: input.variant } : {}),
        ...(input.scheme ? { scheme: input.scheme } : {}),
      });
      if (!result.ok)
        throw new AgentPreviewError(
          result.code === "NATIVE_PREVIEW_BUSY" ? "preview_busy" : "preview_failed",
          [
            REASONS[result.code] ?? "The preview did not start.",
            ...notReady.map((item) => `${item.label}: ${item.detail}`),
          ].join(" "),
          result.code,
        );
      owned.set(ownedKey(admitted.caller.workspaceId, previewId), {
        agentId: admitted.caller.agentId,
        workspaceId: admitted.caller.workspaceId,
        targetId: target.id,
        runtime,
        controller,
      });
      kept = true;
      note(admitted, previewId, target.id);
      return {
        preview: previewId,
        targetId: target.id,
        platform: target.platform,
        phase: runtime.peekState?.()?.phase ?? "preparing",
      };
    } finally {
      if (!kept) {
        await runtime.dispose().catch(() => {});
        controller.abort();
      }
    }
  }

  return {
    async list(
      caller: AgentPreviewCaller,
      options: { includeAvailable?: boolean } = {},
    ): Promise<AgentPreviewListing> {
      const admitted = await admit(caller, "preview_list");
      prune();
      const previews = (await visible(admitted)).map((item) =>
        summarize(
          item,
          owned.get(ownedKey(caller.workspaceId, item.preview))?.agentId === caller.agentId,
        ),
      );
      const webPreviews = (await deps.listServices(admitted.access.workspaceId))
        .filter((service) => service.type !== "script")
        .map(webPreview);
      let inventory: z.infer<typeof InventorySchema> | undefined;
      if (options.includeAvailable) inventory = await inventoryOf(admitted);
      if (!admitted.current())
        throw new AgentPreviewError("preview_denied", "Authority changed while listing previews.");
      return {
        previews,
        webPreviews,
        ...(inventory
          ? {
              available: inventory.targets,
              notReady: inventory.requirements.filter((item) => item.status !== "ready"),
            }
          : {}),
      };
    },

    async start(
      caller: AgentPreviewCaller,
      input: {
        targetId: string;
        updateMode?: NativePreviewUpdateMode;
        variant?: string;
        scheme?: string;
      },
    ) {
      const run = starts.then(async () => {
        const admitted = await admit(caller, "preview_start");
        prune();
        return startPreview(admitted, input);
      });
      starts = run.catch(() => {});
      try {
        return await run;
      } catch (error) {
        throw failureFrom(error, "Starting the preview");
      }
    },

    async stop(caller: AgentPreviewCaller, preview: string): Promise<void> {
      const admitted = await admit(caller, "preview_stop");
      prune();
      const key = ownedKey(caller.workspaceId, preview);
      const item = owned.get(key);
      if (!item || item.agentId !== caller.agentId) {
        await find(admitted, preview);
        throw new AgentPreviewError(
          "preview_not_yours",
          "You did not start this preview, so you cannot stop it. Whoever started it can.",
        );
      }
      try {
        const result = await item.runtime.request({ kind: "stop" });
        if (!result.ok)
          throw new AgentPreviewError(
            "preview_failed",
            REASONS[result.code] ?? "The preview did not stop.",
            result.code,
          );
        await disposeOwned(key);
        use.forget(caller.agentId, preview);
      } catch (error) {
        throw failureFrom(error, "Stopping the preview");
      }
    },

    async screenshot(caller: AgentPreviewCaller, preview: string) {
      const admitted = await admit(caller, "preview_screenshot");
      try {
        const { held } = await lease(admitted, preview, "view");
        note(admitted, preview, held.lease.targetId);
        const { width, height } = held.lease.viewport;
        const capture = (size: { width: number; height: number }) =>
          held.channel.captureFrame({
            lease: held.lease,
            sequence: held.frameSequence++,
            ...size,
          });
        let frame;
        try {
          frame = await capture({ width, height });
        } catch (error) {
          // Android refuses a frame whose size differs, which is what a rotated screen returns.
          if (previewReason(error) !== "ANDROID_INTERACTION_FRAME_INVALID" || width === height)
            throw error;
          frame = await capture({ width: height, height: width });
        }
        held.lease.assertAuthorized("frame");
        const shot = {
          width: frame.width,
          height: frame.height,
          bytes: Buffer.from(
            frame.bytes instanceof ArrayBuffer ? new Uint8Array(frame.bytes) : frame.bytes,
          ),
        };
        use.picture(caller.agentId, preview, shot);
        return { ...shot, current: admitted.current };
      } catch (error) {
        throw failureFrom(error, "Taking the screenshot");
      }
    },

    /** The elements on the screen, with centers in the pixels of preview_screenshot. */
    async elements(caller: AgentPreviewCaller, preview: string) {
      const admitted = await admit(caller, "preview_elements");
      try {
        const { held } = await lease(admitted, preview, "view");
        note(admitted, preview, held.lease.targetId);
        const snapshot = await held.channel.describeScreen({ lease: held.lease });
        held.lease.assertAuthorized("frame");
        if (!admitted.current())
          throw new AgentPreviewError(
            "preview_denied",
            "Authority changed while reading the screen.",
          );
        if (!snapshot)
          throw new AgentPreviewError(
            "preview_unsupported",
            "This preview cannot list its screen's elements. Use preview_screenshot.",
          );
        return snapshot;
      } catch (error) {
        throw failureFrom(error, "Reading the screen");
      }
    },

    /** Sends the inputs in order through the preview's own input path. */
    async input(
      caller: AgentPreviewCaller,
      command: string,
      preview: string,
      inputs: NativePreviewInput[],
    ): Promise<void> {
      const admitted = await admit(caller, command);
      try {
        const { held, entry } = await lease(admitted, preview, "control");
        note(admitted, preview, held.lease.targetId);
        // A car's screen ignores everything else, which would read as success.
        if (
          entry.running?.targetId.endsWith("_carplay") &&
          inputs.some((input) => input.kind !== "touch" && input.kind !== "swipe")
        )
          throw new AgentPreviewError(
            "preview_unsupported",
            "A CarPlay screen takes taps and swipes only.",
          );
        for (const input of inputs) {
          if (caller.signal?.aborted || !admitted.current())
            throw new AgentPreviewError("preview_denied", "The input was cancelled or revoked.");
          const replies = await held.channel.message({
            lease: held.lease,
            raw: JSON.stringify({
              type: "lyre.native.input",
              sessionId: held.lease.sessionId,
              grantId: held.lease.grantId,
              generation: held.lease.generation,
              sequence: held.inputSequence++,
              input,
            }),
          });
          assertAccepted(replies);
        }
        note(admitted, preview, held.lease.targetId);
      } catch (error) {
        // A refused channel message only says it was denied; keep what actually went wrong.
        if (!(error instanceof AgentPreviewError))
          deps.logger?.warn(
            { code: "AGENT_PREVIEW_INPUT_FAILED", command, causes: causeChain(error) },
            "An agent's preview input failed",
          );
        throw failureFrom(error, "Sending the input");
      }
    },

    async logs(caller: AgentPreviewCaller, preview?: string): Promise<AgentPreviewLog[]> {
      const admitted = await admit(caller, "preview_logs");
      const matches = preview ? [await find(admitted, preview)] : await visible(admitted);
      if (!admitted.current())
        throw new AgentPreviewError("preview_denied", "Authority changed while reading logs.");
      const [named] = matches;
      // Reading one preview's logs is following its build or its run.
      if (preview && named?.entry.state.targetId)
        note(admitted, preview, named.entry.state.targetId);
      return matches.map(toLog);
    },

    /** The native preview this agent is driving now, named when the host knows the device. */
    current(agentId: string) {
      const used = use.current(agentId);
      if (!used) return null;
      const named = labels.get(ownedKey(used.workspaceId, used.targetId));
      return { ...used, label: named?.label ?? null, platform: named?.platform ?? null };
    },

    /** The agent was closed or removed: its previews and leases end with it. */
    releaseAgent(agentId: string): Promise<void> {
      use.forget(agentId);
      dropLeases((held) => held.agentId === agentId);
      return forget((item) => item.agentId === agentId);
    },
    /** The owner turned the tools off, or the host is shutting down. */
    releaseAll(): Promise<void> {
      use.clear();
      dropLeases(() => true);
      return forget(() => true);
    },
    dispose(): Promise<void> {
      closed = true;
      return this.releaseAll();
    },
  };
}

export type AgentPreviewService = ReturnType<typeof createAgentPreviewService>;

/** Ends an agent's previews with the agent, and all of them when the tools are turned off. */
export function connectAgentPreviewLifecycle(
  service: AgentPreviewService,
  host: {
    agents: Pick<AgentManager, "subscribe">;
    onSettingsChange(listener: () => void): () => void;
    enabled(): boolean;
  },
): () => void {
  const unsubscribeAgents = host.agents.subscribe(
    (event) => {
      if (event.type === "agent_removed") void service.releaseAgent(event.agentId);
      else if (event.type === "agent_state" && event.agent.lifecycle === "closed")
        void service.releaseAgent(event.agent.id);
    },
    { replayState: false, includeInternal: true },
  );
  const unsubscribeSettings = host.onSettingsChange(() => {
    if (!host.enabled()) void service.releaseAll();
  });
  return () => {
    unsubscribeAgents();
    unsubscribeSettings();
  };
}
