import { createHash, randomUUID } from "node:crypto";
import {
  BotComputerActionSchema,
  BotComputerRequestSchema,
  BotComputerStatusSchema,
  BotComputerJournalEntrySchema,
  BotComputerTargetSchema,
  type BotComputerAction,
  type BotComputerActionResult,
  type BotComputerBrowserLog,
  type BotComputerBrowserLogRequest,
  BotComputerBrowserLogRequestSchema,
  type BotComputerSignIns,
  type BotComputerSignInsRequest,
  BotComputerSignInsRequestSchema,
  type BotComputerGrant,
  type BotComputerHostBrowserStatus,
  type BotComputerJournalEntry,
  type BotComputerRequest,
  type BotComputerStatus,
  type BotComputerTarget as BotsComputerTarget,
} from "@getpaseo/protocol/bot-computer";
import {
  BrowserAutomationResultSchema,
  type BrowserAutomationCommand,
  type BrowserAutomationResult,
} from "@getpaseo/protocol/browser-automation/rpc-schemas";
import {
  describeComputerAction,
  evaluateComputerAction,
  type ComputerActionKind,
  type ComputerDecision,
  type ComputerPolicy,
} from "../computer-policy/evaluator.js";
import {
  alwaysAsks,
  classifyBotsComputerAction,
  type BotsActionKind,
} from "../approval-order/index.js";
import { evaluateBotApproval, neverAllowedComputerTarget } from "../approval-order/precedence.js";
import { BOT_APPROVAL_DIAGNOSTIC_CODES } from "@getpaseo/protocol/errors";
import {
  BotsComputerError,
  BotsComputerStateSchema,
  type BotsComputerAccess,
  type BotsComputerPorts,
  type BotsComputerScope,
} from "./contracts.js";
import { redactBrowserLog } from "./redact-log.js";
import { ambleGatesOff } from "../../../safety/amble-permissions/index.js";
import { sendsPayment, wordKind } from "../../../browser-access/press-guard/rules.js";

function fail(code: string, detail?: Readonly<Record<string, unknown>>): never {
  throw new BotsComputerError(code, detail);
}
/** COMPAT(botComputerPolicy): browser action -> the policy kind it is judged as; null = observation. */
function policyKind(action: BotComputerAction): ComputerActionKind | null {
  if (action.action === "navigate") return "navigate";
  if (action.action === "click" || action.action === "type" || action.action === "key")
    return "interact";
  return null;
}
/** The journal's action list is closed for older clients, so a log read is recorded as a read. */
const journalAction = (action: BotComputerAction) =>
  action.action === "logs" ? "read" : action.action;
/** A browser log is redacted before anything reads it. */
const forReader = (result: BrowserAutomationResult): BrowserAutomationResult =>
  result.command === "logs" ? redactBrowserLog(result) : result;
/** Owner-facing verb for a held action; the typed text is never part of it. */
const PLANNED_VERB: Record<string, string> = {
  navigate: "Open a page",
  click: "Click an element",
  type: "Type into a field",
  key: "Press a key",
};
/** A blank tab has no egress. Any other unparseable or non-web page is denied under a policy. */
const isBlankPage = (url: string | null | undefined) =>
  !url || url === "about:blank" || url === "about:srcdoc";
/** `host:port` of a web URL, or null; the unit an owner site approval names (ADR-0250). */
function siteOf(url: string | null | undefined): string | null {
  if (!url) return null;
  try {
    const parsed = new URL(url);
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") return null;
    return `${parsed.hostname}:${parsed.port || (parsed.protocol === "https:" ? "443" : "80")}`;
  } catch {
    return null;
  }
}
const hash = (value: unknown) => createHash("sha256").update(JSON.stringify(value)).digest("hex");
interface Snapshot {
  runtimeRevision: number;
  id: string;
  hash: string;
  at: number;
  revision: number;
  bindingRevision: number;
  browserId: string;
  /** The host-captured snapshot text, bounded. Only used to name the element a ref points at. */
  text: string;
}
/** The role and accessible name of one ref in a snapshot, or null. Untrusted page text. */
function elementAt(
  snapshot: string | undefined,
  ref: string,
): { role: string | null; name: string | null } | null {
  if (!snapshot) return null;
  const line = snapshot.split("\n").find((candidate) => candidate.includes(`[ref=${ref}]`));
  if (!line || line.length > 2000) return null;
  const role = /^\s*-\s*([A-Za-z0-9_]+)/.exec(line)?.[1] ?? null;
  const name = /"((?:[^"\\]|\\.)*)"/.exec(line)?.[1] ?? null;
  return { role, name: name === null ? null : name.replace(/\\(["\\])/g, "$1") };
}
/** The listing is already scoped to the workspace; a tab that names none belongs to it. */
const inWorkspace = (tabWorkspaceId: string | null | undefined, workspaceId: string) =>
  tabWorkspaceId === undefined || tabWorkspaceId === null || tabWorkspaceId === workspaceId;
const hostOf = (url: string | null | undefined): string | null => {
  if (!url) return null;
  try {
    return new URL(url).hostname.replace(/\.$/, "") || null;
  } catch {
    return null;
  }
};
/** Explicit Bot grants layer on top of the existing workspace/browser owner. */

export class BotsComputerService {
  private tail: Promise<unknown> = Promise.resolve();
  private readonly snapshots = new Map<string, Snapshot>();
  private readonly busy = new Set<string>();
  private readonly operations = new Map<string, AbortController>();
  /** Headless tabs this feature opened. Memory-only: a restart also ends the headless browser. */
  private readonly hostTabs = new Set<string>();
  private closed = false;
  private readonly now: () => number;
  private readonly newId: () => string;
  constructor(private readonly ports: BotsComputerPorts) {
    this.now = ports.now ?? Date.now;
    this.newId = ports.newId ?? randomUUID;
  }
  private key(ownerId: string, agentId: string) {
    return JSON.stringify([ownerId, agentId]);
  }
  private serial<T>(operation: () => Promise<T>): Promise<T> {
    const next = this.tail.then(operation);
    this.tail = next.catch(() => undefined);
    return next;
  }
  private async state(ownerId: string) {
    const raw = await this.ports.persistence.load(ownerId);
    const result = BotsComputerStateSchema.safeParse(
      raw ?? { version: 1, grants: [], journal: [] },
    );
    if (!result.success) fail("BOT_COMPUTER_UNAVAILABLE");
    return result.data;
  }
  private deny(reason: string, target: BotsComputerTarget): never {
    this.ports.diagnose?.({ code: "BOT_COMPUTER_DENIED", reason, agentId: target.agentId });
    return fail("BOT_COMPUTER_DENIED");
  }
  private async check(
    access: BotsComputerAccess,
    target: BotsComputerTarget,
    signal?: AbortSignal,
  ): Promise<BotsComputerScope> {
    if (this.closed || signal?.aborted) fail("BOT_COMPUTER_CANCELLED");
    if (!access.ownerId || access.ownerId.length > 512 || !(await access.authorize()))
      this.deny("caller_not_authorized", target);
    if (target.serverId !== this.ports.serverId) this.deny("other_computer", target);
    if (access.actor === "agent" && access.agentId !== target.agentId)
      this.deny("other_conversation", target);
    const scope = await this.ports.scope(access, target.agentId);
    if (!scope) return this.deny("not_linked_to_this_computer", target);
    if (scope.dotId !== target.dotId) this.deny("other_bot", target);
    if (scope.workspaceId !== target.workspaceId) this.deny("other_workspace", target);
    const allowed = await access.authorize();
    if (this.closed || signal?.aborted || !allowed) fail("BOT_COMPUTER_CANCELLED");
    return scope;
  }
  private async native(
    access: BotsComputerAccess,
    target: BotsComputerTarget,
    command: BrowserAutomationCommand,
    signal?: AbortSignal,
  ): Promise<BrowserAutomationResult> {
    const scope = await this.check(access, target, signal);
    if (!this.ports.browserEnabled()) fail("BOT_COMPUTER_BROWSER_DISABLED");
    const result = await this.ports.broker.execute({
      agentId: target.agentId,
      workspaceId: scope.workspaceId,
      cwd: scope.cwd,
      command,
    });
    await this.check(access, target, signal);
    if (!this.ports.browserEnabled()) fail("BOT_COMPUTER_BROWSER_DISABLED");
    if (!result.ok)
      fail(
        result.error.code === "browser_stale_ref"
          ? "BOT_COMPUTER_STALE_SNAPSHOT"
          : "BOT_COMPUTER_BROWSER_UNAVAILABLE",
      );
    const parsed = BrowserAutomationResultSchema.safeParse(result.result);
    if (!parsed.success || parsed.data.command !== command.command)
      fail("BOT_COMPUTER_BROWSER_UNAVAILABLE");
    if (
      "browserId" in command.args &&
      "browserId" in parsed.data &&
      parsed.data.browserId !== command.args.browserId
    )
      fail("BOT_COMPUTER_SOURCE_UNAVAILABLE");
    if (
      "workspaceId" in parsed.data &&
      parsed.data.workspaceId &&
      parsed.data.workspaceId !== target.workspaceId
    )
      fail("BOT_COMPUTER_SOURCE_UNAVAILABLE");
    return parsed.data;
  }
  private async tab(
    access: BotsComputerAccess,
    target: BotsComputerTarget,
    browserId: string,
    signal?: AbortSignal,
  ) {
    const result = await this.native(access, target, { command: "list_tabs", args: {} }, signal);
    if (
      result.command !== "list_tabs" ||
      !result.tabs.some(
        (tab) => tab.browserId === browserId && inWorkspace(tab.workspaceId, target.workspaceId),
      )
    )
      fail("BOT_COMPUTER_SOURCE_UNAVAILABLE");
  }
  private async grant(
    access: BotsComputerAccess,
    target: BotsComputerTarget,
    expected?: BotComputerGrant,
    signal?: AbortSignal,
  ) {
    const scope = await this.check(access, target, signal);
    const state = await this.serial(() => this.state(access.ownerId));
    const grant = state.grants.find((item) => item.agentId === target.agentId);
    if (
      !grant?.enabled ||
      grant.dotId !== target.dotId ||
      grant.workspaceId !== target.workspaceId ||
      grant.serverId !== target.serverId ||
      grant.bindingRevision !== scope.bindingRevision ||
      (expected && hash(expected) !== hash(grant))
    )
      fail("BOT_COMPUTER_DENIED");
    return grant;
  }
  /** Real launch probe; a registered host or running process is not proof of a working browser. */
  private async probeHostBrowser(): Promise<{ available: boolean; code: string | null }> {
    const port = this.ports.hostBrowser;
    if (!port || !this.ports.browserEnabled())
      return { available: false, code: "BOT_COMPUTER_HOST_BROWSER_UNAVAILABLE" };
    try {
      const probe = await port.probe();
      return probe.available
        ? { available: true, code: null }
        : { available: false, code: "BOT_COMPUTER_HOST_BROWSER_UNAVAILABLE" };
    } catch {
      return { available: false, code: "BOT_COMPUTER_HOST_BROWSER_UNAVAILABLE" };
    }
  }
  /** Opens a fresh tab in the daemon's own headless browser, bound to this exact workspace. */
  private async openHostBrowserTab(
    access: BotsComputerAccess,
    target: BotsComputerTarget,
    scope: BotsComputerScope,
    previous: BotComputerGrant | undefined,
    signal?: AbortSignal,
  ): Promise<{ browserId: string; fresh: boolean }> {
    const port = this.ports.hostBrowser;
    if (!port) fail("BOT_COMPUTER_HOST_BROWSER_UNAVAILABLE");
    if (!(await this.probeHostBrowser()).available) fail("BOT_COMPUTER_HOST_BROWSER_UNAVAILABLE");
    // Reuse this binding's own live headless tab; never adopt another source's tab.
    if (
      previous &&
      previous.workspaceId === target.workspaceId &&
      previous.dotId === target.dotId &&
      port.ownsTab(previous.browserId)
    ) {
      try {
        await this.tab(access, target, previous.browserId, signal);
        return { browserId: previous.browserId, fresh: false };
      } catch (error) {
        if (
          !(error instanceof BotsComputerError) ||
          error.code !== "BOT_COMPUTER_SOURCE_UNAVAILABLE"
        )
          throw error;
      }
    }
    const opened = await this.native(access, target, { command: "new_tab", args: {} }, signal);
    if (opened.command !== "new_tab") fail("BOT_COMPUTER_HOST_BROWSER_UNAVAILABLE");
    if (opened.workspaceId !== scope.workspaceId || !port.ownsTab(opened.browserId)) {
      // The broker prefers the headless host for new tabs; if one still landed elsewhere, close it.
      await this.closeTab(target, scope, opened.browserId);
      fail("BOT_COMPUTER_HOST_BROWSER_UNAVAILABLE");
    }
    this.hostTabs.add(opened.browserId);
    return { browserId: opened.browserId, fresh: true };
  }
  /** A tab this feature opened that the saved grants no longer use; foreign tabs never qualify. */
  private releasableHostTab(
    action: BotComputerRequest["action"],
    previous: BotComputerGrant | undefined,
    grant: BotComputerGrant,
    grants: BotComputerGrant[],
  ): string | undefined {
    if (!previous || !this.hostTabs.has(previous.browserId)) return undefined;
    const others = grants.filter((item) => item.agentId !== grant.agentId);
    if (others.some((item) => item.browserId === previous.browserId)) return undefined;
    if (action === "revoke" || previous.browserId !== grant.browserId) return previous.browserId;
    return undefined;
  }
  private async closeTab(target: BotsComputerTarget, scope: BotsComputerScope, browserId: string) {
    this.hostTabs.delete(browserId);
    await this.ports.broker
      .execute({
        agentId: target.agentId,
        workspaceId: scope.workspaceId,
        cwd: scope.cwd,
        command: { command: "close_tab", args: { browserId } },
      })
      .catch(() => undefined);
  }
  async request(
    access: BotsComputerAccess,
    raw: Extract<BotComputerRequest, { action: "host_browser_status" }>,
    signal?: AbortSignal,
  ): Promise<BotComputerHostBrowserStatus>;
  async request(
    access: BotsComputerAccess,
    raw: Exclude<BotComputerRequest, { action: "host_browser_status" }>,
    signal?: AbortSignal,
  ): Promise<BotComputerStatus>;
  async request(
    access: BotsComputerAccess,
    raw: BotComputerRequest,
    signal?: AbortSignal,
  ): Promise<BotComputerStatus | BotComputerHostBrowserStatus>;
  async request(
    access: BotsComputerAccess,
    raw: BotComputerRequest,
    signal?: AbortSignal,
  ): Promise<BotComputerStatus | BotComputerHostBrowserStatus> {
    const parsed = BotComputerRequestSchema.safeParse(raw);
    if (!parsed.success) fail("BOT_COMPUTER_INVALID");
    const request = parsed.data;
    if (access.actor !== "owner") fail("BOT_COMPUTER_DENIED");
    const scope = await this.check(access, request, signal);
    if (request.action === "host_browser_status") {
      const probe = await this.probeHostBrowser();
      await this.check(access, request, signal);
      const { serverId, agentId, dotId, workspaceId } = request;
      return {
        type: "bot_computer_host_browser",
        target: { serverId, agentId, dotId, workspaceId },
        ...probe,
      };
    }
    if (request.action === "grant") await this.tab(access, request, request.browserId, signal);
    let hostBrowserId: string | undefined;
    // A tab this call opened is closed again unless a grant naming it was committed.
    let openedHere: string | undefined;
    if (request.action === "grant_host_browser") {
      const existing = (await this.serial(() => this.state(access.ownerId))).grants.find(
        (item) => item.agentId === request.agentId,
      );
      // Refuse a stale revision before launching or opening anything.
      if ((existing?.revision ?? 0) !== request.expectedRevision) fail("BOT_COMPUTER_CONFLICT");
      const opened = await this.openHostBrowserTab(access, request, scope, existing, signal);
      hostBrowserId = opened.browserId;
      if (opened.fresh) openedHere = opened.browserId;
    }
    let superseded: string | undefined;
    const status = await this.serial(async () => {
      await this.check(access, request, signal);
      const state = await this.state(access.ownerId);
      const previous = state.grants.find((item) => item.agentId === request.agentId);
      if (request.action !== "status") {
        if ((previous?.revision ?? 0) !== request.expectedRevision) fail("BOT_COMPUTER_CONFLICT");
        if (request.action === "revoke" && !previous) fail("BOT_COMPUTER_CONFLICT");
        let granted: string | undefined;
        if (request.action === "grant_host_browser") granted = hostBrowserId;
        else if (request.action === "grant") granted = request.browserId;
        const granting = request.action === "grant" || request.action === "grant_host_browser";
        if (!previous && state.grants.length >= 512) fail("BOT_COMPUTER_LIMIT");
        this.operations.get(this.key(access.ownerId, request.agentId))?.abort();
        const grant: BotComputerGrant = {
          serverId: request.serverId,
          agentId: request.agentId,
          dotId: request.dotId,
          workspaceId: request.workspaceId,
          browserId: granted ?? previous!.browserId,
          enabled: granting,
          revision: (previous?.revision ?? 0) + 1,
          bindingRevision: scope.bindingRevision,
          updatedAt: this.now(),
        };
        state.grants = [...state.grants.filter((item) => item.agentId !== request.agentId), grant];
        const now = this.now();
        const ownerEntry: BotComputerJournalEntry = {
          serverId: request.serverId,
          agentId: request.agentId,
          dotId: request.dotId,
          workspaceId: request.workspaceId,
          id: this.newId(),
          // The journal enum predates host browsers; both grant kinds record as "grant".
          action: request.action === "grant_host_browser" ? "grant" : request.action,
          actor: "owner",
          status: "succeeded",
          createdAt: now,
          updatedAt: now,
        };
        state.journal = [...state.journal, ownerEntry].slice(-200);
        this.snapshots.delete(this.key(access.ownerId, request.agentId));
        await this.ports.persistence.save(access.ownerId, state);
        openedHere = undefined;
        superseded = this.releasableHostTab(request.action, previous, grant, state.grants);
      }
      const currentScope = await this.check(access, request, signal);
      return BotComputerStatusSchema.parse({
        target: {
          serverId: request.serverId,
          agentId: request.agentId,
          dotId: request.dotId,
          workspaceId: request.workspaceId,
        },
        grant: this.displayGrant(state.grants, request, currentScope.bindingRevision),
        journal: state.journal
          .filter((item) => item.agentId === request.agentId && item.dotId === request.dotId)
          .map((item) =>
            item.status === "working" && !this.busy.has(this.key(access.ownerId, item.agentId))
              ? Object.assign({}, item, { status: "interrupted" as const })
              : item,
          ),
        browserToolsEnabled: this.ports.browserEnabled(),
      });
    }).catch(async (error: unknown) => {
      if (openedHere) await this.closeTab(request, scope, openedHere);
      throw error;
    });
    // Release the superseded or revoked tab only if this feature opened it and nothing else uses it.
    if (superseded) await this.closeTab(request, scope, superseded);
    return status;
  }
  private displayGrant(
    grants: BotComputerGrant[],
    target: BotsComputerTarget,
    bindingRevision: number,
  ) {
    const grant = grants.find((item) => item.agentId === target.agentId);
    if (!grant) return null;
    return {
      ...grant,
      enabled:
        grant.enabled &&
        grant.dotId === target.dotId &&
        grant.bindingRevision === bindingRevision &&
        grant.workspaceId === target.workspaceId &&
        grant.serverId === target.serverId,
    };
  }
  private async record(ownerId: string, entry: BotComputerJournalEntry) {
    return this.serial(async () => {
      const state = await this.state(ownerId);
      state.journal = [...state.journal.filter((item) => item.id !== entry.id), entry].slice(-200);
      await this.ports.persistence.save(ownerId, state);
    });
  }
  private command(action: BotComputerAction, browserId: string): BrowserAutomationCommand {
    if (action.action === "logs")
      return { command: "logs", args: { browserId, maxEntries: action.maxEntries ?? 50 } };
    if (action.action === "read" || action.action === "snapshot")
      return { command: "snapshot", args: { browserId } };
    if (action.action === "type")
      return { command: "fill", args: { browserId, ref: action.ref, value: action.text } };
    if (action.action === "key")
      return { command: "keypress", args: { browserId, key: action.key } };
    if (action.action === "click")
      return {
        command: "click",
        args: { browserId, ref: action.ref, button: "left", doubleClick: false, modifiers: [] },
      };
    if (action.action === "scroll")
      return { command: "scroll", args: { browserId, deltaX: 0, deltaY: action.deltaY } };
    if (action.action === "screenshot")
      return { command: "screenshot", args: { browserId, fullPage: false } };
    return { command: "navigate", args: { browserId, url: action.url } };
  }
  private async freshInput(
    access: BotsComputerAccess,
    target: BotsComputerTarget,
    action: BotComputerAction,
    grant: BotComputerGrant,
    signal: AbortSignal,
    runtimeRevision: number,
  ) {
    const key = this.key(access.ownerId, target.agentId);
    if (!("snapshotId" in action)) {
      if (action.action === "navigate") this.snapshots.delete(key);
      return;
    }
    const snapshot = this.snapshots.get(key);
    this.snapshots.delete(key);
    if (
      !snapshot ||
      snapshot.runtimeRevision !== runtimeRevision ||
      snapshot.id !== action.snapshotId ||
      snapshot.revision !== grant.revision ||
      snapshot.bindingRevision !== grant.bindingRevision ||
      snapshot.browserId !== grant.browserId ||
      this.now() - snapshot.at > 30000
    )
      fail("BOT_COMPUTER_STALE_SNAPSHOT");
    const current = await this.native(
      access,
      target,
      { command: "snapshot", args: { browserId: grant.browserId } },
      signal,
    );
    if (hash(current) !== snapshot.hash) fail("BOT_COMPUTER_STALE_SNAPSHOT");
  }
  /** A stored policy that cannot be read must never read as "no policy". */
  private async policyFor(agentId: string): Promise<ComputerPolicy | null> {
    const port = this.ports.policy;
    if (!port) return null;
    try {
      return await port.get(agentId);
    } catch {
      return fail("BOT_COMPUTER_POLICY_UNAVAILABLE");
    }
  }
  private async currentUrl(
    access: BotsComputerAccess,
    target: BotsComputerTarget,
    browserId: string,
    signal?: AbortSignal,
  ): Promise<string | null> {
    const result = await this.native(access, target, { command: "list_tabs", args: {} }, signal);
    if (result.command !== "list_tabs") fail("BOT_COMPUTER_SOURCE_UNAVAILABLE");
    const tab = result.tabs.find(
      (item) => item.browserId === browserId && inWorkspace(item.workspaceId, target.workspaceId),
    );
    if (!tab) fail("BOT_COMPUTER_SOURCE_UNAVAILABLE");
    return tab.url;
  }
  private async block(
    target: BotsComputerTarget,
    kind: ComputerActionKind,
    phase: "request" | "result" | "resident",
    decision: ComputerDecision,
    url: string | null,
    codeOverride?: string,
  ): Promise<never> {
    const code =
      codeOverride ??
      (phase === "request" ? "BOT_COMPUTER_POLICY_DENIED" : "BOT_COMPUTER_EGRESS_BLOCKED");
    const host = url ? describeComputerAction({ kind, url, verb: "" }).host : null;
    try {
      await this.ports.policy?.blocked?.({
        agentId: target.agentId,
        dotId: target.dotId,
        workspaceId: target.workspaceId,
        kind,
        phase,
        code,
        host,
        ruleIndex: decision.ruleIndex,
        reason: decision.reason,
      });
    } catch {
      // The block stands; the audit owner reports its own failure.
    }
    return fail(code, {
      kind,
      phase,
      host,
      ruleIndex: decision.ruleIndex,
      reason: decision.reason,
    });
  }
  /**
   * Auto-review shadow mode (ADR-0180). Fire and forget: nothing is awaited, the result is ignored and
   * any throw is swallowed, and the observer gets its own frozen copy of the policy, so it cannot
   * change the decision that follows. Absent unless the host flag is on.
   */
  private observeShadow(
    access: BotsComputerAccess,
    target: BotsComputerTarget,
    kind: ComputerActionKind,
    policy: ComputerPolicy,
    inputs: { url: string | null; residentUrl: string | null },
  ): void {
    const observer = this.ports.shadow;
    if (!observer) return;
    try {
      const copy = structuredClone(policy);
      for (const rule of copy.rules) {
        Object.freeze(rule.kinds);
        Object.freeze(rule);
      }
      Object.freeze(copy.rules);
      const outcome: unknown = observer.observeComputerAction({
        botId: target.agentId,
        actor: access.actor,
        kind,
        url: inputs.url,
        residentUrl: inputs.residentUrl,
        policy: Object.freeze(copy),
      });
      // A misbehaving observer that returns a rejected promise must not raise an unhandled rejection.
      if (outcome && typeof (outcome as Promise<unknown>).then === "function")
        (outcome as Promise<unknown>).then(undefined, () => undefined);
    } catch {
      // Silent by design.
    }
  }
  /** An owner-approved site (ADR-0250) lifts a default-effect refusal only, never an explicit deny rule. */
  private siteWaived(
    target: BotsComputerTarget,
    decision: ComputerDecision,
    url: string | null,
  ): boolean {
    const site = siteOf(url);
    return (
      decision.reason === "default" &&
      site !== null &&
      this.ports.policy?.waived?.(target.agentId, site) === true
    );
  }
  /**
   * A refusal. When the default effect refused a web address, the owner may allow it from the chat:
   * the same awaiting_owner_approval result the dry run uses, so the existing approval card appears.
   */
  private async refuse(
    target: BotsComputerTarget,
    kind: ComputerActionKind,
    decision: ComputerDecision,
    url: string | null,
    policy: ComputerPolicy,
  ): Promise<never> {
    const site = siteOf(url);
    const port = this.ports.policy;
    if (decision.reason !== "default" || !site || !port?.refuse) {
      return this.block(target, kind, "request", decision, url);
    }
    let outcome: { approvalId: string; expiresAt: number };
    try {
      outcome = await port.refuse({
        agentId: target.agentId,
        dotId: target.dotId,
        kind,
        site,
        revision: policy.revision,
        summary: `Allow ${site} for this Bot for 30 minutes (refused by its computer rules)`,
      });
    } catch {
      return this.block(target, kind, "request", decision, url);
    }
    try {
      await port.blocked?.({
        agentId: target.agentId,
        dotId: target.dotId,
        workspaceId: target.workspaceId,
        kind,
        phase: "request",
        code: "BOT_COMPUTER_POLICY_DENIED",
        host: describeComputerAction({ kind, url, verb: "" }).host,
        ruleIndex: null,
        reason: decision.reason,
      });
    } catch {
      // The refusal stands; the audit owner reports its own failure.
    }
    return fail("BOT_COMPUTER_APPROVAL_REQUIRED", {
      status: "awaiting_owner_approval",
      approvalId: outcome.approvalId,
      expiresAt: outcome.expiresAt,
      planned: {
        kind,
        host: describeComputerAction({ kind, url, verb: "" }).host,
        detail: "Refused by the computer rules",
      },
    });
  }
  /** Host-side gate, before anything is sent to the browser. */
  private async enforceRequest(
    access: BotsComputerAccess,
    target: BotsComputerTarget,
    action: BotComputerAction,
    grant: BotComputerGrant,
    policy: ComputerPolicy,
    signal: AbortSignal,
  ) {
    const kind = policyKind(action);
    const current = await this.currentUrl(access, target, grant.browserId, signal);
    // Amble permissions off: no rules and no address floor. Only a payment click still asks.
    if (await ambleGatesOff(target.agentId)) {
      if (kind && this.paymentClick(access, target, action, current))
        await this.holdForApproval(access, target, action, kind, current, policy, current, "pay");
      return;
    }
    if (kind) {
      const url = action.action === "navigate" ? action.url : current;
      this.observeShadow(access, target, kind, policy, {
        url: kind === "navigate" || !isBlankPage(url) ? url : null,
        residentUrl: kind !== "navigate" && !isBlankPage(current) ? current : null,
      });
    }
    // A page already parked somewhere denied is inert: nothing but leaving it is allowed.
    if (kind !== "navigate" && !isBlankPage(current)) {
      const resident = evaluateComputerAction(policy, { kind: "navigate", url: current });
      if (resident.effect === "deny" && !this.siteWaived(target, resident, current))
        await this.block(target, "navigate", "resident", resident, current);
    }
    if (!kind) return;
    const url = action.action === "navigate" ? action.url : current;
    await this.approvalGate(access, target, action, kind, url, policy, current);
  }
  /** The fixed floor, the credential hand-off, the policy deny and the ask, in that order. */
  private async approvalGate(
    access: BotsComputerAccess,
    target: BotsComputerTarget,
    action: BotComputerAction,
    kind: ComputerActionKind,
    url: string | null,
    policy: ComputerPolicy,
    current: string | null,
  ) {
    const business = this.businessKind(access, target, action, url);
    // A blank tab has no target yet; it is not a web address and the floor does not apply to it.
    const targetUrl = isBlankPage(url) ? null : url;
    // One evaluation for the fixed floor, the credential hand-off and the always-ask kinds.
    const gate = evaluateBotApproval({
      surface: "computer",
      kind: business,
      host: hostOf(targetUrl),
      deniedByPolicy: false,
      standing: null,
      defaultAsk: policy.preview === true || (await this.asksKind(business)),
      ownerCanAnswer: true,
      standingAvailable: true,
      target: { url: targetUrl, protectedPorts: this.ports.protectedPorts },
    });
    if (gate.outcome === "never") return this.never(target, kind, url);
    // A website credential change is the Owner's to do; a Bot never types it, whatever any rule says.
    if (gate.outcome === "handoff") return this.credentialHandoff(business, url);
    if (kind === "navigate" || !isBlankPage(url)) {
      const decision = evaluateComputerAction(policy, { kind, url });
      if (decision.effect === "deny" && !this.siteWaived(target, decision, url))
        await this.refuse(target, kind, decision, url, policy);
    }
    // The always-ask kinds reach the Owner even with the dry run off. `other` adds nothing.
    if (gate.outcome === "ask")
      await this.holdForApproval(access, target, action, kind, url, policy, current, business);
  }
  private async asksKind(kind: BotsActionKind): Promise<boolean> {
    return (await this.ports.policy?.asksKind?.(kind)) ?? false;
  }
  /**
   * A click that pays or orders, for Amble permissions off: one that asks with them on and says so in
   * its own words. "Track order" or "View plan", which only name one, are not.
   */
  private paymentClick(
    access: BotsComputerAccess,
    target: BotsComputerTarget,
    action: BotComputerAction,
    url: string | null,
  ): boolean {
    if (action.action !== "click" || this.ports.asksPayments?.() === false) return false;
    const business = this.businessKind(access, target, action, url);
    const snapshot = this.snapshots.get(this.key(access.ownerId, target.agentId));
    const name = elementAt(snapshot?.text, action.ref)?.name ?? "";
    if (sendsPayment(name)) return business === "send" || business === "pay";
    return business === "pay" && wordKind(name) === "spend";
  }
  /** The classified business kind of one action, from host-known fields. */
  private businessKind(
    access: BotsComputerAccess,
    target: BotsComputerTarget,
    action: BotComputerAction,
    url: string | null,
  ): BotsActionKind {
    if (action.action !== "click" && action.action !== "type") return "other";
    const element = elementAt(
      this.snapshots.get(this.key(access.ownerId, target.agentId))?.text,
      action.ref,
    );
    return classifyBotsComputerAction({
      action: action.action,
      elementName: element?.name ?? null,
      elementRole: element?.role ?? null,
      host: hostOf(url),
    });
  }
  /** The fixed floor refused this target. Nothing can override it; the code says why. */
  private never(
    target: BotsComputerTarget,
    kind: ComputerActionKind,
    url: string | null,
  ): Promise<never> {
    return this.block(
      target,
      kind,
      "request",
      { effect: "deny", reason: "default", ruleIndex: null },
      url,
      BOT_APPROVAL_DIAGNOSTIC_CODES.NEVER_ALLOWED,
    );
  }
  /** A website credential change. The Bot does not do it and no answer makes it do it. */
  private credentialHandoff(business: BotsActionKind, url: string | null): never {
    return fail(BOT_APPROVAL_DIAGNOSTIC_CODES.CREDENTIAL_HANDOFF, {
      status: "owner_must_do",
      actionKind: business,
      planned: {
        kind: business,
        host: hostOf(url),
        detail: "The Bot does not change sign-ins or credentials on a website. Do it yourself.",
      },
    });
  }
  /**
   * Auto-review act (ADR-0185). True only when the decider says so; a throw, a rejection, a timeout or any
   * other value is false, so the Owner is asked exactly as before. The decider gets a frozen copy of the
   * policy and no way back into this service.
   */
  private async mayAutoAllow(business: BotsActionKind): Promise<boolean> {
    return !alwaysAsks(business) && !(await this.asksKind(business));
  }
  private async autoAllowed(
    access: BotsComputerAccess,
    target: BotsComputerTarget,
    kind: ComputerActionKind,
    policy: ComputerPolicy,
    url: string | null,
    current: string | null,
    digest: string,
  ): Promise<boolean> {
    const decider = this.ports.autoReview;
    if (!decider) return false;
    try {
      const copy = structuredClone(policy);
      for (const rule of copy.rules) {
        Object.freeze(rule.kinds);
        Object.freeze(rule);
      }
      Object.freeze(copy.rules);
      return (
        (await decider.tryAutoAllow({
          botId: target.agentId,
          actor: access.actor,
          kind,
          url,
          residentUrl: kind !== "navigate" && !isBlankPage(current) ? current : null,
          policy: Object.freeze(copy),
          digest,
        })) === true
      );
    } catch {
      return false;
    }
  }
  /**
   * Ask smart auto-review about one would-be ask. `approve` resolves this exact action; `deny`
   * keeps the Owner's card with only a one-time allow; `ask` is the ordinary card. A coded denial
   * throws the ordinary refusal, and every other failure is `ask`.
   */
  private async reviewOutcome(
    access: BotsComputerAccess,
    target: BotsComputerTarget,
    action: BotComputerAction,
    described: ReturnType<typeof describeComputerAction>,
    business: BotsActionKind,
    digest: string,
  ): Promise<
    | { kind: "approve" }
    | { kind: "deny"; reason: string; decisionId: string | null }
    | { kind: "ask" }
  > {
    const reviewer = this.ports.reviewer;
    // Neither reviewer answers for a kind the Owner set to ask every time.
    if (!reviewer || alwaysAsks(business) || business === "credential_change")
      return { kind: "ask" };
    if (await this.asksKind(business)) return { kind: "ask" };
    const element =
      action.action === "click" || action.action === "type"
        ? (elementAt(
            this.snapshots.get(this.key(access.ownerId, target.agentId))?.text,
            action.ref,
          ) ?? null)
        : null;
    try {
      const answer = await reviewer.review({
        botId: target.agentId,
        surface: "computer",
        kind: business,
        verb: action.action,
        target: described.host ?? "this computer",
        summary: described.detail,
        ownerRequest: null,
        element: element ? { name: element.name, role: element.role } : null,
        digest,
        ownerCanAnswer: !!this.ports.policy?.preview,
      });
      if (answer.verdict === "approve") return { kind: "approve" };
      if (answer.verdict === "deny" && answer.code === "BOT_AUTOREVIEW_DENIED")
        fail(BOT_APPROVAL_DIAGNOSTIC_CODES.AUTOREVIEW_DENIED, {
          status: "auto_review_denied",
          actionKind: business,
          planned: described,
          reason: answer.reason,
        });
      return answer.verdict === "deny"
        ? { kind: "deny", reason: answer.reason, decisionId: answer.decisionId }
        : { kind: "ask" };
    } catch (error) {
      // A reviewer failure is an ordinary ask; nothing changes.
      if (error instanceof BotsComputerError) throw error;
      return { kind: "ask" };
    }
  }
  /** Dry run: the owner approves this exact planned action before it runs. */
  private async holdForApproval(
    access: BotsComputerAccess,
    target: BotsComputerTarget,
    action: BotComputerAction,
    kind: ComputerActionKind,
    url: string | null,
    policy: ComputerPolicy,
    current: string | null,
    business: BotsActionKind,
  ) {
    const described = describeComputerAction({
      kind,
      url,
      verb: PLANNED_VERB[action.action] ?? "Run an action",
      ...(action.action === "type" ? { characters: action.text.length } : {}),
    });
    const digest = hash([
      target.agentId,
      action.action,
      (action.action === "navigate" ? action.url : (url ?? "")).split("#")[0],
      "ref" in action ? action.ref : null,
      action.action === "type" ? hash(action.text) : null,
      action.action === "key" ? action.key : null,
    ]);
    // Smart mode is design-only; it must never resolve an always-ask kind even if a decider says so.
    if (
      (await this.mayAutoAllow(business)) &&
      (await this.autoAllowed(access, target, kind, policy, url, current, digest))
    )
      return;
    const reviewed = await this.reviewOutcome(access, target, action, described, business, digest);
    if (reviewed.kind === "approve") return;
    const reviewerDenied = reviewed.kind === "deny" ? reviewed : null;
    const outcome = await this.ports.policy!.preview({
      agentId: target.agentId,
      dotId: target.dotId,
      digest,
      revision: policy.revision,
      summary: reviewerDenied
        ? `Auto-review denied this action: ${described.detail}${described.host ? ` on ${described.host}` : ""}`
        : `Preview: ${described.detail}${described.host ? ` on ${described.host}` : ""}`,
      kind: business,
      verb: action.action,
      host: described.host,
      ...(reviewerDenied
        ? {
            reviewerDenied: {
              reason: reviewerDenied.reason,
              decisionId: reviewerDenied.decisionId,
            },
          }
        : {}),
    });
    if (outcome.approved) {
      try {
        this.ports.autoReview?.noteOwnerAnswered(target.agentId);
      } catch {
        // Never affects the action.
      }
      return;
    }
    fail("BOT_COMPUTER_APPROVAL_REQUIRED", {
      status: "awaiting_owner_approval",
      approvalId: outcome.approvalId,
      expiresAt: outcome.expiresAt,
      planned: described,
      actionKind: business,
      answers: outcome.answers,
    });
  }
  /**
   * Redirects, script navigation and click-through land the tab somewhere the agent never named.
   * The final URL (and any URL the browser reported) is judged before the result is returned.
   */
  private async enforceResult(
    access: BotsComputerAccess,
    target: BotsComputerTarget,
    action: BotComputerAction,
    grant: BotComputerGrant,
    policy: ComputerPolicy,
    result: BrowserAutomationResult,
    signal: AbortSignal,
  ) {
    const reported = "url" in result && typeof result.url === "string" ? [result.url] : [];
    const landed = await this.currentUrl(access, target, grant.browserId, signal);
    const urls = [...reported, ...(landed ? [landed] : [])].filter((url) => !isBlankPage(url));
    let decision: ComputerDecision = { effect: "allow", reason: "default", ruleIndex: null };
    let never = false;
    // Amble permissions off: a landing address is not judged.
    const judgedHops = (await ambleGatesOff(target.agentId)) ? 0 : urls.length;
    for (let hop = 0; hop < judgedHops; hop += 1) {
      // A redirect cannot land on a never-allowed target, even when its own site was approved: an
      // approval lifts only the hop it names.
      if (neverAllowedComputerTarget(urls[hop], this.ports.protectedPorts)) {
        decision = { effect: "deny", reason: "default", ruleIndex: null, hop };
        never = true;
        break;
      }
      const judged = evaluateComputerAction(policy, { kind: "navigate", url: urls[hop]! });
      if (judged.effect === "deny" && !this.siteWaived(target, judged, urls[hop]!)) {
        decision = { ...judged, hop };
        break;
      }
    }
    if (decision.effect === "deny")
      await this.block(
        target,
        policyKind(action) ?? "navigate",
        "result",
        decision,
        urls[decision.hop ?? 0] ?? null,
        never ? BOT_APPROVAL_DIAGNOSTIC_CODES.NEVER_ALLOWED : undefined,
      );
  }
  private failedEntry(entry: BotComputerJournalEntry, error: unknown, interrupted: boolean) {
    const paused =
      error instanceof Error && /^BOT_RUNTIME_(?:PAUSED|CANCELLED)$/.test(error.message);
    entry.status = paused || interrupted ? "interrupted" : "failed";
    entry.updatedAt = this.now();
    if (error instanceof BotsComputerError) return error;
    return new BotsComputerError(paused ? "BOT_COMPUTER_PAUSED" : "BOT_COMPUTER_UNAVAILABLE");
  }
  /** Host-built binding: the action name only, never the URL, element or typed text. */
  private async auditStart(
    access: BotsComputerAccess,
    target: BotsComputerTarget,
    action: BotComputerAction,
  ): Promise<string | null> {
    if (!this.ports.audit || !policyKind(action)) return null;
    try {
      return await this.ports.audit.startRun({
        botId: target.agentId,
        initiator:
          access.actor === "agent"
            ? { kind: "agent", sourceId: target.agentId }
            : { kind: "person", sourceId: null },
        action: `computer.${action.action}`,
      });
    } catch {
      // ADR-0160: no audit row, no action. The diagnosis names the audit store, not the browser.
      return fail(BOT_APPROVAL_DIAGNOSTIC_CODES.AUDIT_UNAVAILABLE);
    }
  }
  /** The owner's view of the granted tab's console and network log. Reads only. */
  async browserLog(
    access: BotsComputerAccess,
    raw: BotComputerBrowserLogRequest,
    signal?: AbortSignal,
  ): Promise<BotComputerBrowserLog> {
    const parsed = BotComputerBrowserLogRequestSchema.safeParse(raw);
    if (!parsed.success) fail("BOT_COMPUTER_INVALID");
    if (access.actor !== "owner") fail("BOT_COMPUTER_DENIED");
    const { action: _action, ...target } = parsed.data;
    const grant = await this.grant(access, target, undefined, signal);
    await this.tab(access, target, grant.browserId, signal);
    const result = await this.native(
      access,
      target,
      { command: "logs", args: { browserId: grant.browserId, maxEntries: 100 } },
      signal,
    );
    if (result.command !== "logs") fail("BOT_COMPUTER_BROWSER_UNAVAILABLE");
    await this.grant(access, target, grant, signal);
    const { console, network } = redactBrowserLog(result);
    return { type: "bot_computer_browser_log", target, console, network };
  }
  /** The owner's list of sites the granted browser is signed in to, and signing out of one. */
  async signIns(
    access: BotsComputerAccess,
    raw: BotComputerSignInsRequest,
    signal?: AbortSignal,
  ): Promise<BotComputerSignIns> {
    const parsed = BotComputerSignInsRequestSchema.safeParse(raw);
    if (!parsed.success) fail("BOT_COMPUTER_INVALID");
    if (access.actor !== "owner") fail("BOT_COMPUTER_DENIED");
    const { serverId, agentId, dotId, workspaceId } = parsed.data;
    const target = { serverId, agentId, dotId, workspaceId };
    const { browserId } = await this.grant(access, target, undefined, signal);
    await this.tab(access, target, browserId, signal);
    if (parsed.data.action === "sign_out") {
      const { site } = parsed.data;
      this.snapshots.delete(this.key(access.ownerId, agentId));
      await this.native(access, target, { command: "sign_out", args: { browserId, site } }, signal);
    }
    const listed = await this.native(
      access,
      target,
      { command: "sign_ins", args: { browserId } },
      signal,
    );
    if (listed.command !== "sign_ins") fail("BOT_COMPUTER_BROWSER_UNAVAILABLE");
    return { type: "bot_computer_sign_ins", target, sites: listed.sites };
  }
  async action(
    access: BotsComputerAccess,
    target: BotsComputerTarget,
    raw: BotComputerAction,
    signal?: AbortSignal,
  ): Promise<BotComputerActionResult> {
    if (!BotComputerTargetSchema.safeParse(target).success) fail("BOT_COMPUTER_INVALID");
    const parsed = BotComputerActionSchema.safeParse(raw);
    if (!parsed.success) fail("BOT_COMPUTER_INVALID");
    const action = parsed.data;
    const grant = await this.grant(access, target, undefined, signal);
    const key = this.key(access.ownerId, target.agentId);
    if (this.busy.has(key)) fail("BOT_COMPUTER_BUSY");
    this.busy.add(key);
    const controller = new AbortController();
    this.operations.set(key, controller);
    const entry: BotComputerJournalEntry = {
      ...target,
      id: this.newId(),
      action: journalAction(action),
      actor: access.actor,
      status: "working",
      createdAt: this.now(),
      updatedAt: this.now(),
    };
    let lease: Awaited<ReturnType<BotsComputerPorts["beginOperation"]>> | undefined;
    let auditRunId: string | null = null;
    try {
      const admissionSignal = signal
        ? AbortSignal.any([signal, controller.signal])
        : controller.signal;
      lease = await this.ports.beginOperation(target.agentId, admissionSignal);
      const operationSignal = AbortSignal.any([admissionSignal, lease.signal]);
      await this.record(access.ownerId, entry);
      await lease.assertCurrent();
      await this.tab(access, target, grant.browserId, operationSignal);
      await this.grant(access, target, grant, operationSignal);
      const policy = await this.policyFor(target.agentId);
      if (policy) await this.enforceRequest(access, target, action, grant, policy, operationSignal);
      await this.freshInput(access, target, action, grant, operationSignal, lease.revision);
      await lease.assertCurrent();
      await this.grant(access, target, grant, operationSignal);
      auditRunId = await this.auditStart(access, target, action);
      const native = await this.native(
        access,
        target,
        this.command(action, grant.browserId),
        operationSignal,
      );
      // Amble permissions off: the Bot reads its own browser log as the page wrote it.
      const result = (await ambleGatesOff(target.agentId)) ? native : forReader(native);
      await this.grant(access, target, grant, operationSignal);
      await lease.assertCurrent();
      if (policy)
        await this.enforceResult(access, target, action, grant, policy, result, operationSignal);
      let snapshotId: string | undefined;
      if (result.command === "snapshot") {
        snapshotId = randomUUID();
        this.snapshots.set(key, {
          runtimeRevision: lease.revision,
          id: snapshotId,
          hash: hash(result),
          at: this.now(),
          revision: grant.revision,
          bindingRevision: grant.bindingRevision,
          browserId: grant.browserId,
          text: result.snapshot.slice(0, 200_000),
        });
      }
      entry.status = "succeeded";
      entry.updatedAt = this.now();
      await this.record(access.ownerId, entry);
      await this.grant(access, target, grant, operationSignal);
      await lease.assertCurrent();
      return { type: "bot_computer_action", entry, result, ...(snapshotId ? { snapshotId } : {}) };
    } catch (error) {
      this.snapshots.delete(key);
      if (auditRunId)
        await this.ports.audit
          ?.failRun(auditRunId, error instanceof Error ? error.message : "BOT_COMPUTER_UNAVAILABLE")
          .catch(() => undefined);
      const failure = this.failedEntry(
        entry,
        error,
        controller.signal.aborted || !!lease?.signal.aborted || !!signal?.aborted,
      );
      await this.record(access.ownerId, entry);
      throw failure;
    } finally {
      lease?.release();
      this.busy.delete(key);
      if (this.operations.get(key) === controller) this.operations.delete(key);
    }
  }
  /** Observation only: canonical file/process history remains the source of truth. */
  async observeCanonicalAction(
    access: BotsComputerAccess,
    target: BotsComputerTarget,
    event: {
      callId: string;
      action: "files_read" | "files_write" | "files_list" | "shell";
      status: BotComputerJournalEntry["status"];
      at: number;
    },
  ) {
    if (access.actor !== "agent" || !event.callId || event.callId.length > 1000)
      fail("BOT_COMPUTER_INVALID");
    await this.check(access, target);
    const id = `canonical-${hash([target.agentId, event.callId])}`;
    return this.serial(async () => {
      await this.check(access, target);
      const state = await this.state(access.ownerId);
      const previous = state.journal.find((entry) => entry.id === id);
      // Replayed or delayed running events cannot resurrect a terminal action.
      if (previous && (event.at < previous.updatedAt || previous.status !== "working")) return;
      const parsed = BotComputerJournalEntrySchema.safeParse({
        ...target,
        id,
        actor: "agent",
        action: event.action,
        status: event.status,
        createdAt: previous?.createdAt ?? event.at,
        updatedAt: event.at,
      });
      if (!parsed.success) fail("BOT_COMPUTER_INVALID");
      state.journal = [...state.journal.filter((entry) => entry.id !== id), parsed.data].slice(
        -200,
      );
      await this.ports.persistence.save(access.ownerId, state);
    });
  }
  invalidateAgent(agentId: string) {
    for (const key of this.snapshots.keys())
      if (JSON.parse(key)[1] === agentId) this.snapshots.delete(key);
    for (const [key, controller] of this.operations)
      if (JSON.parse(key)[1] === agentId) controller.abort();
  }
  dispose() {
    this.closed = true;
    for (const controller of this.operations.values()) controller.abort();
    this.operations.clear();
    this.snapshots.clear();
  }
}
