import { afterEach, expect, it, vi } from "vitest";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import type {
  BotConnectionMonitorSource,
  BotConnectionTarget,
  BotConnectionContentResult,
} from "@getpaseo/protocol/bot-connections";
import {
  BotsConnectionsService,
  BotsConnectionsError,
  FileBotsConnectionsPersistence,
  registerBotsConnectionToolsInScope,
  type BotsConnectionsPorts,
  type BotsConnectionsState,
  type BotsConnectionMonitorContext,
  type BotsConnectionRuleCheckResult,
  type BotsConnectionRuleCheckAcknowledgement,
} from "./index.js";
import type { PaseoToolDefinition } from "../../../../server/agent/tools/types.js";

const target = { agentId: "agent", dotId: "dot", workspaceId: "workspace" };
const services: BotsConnectionsService[] = [];
afterEach(() => {
  services.splice(0).forEach((service) => service.dispose());
  vi.useRealTimers();
});
async function fixture(resourcesOnly = false) {
  let state: BotsConnectionsState | null = null;
  let reservation: BotConnectionTarget | null = null;
  let current: BotsConnectionMonitorContext | null = null;
  let allowed = true;
  let now = Date.now();
  const owner = {
    ownerId: "owner",
    callerId: "local-owner",
    actor: "owner" as const,
    authorize: async () => true,
  };
  const agent = {
    ownerId: "owner",
    callerId: "agent",
    agentId: "agent",
    actor: "agent" as const,
    authorize: async () => true,
  };
  const schema = {
    type: "object",
    properties: { mailbox: { type: "string" } },
    required: ["mailbox"],
    additionalProperties: false,
  };
  const call = vi.fn(async () => ({ text: "mail", isError: false, truncated: false }));
  const readResource = vi.fn<NonNullable<BotsConnectionsPorts["readResource"]>>(async () => ({
    text: "resource",
    isError: false,
    truncated: false,
  }));
  const ports: BotsConnectionsPorts = {
    persistence: {
      load: async () => structuredClone(state),
      save: async (_owner, value, assertCurrent) => {
        assertCurrent?.();
        state = structuredClone(value);
      },
      reserve: async (_owner, value) => {
        reservation = structuredClone(value);
      },
      loadReservation: async () => reservation,
    },
    registrySnapshot: () => ({
      revision: "registry",
      servers: {
        mail: {
          type: "http",
          url: "https://registered.test/mcp",
          headers: { Authorization: "Bearer PRIVATE" },
        },
      },
    }),
    authorizeAgent: async () => true,
    getBinding: async () => ({ ...target, revision: 1, spaceIds: ["space"] }),
    nativeMcpSuppressed: () => true,
    cancelAgentRun: async () => {},
    now: () => now,
    monitorContext: async () => current,
    discover: async () => ({
      tools: resourcesOnly
        ? []
        : [
            { name: "read", inputSchema: schema, annotations: { readOnlyHint: true } },
            { name: "send", inputSchema: schema },
            { name: "uncertain", inputSchema: schema },
          ],
      resources: [{ uri: "mail://inbox", name: "Inbox" }],
      partial: false,
    }),
    call,
    readResource,
  };
  const make = () => {
    const service = new BotsConnectionsService(ports);
    services.push(service);
    return service;
  };
  const service = make();
  const run = (input: Record<string, unknown>, access = owner as typeof owner | typeof agent) =>
    service.execute(access, { target, ...input });
  await service.reserveManagedAgent(
    { ...owner, authorizePreparedWorkspace: async () => true },
    target,
  );
  await service.enrollManagedAgent(owner, {
    ...target,
    pageBindingRevision: 1,
    connectedApps: true,
  });
  await run({ action: "set_global", enabled: true, expectedRevision: 0 });
  await run({ action: "refresh_catalog", serverName: "mail", expectedRevision: 0 });
  await run({ action: "set_server", serverName: "mail", expectedRevision: 1, enabled: true });
  const catalog = () => state!.catalogs[0]!;
  const enableRead = () =>
    run({
      action: "set_tool",
      serverName: "mail",
      toolName: "read",
      expectedRevision: catalog().revision,
      enabled: true,
      requiresApproval: false,
    });
  const capture = async (name = "read", uri?: string) => {
    const result = await run({
      action: "capture_monitor_source",
      serverName: "mail",
      operation: uri
        ? { kind: "resource", uri }
        : { kind: "tool", name, arguments: { mailbox: "inbox" } },
      expectedCatalogRevision: catalog().revision,
      expectedConfigRevision: catalog().configRevision,
      expiresAt: now + 86400000,
    });
    if (result.type !== "monitor-source") throw new Error("source");
    return result.source;
  };
  const context = (sources: BotConnectionMonitorSource[]) => {
    const next: BotsConnectionMonitorContext = {
      responsibilityId: "responsibility",
      revision: 1,
      wakeId: "wake",
      expiresAt: now + 86400000,
      sources,
      authorize: async () => allowed,
      assertCurrent: () => {
        if (!allowed) throw new BotsConnectionsError("BOT_CONNECTIONS_DENIED");
        if (current !== next) throw new BotsConnectionsError("BOT_CONNECTIONS_CHANGED");
      },
    };
    current = next;
    return next;
  };
  const prepare = async (source: BotConnectionMonitorSource, sequence: number) => {
    const result = await service.prepareMonitorRead(agent, current!, source, sequence);
    if (result.type !== "action") throw new Error("action");
    return result.action;
  };
  return {
    service,
    ports,
    owner,
    agent,
    run,
    make,
    capture,
    context,
    prepare,
    enableRead,
    catalog,
    call,
    readResource,
    getState: () => state!,
    revoke: () => {
      allowed = false;
    },
    expire: () => {
      now += 86400001;
    },
    advance: (ms: number) => {
      now += ms;
    },
    now: () => now,
  };
}

async function ruleFixture(twoSources = false, resourceOnly = false) {
  const f = await fixture(resourceOnly);
  if (!resourceOnly) await f.enableRead();
  if (twoSources || resourceOnly)
    await f.run({
      action: "set_resource",
      serverName: "mail",
      uri: "mail://inbox",
      expectedRevision: f.catalog().revision,
      enabled: true,
    });
  const sources = [await f.capture("read", resourceOnly ? "mail://inbox" : undefined)];
  if (twoSources) sources.push(await f.capture("read", "mail://inbox"));
  const context = f.context(sources);
  context.rule = {
    policyDigest: "a".repeat(64),
    checkId: "check-1",
    runId: "run-1",
    deadlineAt: f.now() + 60_000,
    sourceSlots: sources.map((source, index) => ({
      slot: "slot-" + index,
      sourceSeal: source.seal,
    })),
  };
  return { ...f, sources, current: context };
}
function ruleAck(result: BotsConnectionRuleCheckResult): BotsConnectionRuleCheckAcknowledgement {
  return {
    check: result.check,
    checkpointId: "checkpoint-1",
    checkpointDigest: "c".repeat(64),
    completionId: "report-1",
    completionDigest: "d".repeat(64),
    observations: result.observations.map((row) => ({
      slot: row.slot,
      sourceSeal: row.seal,
      actionId: row.actionId,
      effectSequence: row.effectSequence,
      fingerprint: row.fingerprint,
    })),
    assertCommitted: vi.fn(),
  };
}
it("atomically assigns the whole source vector before any dispatch and recovers it without extra reads", async () => {
  const f = await ruleFixture(true);
  f.call.mockImplementation(async () => {
    expect(f.getState().ruleChecks[0]!.assignments).toHaveLength(2);
    expect(f.getState().actions).toHaveLength(2);
    return { text: "inbox snapshot", isError: false, truncated: false };
  });
  const first = await f.service.checkRuleSources(f.agent, f.current);
  expect(first.observations).toHaveLength(2);
  expect(() => first.assertCurrent()).not.toThrow();
  const next = await f.service.checkRuleSources(f.agent, f.current);
  expect(next.observations.map((row) => [row.actionId, row.fingerprint])).toEqual(
    first.observations.map((row) => [row.actionId, row.fingerprint]),
  );
  expect(f.call).toHaveBeenCalledOnce();
  expect(f.readResource).toHaveBeenCalledOnce();
  expect(f.getState().ruleChecks).toHaveLength(1);
});
it("supports resource-only rule observations with exact registered URI, not an invented tool", async () => {
  const f = await ruleFixture(false, true);
  const result = await f.service.checkRuleSources(f.agent, f.current);
  expect(result.observations[0]!.result.text).toBe("resource");
  expect(f.readResource).toHaveBeenCalledOnce();
  expect(f.readResource.mock.calls[0]![1]).toBe("mail://inbox");
  expect(f.call).not.toHaveBeenCalled();
});
it("keeps identical result fingerprints stable across different action/check/wake identities", async () => {
  const f = await ruleFixture();
  const first = await f.service.checkRuleSources(f.agent, f.current);
  const next = f.context(f.sources);
  next.revision = 2;
  next.wakeId = "wake-2";
  next.rule = { ...f.current.rule!, checkId: "check-2", runId: "run-2" };
  const second = await f.service.checkRuleSources(f.agent, next);
  expect(second.observations[0]!.actionId).not.toBe(first.observations[0]!.actionId);
  expect(second.observations[0]!.fingerprint).toBe(first.observations[0]!.fingerprint);
  expect(second.observations[0]!.fingerprint).not.toBe(f.getState().actions[1]!.digest);
  f.call.mockResolvedValueOnce({ text: "changed inbox", isError: false, truncated: false });
  const thirdContext = f.context(f.sources);
  thirdContext.revision = 3;
  thirdContext.wakeId = "wake-3";
  thirdContext.rule = { ...next.rule, checkId: "check-3", runId: "run-3" };
  const third = await f.service.checkRuleSources(f.agent, thirdContext);
  expect(third.observations[0]!.fingerprint).not.toBe(first.observations[0]!.fingerprint);
});
it("denies direct rule preparation and a missing actual monitor-context port before any source action", async () => {
  const f = await ruleFixture();
  await expect(f.service.prepareMonitorRead(f.agent, f.current, f.sources[0]!, 1)).rejects.toThrow(
    "BOT_CONNECTIONS_DENIED",
  );
  await expect(
    f.run(
      {
        action: "prepare_action",
        serverName: "mail",
        toolName: "read",
        expectedCatalogRevision: f.catalog().revision,
        expectedConfigRevision: f.catalog().configRevision,
        arguments: { mailbox: "inbox" },
        effectSequence: 1,
      },
      f.agent,
    ),
  ).rejects.toThrow("BOT_CONNECTIONS_DENIED");
  f.ports.monitorContext = undefined;
  await expect(f.service.checkRuleSources(f.agent, f.current)).rejects.toThrow(
    "BOT_CONNECTIONS_DENIED",
  );
  expect(f.getState().actions).toHaveLength(0);
  expect(f.call).not.toHaveBeenCalled();
});
it.each(["cold-native", "ordinary-fallback"] as const)(
  "denies rule collection without genuine %s authority",
  async (kind) => {
    const f = await ruleFixture();
    if (kind === "cold-native") f.ports.nativeMcpSuppressed = () => false;
    else f.ports.monitorContext = async () => null;
    await expect(f.service.checkRuleSources(f.agent, f.current)).rejects.toThrow(
      kind === "cold-native" ? "BOT_CONNECTIONS_DENIED" : "BOT_CONNECTIONS_CHANGED",
    );
    expect(f.getState().ruleChecks).toHaveLength(0);
    expect(f.call).not.toHaveBeenCalled();
  },
);
it("does not dispatch an expired unassigned check or replace an already assigned check identity", async () => {
  const expired = await ruleFixture();
  expired.advance(60_001);
  await expect(expired.service.checkRuleSources(expired.agent, expired.current)).rejects.toThrow(
    "BOT_CONNECTIONS_EXPIRED",
  );
  expect(expired.getState().ruleChecks).toHaveLength(0);
  expect(expired.call).not.toHaveBeenCalled();
  const f = await ruleFixture();
  await f.service.checkRuleSources(f.agent, f.current);
  f.current.rule = { ...f.current.rule!, checkId: "replacement" };
  await expect(f.service.checkRuleSources(f.agent, f.current)).rejects.toThrow(
    "BOT_CONNECTIONS_CONFLICT",
  );
  expect(f.call).toHaveBeenCalledOnce();
});
it("refreshes known timely committed outcomes after collection deadline without a new effect", async () => {
  const f = await ruleFixture(true);
  const first = await f.service.checkRuleSources(f.agent, f.current);
  expect(
    f
      .getState()
      .ruleChecks[0]!.assignments.every(
        (row) => row.committedAt !== null && row.committedAt < f.current.rule!.deadlineAt,
      ),
  ).toBe(true);
  f.advance(60_001);
  const fresh = await f.service.checkRuleSources(f.agent, f.current);
  expect(fresh.observations.map((row) => row.fingerprint)).toEqual(
    first.observations.map((row) => row.fingerprint),
  );
  expect(() => fresh.assertCurrent()).not.toThrow();
  expect(f.call).toHaveBeenCalledOnce();
  expect(f.readResource).toHaveBeenCalledOnce();
});
it("fences the actual rule send after final async authorization when collection deadline elapses", async () => {
  const f = await ruleFixture();
  const send = vi.fn();
  f.ports.call = async (_config, _name, _args, _check, _signal, authorize) => {
    const guard = await authorize?.();
    await Promise.resolve();
    f.advance(60_001);
    guard?.();
    send();
    return { text: "late", isError: false, truncated: false };
  };
  // The persisted row is unknown; delivery of any non-result row after the deadline is fenced as expired.
  await expect(f.service.checkRuleSources(f.agent, f.current)).rejects.toThrow(
    "BOT_CONNECTIONS_EXPIRED",
  );
  expect(send).not.toHaveBeenCalled();
  expect(f.getState().actions[0]!.status).toBe("unknown");
  expect(f.getState().ruleChecks[0]!.assignments[0]!.committedAt).toBeNull();
});
it("cannot mark a result timely when its persistence resolves beyond the immutable deadline", async () => {
  const f = await ruleFixture();
  const save = f.ports.persistence.save;
  let late = true;
  f.ports.persistence.save = async (...args) => {
    await save(...args);
    if (late && args[1].actions.some((row) => row.status === "result")) {
      late = false;
      f.advance(60_001);
    }
  };
  await expect(f.service.checkRuleSources(f.agent, f.current)).rejects.toThrow(
    "BOT_CONNECTIONS_EXPIRED",
  );
  expect(f.getState().ruleChecks[0]!.assignments[0]!.committedAt).toBeNull();
  expect(f.getState().actions[0]!.status).toBe("unknown");
  expect(f.getState().actions[0]!.code).toBe("BOT_CONNECTIONS_UNKNOWN");
  expect(f.call).toHaveBeenCalledOnce();
});
it("retains pending approval and never dispatches it after the original check deadline", async () => {
  const f = await ruleFixture();
  await f.run({
    action: "set_tool",
    serverName: "mail",
    toolName: "read",
    expectedRevision: f.catalog().revision,
    enabled: true,
    requiresApproval: true,
  });
  const source = await f.capture();
  const current = f.context([source]);
  current.rule = { ...f.current.rule!, sourceSlots: [{ slot: "slot-0", sourceSeal: source.seal }] };
  await expect(f.service.checkRuleSources(f.agent, current)).rejects.toThrow(
    "BOT_CONNECTIONS_APPROVAL_REQUIRED",
  );
  const assignment = f.getState().ruleChecks[0]!.assignments[0]!;
  f.advance(60_001);
  await expect(f.service.checkRuleSources(f.agent, current)).rejects.toThrow(
    "BOT_CONNECTIONS_EXPIRED",
  );
  expect(f.getState().ruleChecks[0]!.assignments[0]!.actionId).toBe(assignment.actionId);
  expect(f.call).not.toHaveBeenCalled();
});
it("retains Unknown through repeated collection and service recreation with no replay", async () => {
  const f = await ruleFixture();
  f.call.mockRejectedValueOnce(new Error("lost source acknowledgement"));
  await expect(f.service.checkRuleSources(f.agent, f.current)).rejects.toThrow(
    "BOT_CONNECTIONS_UNKNOWN",
  );
  const actionId = f.getState().ruleChecks[0]!.assignments[0]!.actionId;
  f.service.dispose();
  const restored = f.make();
  await expect(restored.checkRuleSources(f.agent, f.current)).rejects.toThrow(
    "BOT_CONNECTIONS_UNKNOWN",
  );
  expect(f.getState().ruleChecks[0]!.assignments[0]!.actionId).toBe(actionId);
  expect(f.getState().actions[0]!.status).toBe("unknown");
  expect(f.call).toHaveBeenCalledOnce();
});
const ineligibleRuleResults: Array<[string, BotConnectionContentResult]> = [
  ["error", { text: "failed", isError: true, truncated: false }],
  ["truncated", { text: "some", isError: false, truncated: true }],
  ["incomplete", { text: "some", isError: false, truncated: false, incomplete: true }],
  ["empty", { text: "  ", isError: false, truncated: false }],
  ["redaction", { text: "[redacted]", isError: false, truncated: false }],
  ["omitted kind", { text: "some", isError: false, truncated: false, contentKinds: ["image"] }],
];
it.each(ineligibleRuleResults)(
  "does not fingerprint %s as complete rule coverage or reread it",
  async (_name, result) => {
    const f = await ruleFixture();
    f.ports.call = async () => result;
    await expect(f.service.checkRuleSources(f.agent, f.current)).rejects.toThrow(
      "BOT_CONNECTIONS_UNAVAILABLE",
    );
    await expect(f.service.checkRuleSources(f.agent, f.current)).rejects.toThrow(
      "BOT_CONNECTIONS_UNAVAILABLE",
    );
    expect(f.getState().actions).toHaveLength(1);
  },
);
it("rejects a partial catalog despite successful assigned data, and accepts complete structured snapshots", async () => {
  const f = await ruleFixture();
  f.catalog().partial = true;
  await expect(f.service.checkRuleSources(f.agent, f.current)).rejects.toThrow(
    "BOT_CONNECTIONS_UNAVAILABLE",
  );
  expect(f.call).toHaveBeenCalledOnce();
  const structured = await ruleFixture();
  structured.ports.call = async () => ({
    text: '{"messages":[{"id":"m1"}]}',
    isError: false,
    truncated: false,
    contentKinds: ["structured"],
  });
  const result = await structured.service.checkRuleSources(structured.agent, structured.current);
  expect(result.observations[0]!.fingerprint).toMatch(/^[a-f0-9]{64}$/);
});
it.each(["wake", "generation", "config", "expiry"] as const)(
  "retained final rule observation guard denies late %s loss",
  async (kind) => {
    const f = await ruleFixture();
    const result = await f.service.checkRuleSources(f.agent, f.current);
    await Promise.resolve();
    if (kind === "wake") f.revoke();
    if (kind === "generation") await f.service.invalidateRegistry();
    if (kind === "config")
      f.ports.registrySnapshot = () => ({
        revision: "registry",
        servers: {
          mail: { type: "http", url: "https://replacement.test/mcp" },
        },
      });
    if (kind === "expiry") f.expire();
    expect(() => result.assertCurrent()).toThrow();
    expect(f.call).toHaveBeenCalledOnce();
  },
);
it("pins unacknowledged observations, rejects invented acknowledgements, and permits exact ack recovery", async () => {
  const f = await ruleFixture();
  const result = await f.service.checkRuleSources(f.agent, f.current);
  const action = f.getState().actions[0]!;
  await expect(
    f.run({ action: "retire_actions", throughSequence: action.sequence }),
  ).rejects.toThrow("BOT_CONNECTIONS_CONFLICT");
  const ack = ruleAck(result);
  await expect(
    f.service.acknowledgeRuleCheck(f.owner, {
      ...ack,
      observations: ack.observations.map((row) => ({ ...row, fingerprint: "e".repeat(64) })),
    }),
  ).rejects.toThrow("BOT_CONNECTIONS_CONFLICT");
  expect(f.getState().ruleChecks[0]!.acknowledgement).toBeNull();
  await f.service.acknowledgeRuleCheck(f.owner, ack);
  await f.service.acknowledgeRuleCheck(f.owner, ack);
  await expect(
    f.service.acknowledgeRuleCheck(f.owner, { ...ack, completionId: "different" }),
  ).rejects.toThrow("BOT_CONNECTIONS_CONFLICT");
  await f.run({ action: "retire_actions", throughSequence: action.sequence });
  await f.service.acknowledgeRuleCheck(f.owner, ack);
  await expect(f.service.checkRuleSources(f.agent, f.current)).rejects.toThrow(
    "BOT_CONNECTIONS_RETIRED",
  );
  expect(f.call).toHaveBeenCalledOnce();
});
it("metadata ack can reconcile after the wake ends and lost save acknowledgement without another source read", async () => {
  const f = await ruleFixture();
  const result = await f.service.checkRuleSources(f.agent, f.current);
  const ack = ruleAck(result);
  const save = f.ports.persistence.save;
  let lose = true;
  f.ports.persistence.save = async (...args) => {
    await save(...args);
    if (lose) {
      lose = false;
      throw new Error("lost ack response");
    }
  };
  f.context([]);
  await expect(f.service.acknowledgeRuleCheck(f.owner, ack)).rejects.toThrow("lost ack response");
  await f.service.acknowledgeRuleCheck(f.owner, ack);
  expect(f.call).toHaveBeenCalledOnce();
  expect(f.getState().ruleChecks[0]!.acknowledgement).toMatch(/^[a-f0-9]{64}$/);
});
it("checks the captured durable checkpoint guard at ack commit and retires old output proof after ack save", async () => {
  const f = await ruleFixture();
  const result = await f.service.checkRuleSources(f.agent, f.current);
  const ack = {
    ...ruleAck(result),
    allowed: true,
    assertCommitted() {
      if (!this.allowed) throw new Error("checkpoint-retired");
    },
  };
  const load = f.ports.persistence.load;
  const held = heldOutput();
  let block = true;
  f.ports.persistence.load = async (...args) => {
    const value = await load(...args);
    if (block) {
      block = false;
      held.enter();
      await held.held;
    }
    return value;
  };
  const pending = f.service.acknowledgeRuleCheck(f.owner, ack);
  await held.entered;
  ack.allowed = false;
  held.release();
  await expect(pending).rejects.toThrow("checkpoint-retired");
  expect(f.getState().ruleChecks[0]!.acknowledgement).toBeNull();
  ack.allowed = true;
  await f.service.acknowledgeRuleCheck(f.owner, ack);
  expect(() => result.assertCurrent()).toThrow("BOT_CONNECTIONS_CHANGED");
  const fresh = await f.service.checkRuleSources(f.agent, f.current);
  expect(() => fresh.assertCurrent()).not.toThrow();
  expect(f.call).toHaveBeenCalledOnce();
});
it("accepts genuine quiet outbox identities and the existing checkpoint/completion ID bounds", async () => {
  const f = await ruleFixture();
  const result = await f.service.checkRuleSources(f.agent, f.current);
  const quietId =
    "song-responsibility-00000000-0000-4000-8000-000000000000-source-checkpoint-" + "e".repeat(64);
  expect(quietId.length).toBeGreaterThan(120);
  await f.service.acknowledgeRuleCheck(f.owner, { ...ruleAck(result), completionId: quietId });
  const boundary = await ruleFixture();
  const other = await boundary.service.checkRuleSources(boundary.agent, boundary.current);
  await boundary.service.acknowledgeRuleCheck(boundary.owner, {
    ...ruleAck(other),
    checkpointId: "p".repeat(200),
    completionId: "q".repeat(512),
  });
  expect(boundary.getState().ruleChecks[0]!.acknowledgement).toMatch(/^[a-f0-9]{64}$/);
});
it.each([
  ["checkpointId", 201],
  ["completionId", 513],
] as const)("rejects %s past the accepted metadata identity bound", async (field, length) => {
  const f = await ruleFixture();
  const result = await f.service.checkRuleSources(f.agent, f.current);
  await expect(
    f.service.acknowledgeRuleCheck(f.owner, {
      ...ruleAck(result),
      [field]: "x".repeat(length),
    }),
  ).rejects.toThrow("BOT_CONNECTIONS_INVALID");
  expect(f.getState().ruleChecks[0]!.acknowledgement).toBeNull();
});
it("retains the checkpoint/current-owner guard through an awaited acknowledgement write", async () => {
  const f = await ruleFixture();
  const result = await f.service.checkRuleSources(f.agent, f.current);
  const ack = {
    ...ruleAck(result),
    allowed: true,
    assertCommitted() {
      if (!this.allowed) throw denied;
    },
  };
  const denied = new Error("owner-or-checkpoint-retired-during-save");
  const gate = heldOutput();
  const save = f.ports.persistence.save;
  f.ports.persistence.save = async (owner, state, assertCurrent) => {
    if (state.ruleChecks.some((row) => row.acknowledgement)) {
      expect(assertCurrent).toEqual(expect.any(Function));
      gate.enter();
      await gate.held;
    }
    await save(owner, state, assertCurrent);
  };
  const pending = f.service.acknowledgeRuleCheck(f.owner, ack);
  await gate.entered;
  ack.allowed = false;
  gate.release();
  await expect(pending).rejects.toBe(denied);
  expect(f.getState().ruleChecks[0]!.acknowledgement).toBeNull();
  expect(f.call).toHaveBeenCalledOnce();
});
it("preserves arbitrary acknowledgement writer uncertainty without reporting a committed ack", async () => {
  const f = await ruleFixture();
  const result = await f.service.checkRuleSources(f.agent, f.current);
  const uncertainty = new Error("unclassified-writer-failure");
  const save = f.ports.persistence.save;
  f.ports.persistence.save = async (...args) => {
    if (args[1].ruleChecks.some((row) => row.acknowledgement)) throw uncertainty;
    return save(...args);
  };
  await expect(f.service.acknowledgeRuleCheck(f.owner, ruleAck(result))).rejects.toBe(uncertainty);
  expect(f.getState().ruleChecks[0]!.acknowledgement).toBeNull();
});
it("real guarded file persistence denies revocation during staging and preserves exact original bytes", async () => {
  const f = await ruleFixture();
  const baseline = f.getState();
  const directory = await mkdtemp(path.join(tmpdir(), "amble-bot-guarded-ack-"));
  try {
    const persistence = new FileBotsConnectionsPersistence(directory);
    await persistence.save("owner", baseline);
    const next = structuredClone(baseline);
    next.global.enabled = false;
    const denied = new Error("revoked-before-atomic-rename");
    let allowed = true;
    let checks = 0;
    const pending = persistence.save("owner", next, () => {
      checks++;
      if (!allowed) throw denied;
    });
    // save() is awaiting real directory/staging IO; the final check has not run.
    allowed = false;
    await expect(pending).rejects.toBe(denied);
    expect(checks).toBe(1);
    expect(await persistence.load("owner")).toEqual(baseline);
    await persistence.save("owner", next, () => {
      checks++;
    });
    expect(checks).toBe(2);
    expect(await persistence.load("owner")).toEqual(next);
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});
function heldOutput() {
  let enter!: () => void;
  let release!: () => void;
  const entered = new Promise<void>((resolve) => {
    enter = resolve;
  });
  const held = new Promise<void>((resolve) => {
    release = resolve;
  });
  return { enter, release, entered, held };
}
const monitoredText = "MONITOR_SENSITIVE_RESULT";
async function completedMonitor() {
  const f = await fixture();
  await f.enableRead();
  const source = await f.capture();
  const context = f.context([source]);
  const action = await f.prepare(source, 1);
  f.call.mockResolvedValueOnce({ text: monitoredText, isError: false, truncated: false });
  const result = await f.run(
    { action: "run_action", actionId: action.id, expectedDigest: action.digest },
    f.agent,
  );
  expect(result).toMatchObject({ type: "action", action: { result: { text: monitoredText } } });
  return {
    ...f,
    source,
    action,
    currentContext: context,
    result,
    request: { action: "read_action" as const, target, actionId: action.id },
  };
}
const outputDenials = {
  wake: "BOT_CONNECTIONS_DENIED",
  generation: "BOT_CONNECTIONS_CHANGED",
  config: "BOT_CONNECTIONS_CHANGED",
  global: "BOT_CONNECTIONS_CHANGED",
  tool: "BOT_CONNECTIONS_CHANGED",
  expiry: "BOT_CONNECTIONS_EXPIRED",
  abort: "BOT_CONNECTIONS_DENIED",
} as const;
async function invalidateOutput(
  f: Awaited<ReturnType<typeof fixture>>,
  kind: keyof typeof outputDenials,
  controller: AbortController,
) {
  if (kind === "wake") f.revoke();
  else if (kind === "generation") await f.service.invalidateAgent(target.agentId);
  else if (kind === "config") {
    const registry = f.ports.registrySnapshot();
    f.ports.registrySnapshot = () => ({
      revision: registry.revision,
      servers: { mail: { type: "http", url: "https://replaced.test/mcp" } },
    });
  } else if (kind === "global")
    await f.run({
      action: "set_global",
      expectedRevision: f.getState().global.revision,
      enabled: false,
    });
  else if (kind === "tool")
    await f.run({
      action: "set_tool",
      serverName: "mail",
      toolName: "read",
      expectedRevision: f.catalog().revision,
      enabled: false,
      requiresApproval: false,
    });
  else if (kind === "expiry") f.expire();
  else controller.abort();
}
function monitorTools(f: Awaited<ReturnType<typeof completedMonitor>>) {
  const tools = new Map<string, PaseoToolDefinition>();
  registerBotsConnectionToolsInScope(
    { callerAgentId: target.agentId },
    { service: f.service, resolveAccess: async () => f.agent },
    (name, config, handler) => tools.set(name, { ...config, name, handler } as PaseoToolDefinition),
  );
  return tools;
}

it.each(["wake", "generation", "config", "expiry", "abort"] as const)(
  "denies cached monitored service output after final validation awaits and %s changes",
  async (kind) => {
    const f = await completedMonitor();
    const gate = heldOutput();
    const controller = new AbortController();
    const validate = f.service.assertDelivery.bind(f.service);
    f.service.assertDelivery = async (...args) => {
      const guard = await validate(...args);
      gate.enter();
      await gate.held;
      return guard;
    };
    const output = f.service.execute(f.agent, f.request, controller.signal);
    void output.catch(() => undefined);
    try {
      await Promise.race([
        gate.entered,
        output.then(() => {
          throw new Error("Expected held final service validation");
        }),
      ]);
      await invalidateOutput(f, kind, controller);
    } finally {
      gate.release();
    }
    await expect(output).rejects.toThrow(outputDenials[kind]);
    expect(f.call).toHaveBeenCalledTimes(1);
    expect(f.getState().actions[0]).toMatchObject({
      status: "result",
      result: { text: monitoredText },
    });
  },
);

it.each(["wake", "generation", "config", "global", "tool", "expiry", "abort"] as const)(
  "native monitored tool returns only denial after its final validation awaits and %s changes",
  async (kind) => {
    const f = await completedMonitor();
    const tools = monitorTools(f);
    const gate = heldOutput();
    const controller = new AbortController();
    const validate = f.service.assertDelivery.bind(f.service);
    let validations = 0;
    f.service.assertDelivery = async (...args) => {
      const guard = await validate(...args);
      // First validation belongs to execute(); the second is the tool's actual output boundary.
      if (++validations === 2) {
        gate.enter();
        await gate.held;
      }
      return guard;
    };
    const output = tools
      .get("get_bot_connection_action")!
      .handler({ actionId: f.action.id }, { signal: controller.signal });
    void output.catch(() => undefined);
    try {
      await Promise.race([
        gate.entered,
        output.then(() => {
          throw new Error("Expected held final native tool validation");
        }),
      ]);
      await invalidateOutput(f, kind, controller);
    } finally {
      gate.release();
    }
    const result = await output;
    expect(result).toMatchObject({
      isError: true,
      structuredContent: { code: outputDenials[kind] },
    });
    expect(JSON.stringify(result)).not.toContain(monitoredText);
    expect(f.call).toHaveBeenCalledTimes(1);
  },
);

it("returns a still-current cached monitored outcome through service and native tool without another call", async () => {
  const f = await completedMonitor();
  const guard = await f.service.assertDelivery(f.agent, f.request, f.result);
  expect(guard).toEqual(expect.any(Function));
  expect(guard!).not.toThrow();
  const ownerGuard = await f.service.assertDelivery(f.owner, f.request, f.result);
  expect(ownerGuard).toEqual(expect.any(Function));
  expect(ownerGuard!).not.toThrow();
  await expect(f.service.execute(f.agent, f.request)).resolves.toMatchObject({
    type: "action",
    action: { result: { text: monitoredText } },
  });
  const native = await monitorTools(f)
    .get("get_bot_connection_action")!
    .handler({ actionId: f.action.id }, {});
  expect(native.isError).not.toBe(true);
  expect(native.structuredContent).toMatchObject({
    type: "action",
    action: { result: { text: monitoredText } },
  });
  expect(f.call).toHaveBeenCalledTimes(1);
});

it.each(["owner", "agent"] as const)(
  "never recovers monitored %s action data through an ordinary null-context fallback",
  async (actor) => {
    const f = await completedMonitor();
    f.ports.monitorContext = async () => null;
    await expect(f.service.execute(f[actor], f.request)).rejects.toThrow(
      actor === "owner" ? "BOT_CONNECTIONS_DENIED" : "BOT_CONNECTIONS_CHANGED",
    );
    expect(f.call).toHaveBeenCalledTimes(1);
  },
);

it("fails closed when an untyped monitor context omits the required synchronous current fence", async () => {
  const f = await completedMonitor();
  delete (f.currentContext as Partial<BotsConnectionMonitorContext>).assertCurrent;
  await expect(f.service.assertDelivery(f.agent, f.request, f.result)).rejects.toThrow(
    "BOT_CONNECTIONS_DENIED",
  );
  expect(f.call).toHaveBeenCalledTimes(1);
});

async function pendingMonitor(resource = false) {
  const f = await fixture(resource);
  if (resource)
    await f.run({
      action: "set_resource",
      serverName: "mail",
      uri: "mail://inbox",
      enabled: true,
      expectedRevision: f.catalog().revision,
    });
  else await f.enableRead();
  const source = await f.capture("read", resource ? "mail://inbox" : undefined);
  f.context([source]);
  const action = await f.prepare(source, 1);
  return { ...f, source, action };
}
async function waitForSend(gate: ReturnType<typeof heldOutput>, output: Promise<unknown>) {
  await Promise.race([
    gate.entered,
    output.then(() => {
      throw new Error("Expected held final send");
    }),
  ]);
}
it.each([
  [false, "wake", "BOT_CONNECTIONS_DENIED"],
  [false, "config", "BOT_CONNECTIONS_CHANGED"],
  [false, "expiry", "BOT_CONNECTIONS_DENIED"],
  [false, "global", "BOT_CONNECTIONS_DENIED"],
  [false, "tool", "BOT_CONNECTIONS_CHANGED"],
  [true, "wake", "BOT_CONNECTIONS_DENIED"],
  [true, "config", "BOT_CONNECTIONS_CHANGED"],
  [true, "expiry", "BOT_CONNECTIONS_DENIED"],
] as const)(
  "resource=%s denies final send after async authorization and %s loss",
  async (resource, kind, code) => {
    const f = await pendingMonitor(resource);
    const gate = heldOutput();
    const send = vi.fn();
    const dispatch = async (check: () => void, authorize?: () => Promise<void | (() => void)>) => {
      const proof = await authorize?.();
      gate.enter();
      await gate.held;
      if (proof) proof();
      else check();
      send();
      return { text: "must not send", isError: false, truncated: false };
    };
    f.ports.call = async (_config, _name, _args, check, _signal, authorize) =>
      dispatch(check, authorize);
    f.ports.readResource = async (_config, _uri, check, _signal, authorize) =>
      dispatch(check, authorize);
    const output = f.run(
      { action: "run_action", actionId: f.action.id, expectedDigest: f.action.digest },
      f.agent,
    );
    void output.catch(() => undefined);
    try {
      await waitForSend(gate, output);
      await invalidateOutput(f, kind, new AbortController());
    } finally {
      gate.release();
    }
    await expect(output).rejects.toThrow(code);
    expect(send).not.toHaveBeenCalled();
    expect(f.getState().actions[0]).toMatchObject({
      id: f.action.id,
      status: "unknown",
      result: null,
    });
  },
);
it("does not send or replay when the source generation is invalidated after async authorization", async () => {
  const f = await pendingMonitor();
  const gate = heldOutput();
  const send = vi.fn();
  f.ports.call = async (_config, _name, _args, check, _signal, authorize) => {
    const proof = await authorize?.();
    gate.enter();
    await gate.held;
    if (proof) proof();
    else check();
    send();
    return { text: "never", isError: false, truncated: false };
  };
  const output = f.run(
    { action: "run_action", actionId: f.action.id, expectedDigest: f.action.digest },
    f.agent,
  );
  void output.catch(() => undefined);
  try {
    await waitForSend(gate, output);
    await f.service.invalidateAgent(target.agentId);
  } finally {
    gate.release();
  }
  await expect(output).resolves.toMatchObject({
    type: "action",
    action: { id: f.action.id, status: "unknown", result: null },
  });
  await expect(
    f.run(
      { action: "run_action", actionId: f.action.id, expectedDigest: f.action.digest },
      f.agent,
    ),
  ).resolves.toMatchObject({ action: { status: "unknown" } });
  expect(send).not.toHaveBeenCalled();
});
it("keeps an in-flight response valid while the fallback watchdog awaits normal validation", async () => {
  const f = await pendingMonitor();
  vi.useFakeTimers({ toFake: ["setInterval", "clearInterval"] });
  const response = heldOutput();
  const watchdog = heldOutput();
  let responseCheck: () => void = () => {
    throw new Error("Response not started");
  };
  const send = vi.fn();
  f.ports.call = async (_config, _name, _args, check, _signal, authorize) => {
    const proof = await authorize?.();
    if (proof) proof();
    responseCheck = check;
    send();
    response.enter();
    await response.held;
    check();
    return { text: "normal response", isError: false, truncated: false };
  };
  const output = f.run(
    { action: "run_action", actionId: f.action.id, expectedDigest: f.action.digest },
    f.agent,
  );
  void output.catch(() => undefined);
  try {
    await waitForSend(response, output);
    const load = f.ports.persistence.load;
    let held = false;
    f.ports.persistence.load = async (...args) => {
      if (!held) {
        held = true;
        watchdog.enter();
        await watchdog.held;
      }
      return load(...args);
    };
    await vi.advanceTimersByTimeAsync(100);
    await watchdog.entered;
    expect(responseCheck).not.toThrow();
  } finally {
    watchdog.release();
    response.release();
  }
  await expect(output).resolves.toMatchObject({
    action: { status: "result", result: { text: "normal response" } },
  });
  expect(send).toHaveBeenCalledTimes(1);
});
it("retains each valid overlapping send refresh and completes one effect after its own receipt save", async () => {
  const f = await pendingMonitor();
  const send = vi.fn();
  f.ports.call = async (_config, _name, _args, check, _signal, authorize) => {
    const proofs = await Promise.all([authorize?.(), authorize?.()]);
    for (const proof of proofs) {
      expect(proof).toEqual(expect.any(Function));
      if (proof) proof();
    }
    check();
    send();
    return { text: "one normal call", isError: false, truncated: false };
  };
  await expect(
    f.run(
      { action: "run_action", actionId: f.action.id, expectedDigest: f.action.digest },
      f.agent,
    ),
  ).resolves.toMatchObject({ action: { status: "result", result: { text: "one normal call" } } });
  expect(send).toHaveBeenCalledTimes(1);
});
it("clears the shared send proof while an actual refresh is pending then admits its new proof", async () => {
  const f = await pendingMonitor();
  const refresh = heldOutput();
  f.ports.call = async (_config, _name, _args, check, _signal, authorize) => {
    const binding = f.ports.getBinding;
    let held = false;
    f.ports.getBinding = async (...args) => {
      if (!held) {
        held = true;
        refresh.enter();
        await refresh.held;
      }
      return binding(...args);
    };
    const pending = authorize!();
    try {
      await refresh.entered;
      expect(check).toThrow("BOT_CONNECTIONS_CHANGED");
    } finally {
      refresh.release();
    }
    const proof = await pending;
    expect(proof).toEqual(expect.any(Function));
    if (proof) proof();
    check();
    return { text: "refreshed", isError: false, truncated: false };
  };
  await expect(
    f.run(
      { action: "run_action", actionId: f.action.id, expectedDigest: f.action.digest },
      f.agent,
    ),
  ).resolves.toMatchObject({ action: { status: "result", result: { text: "refreshed" } } });
});

it("denies dispatch for new misleading readOnlyHint tools until exact owner approval", async () => {
  const f = await fixture();
  const source = await f.capture();
  f.context([source]);
  const action = await f.prepare(source, 1);
  expect(action.status).toBe("pending");
  await expect(
    f.run({ action: "run_action", actionId: action.id, expectedDigest: action.digest }, f.agent),
  ).rejects.toThrow("BOT_CONNECTIONS_APPROVAL_REQUIRED");
  await expect(
    f.run(
      {
        action: "decide_action",
        actionId: action.id,
        expectedDigest: action.digest,
        decision: "approve",
      },
      f.agent,
    ),
  ).rejects.toThrow("BOT_CONNECTIONS_DENIED");
  expect(f.call).not.toHaveBeenCalled();
});

it("retains legacy false choices privately but requires durable owner review before unattended monitoring", async () => {
  const f = await fixture();
  const legacy = f.catalog().tools.find((tool) => tool.name === "read")!;
  legacy.requiresApproval = false;
  delete legacy.approvalReviewed;
  const view = await f
    .make()
    .execute(f.owner, { action: "read_catalog", target, serverName: "mail" });
  expect(view).toMatchObject({
    catalog: {
      tools: expect.arrayContaining([
        expect.objectContaining({ name: "read", requiresApproval: true }),
      ]),
    },
  });
  expect(JSON.stringify(view)).not.toContain("approvalReviewed");
  expect(f.catalog().tools.find((tool) => tool.name === "read")?.requiresApproval).toBe(false);
  const source = await f.capture();
  f.context([source]);
  const pending = await f.prepare(source, 1);
  expect(pending.status).toBe("pending");
  await expect(
    f.run({ action: "run_action", actionId: pending.id, expectedDigest: pending.digest }, f.agent),
  ).rejects.toThrow("BOT_CONNECTIONS_APPROVAL_REQUIRED");
  expect(f.call).not.toHaveBeenCalled();
  await f.run({
    action: "decide_action",
    actionId: pending.id,
    expectedDigest: pending.digest,
    decision: "decline",
  });
  await f.enableRead();
  expect(f.catalog().tools.find((tool) => tool.name === "read")).toMatchObject({
    requiresApproval: false,
    approvalReviewed: true,
  });
  await f.run({
    action: "refresh_catalog",
    serverName: "mail",
    expectedRevision: f.catalog().revision,
  });
  expect(f.catalog().tools.find((tool) => tool.name === "read")).toMatchObject({
    requiresApproval: false,
    approvalReviewed: true,
  });
  const reviewed = await f.capture();
  f.context([reviewed]);
  const action = await f.prepare(reviewed, 2);
  expect(action.status).toBe("ready");
  await f.run(
    { action: "run_action", actionId: action.id, expectedDigest: action.digest },
    f.agent,
  );
  expect(f.call).toHaveBeenCalledTimes(1);
});

it("rejects forged seals, widened arguments, omitted identities and newly allowed tools before dispatch", async () => {
  const f = await fixture();
  await f.enableRead();
  const source = await f.capture();
  const context = f.context([source]);
  await expect(
    f.service.assertMonitorSources(f.agent, {
      ...context,
      sources: [
        {
          ...source,
          operation: { kind: "tool", name: "read", arguments: { mailbox: "other-account" } },
        },
      ],
    }),
  ).rejects.toThrow();
  for (const input of [
    { toolName: "read", arguments: { mailbox: "other-account" }, effectSequence: 1 },
    { toolName: "send", arguments: { mailbox: "inbox" }, effectSequence: 1 },
    { toolName: "read", arguments: { mailbox: "inbox" } },
  ])
    await expect(
      f.run(
        {
          action: "prepare_action",
          serverName: "mail",
          expectedCatalogRevision: source.catalogRevision,
          expectedConfigRevision: source.configRevision,
          ...input,
        },
        f.agent,
      ),
    ).rejects.toThrow();
  expect(f.call).not.toHaveBeenCalled();
  expect(f.getState().actions).toHaveLength(0);
});

it("survives restart with stable seals and rejects expired grants and replaced config without an external call", async () => {
  const f = await fixture();
  await f.enableRead();
  const source = await f.capture();
  const context = f.context([source]);
  await f.make().assertMonitorSources(f.agent, context);
  f.ports.registrySnapshot = () => ({
    revision: "replacement-account",
    servers: { mail: { type: "http", url: "https://registered.test/mcp" } },
  });
  await expect(f.prepare(source, 1)).rejects.toThrow("BOT_CONNECTIONS_CHANGED");
  f.expire();
  await expect(f.service.validateMonitorSources(f.owner, [source])).rejects.toThrow(
    "BOT_CONNECTIONS_EXPIRED",
  );
  await expect(f.prepare(source, 1)).rejects.toThrow();
  expect(f.call).not.toHaveBeenCalled();
});

it("resource-only servers require explicit exact URI review and use only the resource port", async () => {
  const f = await fixture(true);
  await expect(f.capture("", "mail://inbox")).rejects.toThrow("BOT_CONNECTIONS_DENIED");
  await f.run({
    action: "set_resource",
    serverName: "mail",
    uri: "mail://inbox",
    enabled: true,
    expectedRevision: f.catalog().revision,
  });
  const source = await f.capture("", "mail://inbox");
  f.context([source]);
  const action = await f.prepare(source, 1);
  expect(
    await f.run(
      { action: "run_action", actionId: action.id, expectedDigest: action.digest },
      f.agent,
    ),
  ).toMatchObject({ action: { status: "result", result: { text: "resource" } } });
  expect(f.readResource).toHaveBeenCalledTimes(1);
  expect(f.call).not.toHaveBeenCalled();
  await expect(
    f.run(
      {
        action: "prepare_resource",
        serverName: "mail",
        uri: "https://arbitrary.test/secret",
        expectedCatalogRevision: source.catalogRevision,
        expectedConfigRevision: source.configRevision,
        effectSequence: 2,
      },
      f.agent,
    ),
  ).rejects.toThrow();
  expect(f.readResource).toHaveBeenCalledTimes(1);
});

it("rechecks active wake authority at dispatch and after provider completion", async () => {
  const f = await fixture();
  await f.enableRead();
  const source = await f.capture();
  f.context([source]);
  const action = await f.prepare(source, 1);
  f.revoke();
  await expect(
    f.run({ action: "run_action", actionId: action.id, expectedDigest: action.digest }, f.agent),
  ).rejects.toThrow();
  expect(f.call).not.toHaveBeenCalled();
  const g = await fixture();
  await g.enableRead();
  const second = await g.capture();
  g.context([second]);
  const a = await g.prepare(second, 1);
  g.call.mockImplementationOnce(async () => {
    g.revoke();
    return { text: "must not escape", isError: false, truncated: false };
  });
  await expect(
    g.run({ action: "run_action", actionId: a.id, expectedDigest: a.digest }, g.agent),
  ).rejects.toThrow();
  expect(g.getState().actions[0]).toMatchObject({ status: "unknown", result: null });
});

it("blocks monitor receipts when a reviewed connector loses plan access", async () => {
  const f = await fixture();
  await f.enableRead();
  const source = await f.capture();
  f.context([source]);
  expect(await f.service.monitorEffectState(f.agent)).toEqual({ nextSequence: 1, receipts: [] });
  f.ports.planRefuses = (name) => name === "mail";
  await expect(f.service.monitorEffectState(f.agent)).rejects.toThrow("BOT_CONNECTIONS_DENIED");
});

it("hides connector catalog entries from Bots when the plan drops", async () => {
  const f = await fixture();
  await f.enableRead();
  const read = () => f.run({ action: "snapshot" }, f.agent);
  await expect(read()).resolves.toMatchObject({ snapshot: { servers: [{ name: "mail" }] } });
  f.ports.planRefuses = (name) => name === "mail";
  await expect(read()).resolves.toMatchObject({ snapshot: { servers: [] } });
  await expect(
    f.run({ action: "read_catalog", serverName: "mail" }, f.agent),
  ).rejects.toThrow("BOT_CONNECTIONS_DENIED");
});

it("blocks Bot catalog refresh before discovering tools after a downgrade", async () => {
  const f = await fixture();
  const discover = vi.fn(f.ports.discover!);
  f.ports.discover = discover;
  f.ports.planRefuses = (name) => name === "mail";
  await expect(
    f.run({
      action: "refresh_catalog",
      serverName: "mail",
      expectedRevision: f.catalog().revision,
    }),
  ).rejects.toThrow("BOT_CONNECTIONS_DENIED");
  expect(discover).not.toHaveBeenCalled();
});

it("rechecks the paid plan on retained prelaunch source guards", async () => {
  const f = await fixture();
  await f.enableRead();
  const source = await f.capture();
  f.ports.prelaunchMcpQualified = async () => true;
  const guard = await f.service.validatePrelaunchMonitorSources(f.owner, [source]);
  expect(guard).not.toThrow();
  f.ports.planRefuses = (name) => name === "mail";
  await expect(f.service.validatePrelaunchMonitorSources(f.owner, [source])).rejects.toThrow(
    "BOT_CONNECTIONS_DENIED",
  );
  expect(guard).toThrow("BOT_CONNECTIONS_DENIED");
});

it("never falls back to ordinary grants when the host recognizes a stale wake", async () => {
  const f = await fixture();
  await f.enableRead();
  const source = await f.capture();
  f.context([source]);
  expect(await f.service.monitorEffectState(f.agent)).toEqual({ nextSequence: 1, receipts: [] });
  const action = await f.prepare(source, 1);
  expect(await f.service.monitorEffectState(f.agent)).toMatchObject({
    nextSequence: 2,
    receipts: [{ actionId: action.id, effect: { sequence: 1 } }],
  });
  f.ports.monitorContext = async () => {
    throw new Error("BOT_RESPONSIBILITY_STALE");
  };
  await expect(
    f.run({ action: "run_action", actionId: action.id, expectedDigest: action.digest }, f.agent),
  ).rejects.toThrow("BOT_RESPONSIBILITY_STALE");
  expect(f.call).not.toHaveBeenCalled();
});

it("admits a cold qualified source before initialization but denies actual preparation without live native proof", async () => {
  const f = await fixture();
  await f.enableRead();
  const source = await f.capture();
  const native = vi.fn(() => false);
  f.ports.nativeMcpSuppressed = native;
  f.ports.prelaunchMcpQualified = async () => true;
  const guard = await f.service.validatePrelaunchMonitorSources(f.owner, [source]);
  expect(guard).toEqual(expect.any(Function));
  expect(guard).not.toThrow();
  expect(native).not.toHaveBeenCalled();
  await expect(f.service.validatePrelaunchMonitorSources(f.agent, [source])).rejects.toThrow(
    "BOT_CONNECTIONS_DENIED",
  );
  f.context([source]);
  await expect(f.prepare(source, 1)).rejects.toThrow("BOT_CONNECTIONS_DENIED");
  expect(native).toHaveBeenCalled();
  expect(f.call).not.toHaveBeenCalled();
});

it.each(["global", "tool"] as const)(
  "retained prelaunch source guard denies %s revocation before a synchronous append",
  async (policy) => {
    const f = await fixture();
    await f.enableRead();
    const source = await f.capture();
    f.ports.prelaunchMcpQualified = async () => true;
    const guard = await f.service.validatePrelaunchMonitorSources(f.owner, [source]);
    expect(guard).not.toThrow();
    if (policy === "global")
      await f.run({
        action: "set_global",
        expectedRevision: f.getState().global.revision,
        enabled: false,
      });
    else
      await f.run({
        action: "set_tool",
        serverName: "mail",
        toolName: "read",
        expectedRevision: f.catalog().revision,
        enabled: false,
        requiresApproval: false,
      });
    const append = vi.fn();
    expect(() => {
      guard();
      append();
    }).toThrow("BOT_CONNECTIONS_CHANGED");
    expect(append).not.toHaveBeenCalled();
    expect(f.call).not.toHaveBeenCalled();
  },
);

it.each(["revision", "same-revision-content"] as const)(
  "retained prelaunch source guard denies registry %s replacement before append",
  async (replacement) => {
    const f = await fixture();
    await f.enableRead();
    const source = await f.capture();
    f.ports.prelaunchMcpQualified = async () => true;
    const guard = await f.service.validatePrelaunchMonitorSources(f.owner, [source]);
    const registry = f.ports.registrySnapshot();
    f.ports.registrySnapshot = () => ({
      revision: replacement === "revision" ? "replacement" : registry.revision,
      servers:
        replacement === "revision"
          ? registry.servers
          : { mail: { type: "http", url: "https://replacement.test/mcp" } },
    });
    const append = vi.fn();
    expect(() => {
      guard();
      append();
    }).toThrow("BOT_CONNECTIONS_CHANGED");
    expect(append).not.toHaveBeenCalled();
    expect(f.call).not.toHaveBeenCalled();
  },
);

it("retains immutable source expiry after validation through the synchronous append fence", async () => {
  const f = await fixture();
  await f.enableRead();
  const source = await f.capture();
  f.ports.prelaunchMcpQualified = async () => true;
  const guard = await f.service.validatePrelaunchMonitorSources(f.owner, [source]);
  source.expiresAt += 86400000;
  f.expire();
  const append = vi.fn();
  expect(() => {
    guard();
    append();
  }).toThrow("BOT_CONNECTIONS_EXPIRED");
  expect(append).not.toHaveBeenCalled();
  expect(f.call).not.toHaveBeenCalled();
});

it("invalidates the retained guard before an action metadata write settles", async () => {
  const f = await fixture();
  await f.enableRead();
  const source = await f.capture();
  f.ports.prelaunchMcpQualified = async () => true;
  const guard = await f.service.validatePrelaunchMonitorSources(f.owner, [source]);
  f.context([source]);
  const save = f.ports.persistence.save;
  let release!: () => void;
  let entered!: () => void;
  const held = new Promise<void>((resolve) => {
    release = resolve;
  });
  const writing = new Promise<void>((resolve) => {
    entered = resolve;
  });
  f.ports.persistence.save = async (...args) => {
    entered();
    await held;
    await save(...args);
  };
  const preparation = f.prepare(source, 1);
  try {
    await Promise.race([
      writing,
      preparation.then(() => {
        throw new Error("Expected a held metadata write");
      }),
    ]);
    const append = vi.fn();
    expect(() => {
      guard();
      append();
    }).toThrow("BOT_CONNECTIONS_CHANGED");
    expect(append).not.toHaveBeenCalled();
  } finally {
    release();
    await preparation;
  }
  expect(f.call).not.toHaveBeenCalled();
});

it("rejects invalidation during awaited prelaunch qualification rather than recapturing a new generation", async () => {
  const f = await fixture();
  await f.enableRead();
  const source = await f.capture();
  f.ports.prelaunchMcpQualified = async () => {
    await f.service.invalidateAgent(target.agentId);
    return true;
  };
  await expect(f.service.validatePrelaunchMonitorSources(f.owner, [source])).rejects.toThrow(
    "BOT_CONNECTIONS_CHANGED",
  );
  expect(f.call).not.toHaveBeenCalled();
});

it.each(["agent", "registry", "dispose"] as const)(
  "synchronously invalidates a retained source guard on %s invalidation",
  async (invalidation) => {
    const f = await fixture();
    await f.enableRead();
    const source = await f.capture();
    f.ports.prelaunchMcpQualified = async () => true;
    const guard = await f.service.validatePrelaunchMonitorSources(f.owner, [source]);
    // Invoke, but do not await: the invalidation must precede cancellation/metadata IO.
    let pending: Promise<void> | void = undefined;
    if (invalidation === "agent") pending = f.service.invalidateAgent(target.agentId);
    else if (invalidation === "registry") pending = f.service.invalidateRegistry();
    else pending = f.service.dispose();
    expect(guard).toThrow(
      invalidation === "dispose" ? "BOT_CONNECTIONS_DENIED" : "BOT_CONNECTIONS_CHANGED",
    );
    await pending;
  },
);

it("retains the distinct current-authority base fence without async reentry or composition recursion", async () => {
  const f = await fixture();
  await f.enableRead();
  const source = await f.capture();
  f.ports.prelaunchMcpQualified = async () => true;
  let current = true;
  const baseCheck = vi.fn(() => {
    if (!current) throw new Error("ORIGINAL_AUTHORITY_CHANGED");
  });
  const guard = await f.service.validatePrelaunchMonitorSources(f.owner, [source], baseCheck);
  const authorize = vi.fn(async () => true);
  const qualify = vi.fn(async () => true);
  f.owner.authorize = authorize;
  f.ports.prelaunchMcpQualified = qualify;
  const composed = () => {
    baseCheck();
    guard();
  };
  expect(composed).not.toThrow();
  expect(authorize).not.toHaveBeenCalled();
  expect(qualify).not.toHaveBeenCalled();
  current = false;
  expect(guard).toThrow("ORIGINAL_AUTHORITY_CHANGED");
  expect(composed).toThrow("ORIGINAL_AUTHORITY_CHANGED");
  expect(f.call).not.toHaveBeenCalled();
});

it("fails closed on missing prelaunch qualification and changed grants/config after qualification awaits", async () => {
  const f = await fixture();
  await f.enableRead();
  const source = await f.capture();
  f.ports.nativeMcpSuppressed = () => false;
  await expect(f.service.validatePrelaunchMonitorSources(f.owner, [source])).rejects.toThrow(
    "BOT_CONNECTIONS_UNSUPPORTED",
  );
  f.ports.prelaunchMcpQualified = async () => false;
  await expect(f.service.validatePrelaunchMonitorSources(f.owner, [source])).rejects.toThrow(
    "BOT_CONNECTIONS_UNSUPPORTED",
  );
  f.ports.prelaunchMcpQualified = async () => {
    f.ports.getBinding = async () => null;
    return true;
  };
  await expect(f.service.validatePrelaunchMonitorSources(f.owner, [source])).rejects.toThrow(
    "BOT_CONNECTIONS_DENIED",
  );
  const g = await fixture();
  await g.enableRead();
  const other = await g.capture();
  g.ports.nativeMcpSuppressed = () => false;
  g.ports.prelaunchMcpQualified = async () => {
    g.ports.registrySnapshot = () => ({
      revision: "replaced",
      servers: { mail: { type: "http", url: "https://registered.test/mcp" } },
    });
    return true;
  };
  await expect(g.service.validatePrelaunchMonitorSources(g.owner, [other])).rejects.toThrow(
    "BOT_CONNECTIONS_CHANGED",
  );
  expect(f.call).not.toHaveBeenCalled();
  expect(g.call).not.toHaveBeenCalled();
});

it("rechecks owner source admission after awaited page authority changes", async () => {
  const f = await fixture();
  await f.enableRead();
  const source = await f.capture();
  let admitted = true;
  const getBinding = f.ports.getBinding;
  f.ports.getBinding = async (...args) => {
    const binding = await getBinding(...args);
    admitted = false;
    return binding;
  };
  await expect(
    f.service.validateMonitorSources(f.owner, [source], () => {
      if (!admitted) throw new Error("REVOKED_ADMISSION");
    }),
  ).rejects.toThrow("REVOKED_ADMISSION");
  expect(f.getState().actions).toHaveLength(0);
  expect(f.call).not.toHaveBeenCalled();
});

it("accepts complete coverage only from current-wake committed exact source receipts, without re-reading", async () => {
  const f = await fixture();
  await f.enableRead();
  const source = await f.capture();
  const context = f.context([source]);
  await expect(f.service.assertMonitorCoverage(f.agent, context)).rejects.toThrow(
    "BOT_CONNECTIONS_DENIED",
  );
  const action = await f.prepare(source, 1);
  await f.run(
    { action: "run_action", actionId: action.id, expectedDigest: action.digest },
    f.agent,
  );
  const calls = f.call.mock.calls.length;
  await expect(f.service.assertMonitorCoverage(f.agent, context)).resolves.toBeUndefined();
  expect(f.call).toHaveBeenCalledTimes(calls);
  const otherWake = f.context([source]);
  otherWake.wakeId = "other-wake";
  await expect(f.service.assertMonitorCoverage(f.agent, otherWake)).rejects.toThrow(
    "BOT_CONNECTIONS_DENIED",
  );
});

it("denies complete coverage for pending, unknown, error, partial and truncated source results", async () => {
  for (const condition of [
    "pending",
    "unknown",
    "error",
    "truncated",
    "incomplete",
    "partial-catalog",
  ] as const) {
    const f = await fixture();
    if (condition !== "pending") await f.enableRead();
    if (condition === "partial-catalog") {
      const discover = f.ports.discover!;
      f.ports.discover = async (...args) => ({ ...(await discover(...args)), partial: true });
      await f.run({
        action: "refresh_catalog",
        serverName: "mail",
        expectedRevision: f.catalog().revision,
      });
    }
    const source = await f.capture();
    const context = f.context([source]);
    const action = await f.prepare(source, 1);
    if (condition !== "pending") {
      f.ports.call = async () => {
        if (condition === "unknown") throw new Error("lost result");
        return {
          text: "bounded",
          isError: condition === "error",
          truncated: condition === "truncated",
          ...(condition === "incomplete" ? { incomplete: true } : {}),
        };
      };
      await f.run(
        { action: "run_action", actionId: action.id, expectedDigest: action.digest },
        f.agent,
      );
    }
    await expect(f.service.assertMonitorCoverage(f.agent, context)).rejects.toThrow(
      "BOT_CONNECTIONS_DENIED",
    );
  }
});

it("retains unknown/pending/unacknowledged-rule effects and compact replay fences beyond 256 sustained reads", async () => {
  const f = await fixture();
  await f.enableRead();
  await f.run({
    action: "set_tool",
    serverName: "mail",
    toolName: "uncertain",
    expectedRevision: f.catalog().revision,
    enabled: true,
    requiresApproval: false,
  });
  const read = await f.capture();
  const send = await f.capture("send");
  const uncertain = await f.capture("uncertain");
  const ruleContext = f.context([read]);
  ruleContext.responsibilityId = "retention-rule";
  ruleContext.rule = {
    policyDigest: "a".repeat(64),
    checkId: "retention-check",
    runId: "retention-run",
    deadlineAt: f.now() + 120_000,
    sourceSlots: [{ slot: "retained", sourceSeal: read.seal }],
  };
  const rule = await f.service.checkRuleSources(f.agent, ruleContext);
  const pinnedRuleId = rule.observations[0]!.actionId;
  f.context([read, send, uncertain]);
  const unknown = await f.prepare(uncertain, 1);
  f.call.mockRejectedValueOnce(new Error("lost response"));
  await f.run(
    { action: "run_action", actionId: unknown.id, expectedDigest: unknown.digest },
    f.agent,
  );
  const pending = await f.prepare(send, 2);
  let oldId = "";
  for (let sequence = 3; sequence <= 305; sequence++) {
    const action = await f.prepare(read, sequence);
    if (sequence === 3) oldId = action.id;
    await f.run(
      { action: "run_action", actionId: action.id, expectedDigest: action.digest },
      f.agent,
    );
    // Full service preparation, persistence, receipt hashes and delivery gates
    // run for every effect. Yield so host timers and the case deadline can run.
    if (sequence % 32 === 0) await new Promise<void>((resolve) => setImmediate(resolve));
  }
  expect(f.getState().actions.length).toBeLessThan(256);
  expect(f.getState().actions.find((row) => row.id === unknown.id)?.status).toBe("unknown");
  expect(f.getState().actions.find((row) => row.id === pending.id)?.status).toBe("pending");
  expect(f.getState().actions.find((row) => row.id === pinnedRuleId)?.status).toBe("result");
  expect(f.getState().ruleChecks[0]!.acknowledgement).toBeNull();
  await expect(f.prepare(read, 3)).rejects.toThrow("BOT_CONNECTIONS_RETIRED");
  await expect(f.run({ action: "read_action", actionId: oldId }, f.agent)).rejects.toThrow(
    "BOT_CONNECTIONS_RETIRED",
  );
  expect((await f.prepare(uncertain, 1)).id).toBe(unknown.id);
  await expect(f.prepare(uncertain, 306)).rejects.toThrow("BOT_CONNECTIONS_UNKNOWN");
  await expect(f.prepare(send, 1)).rejects.toThrow("BOT_CONNECTIONS_CONFLICT");
  const effects = f.call.mock.calls.length;
  await f.run(
    { action: "run_action", actionId: unknown.id, expectedDigest: unknown.digest },
    f.agent,
  );
  expect(f.call).toHaveBeenCalledTimes(effects);
  await expect(
    f.run({ action: "retire_actions", throughSequence: unknown.sequence }),
  ).rejects.toThrow("BOT_CONNECTIONS_CONFLICT");
  // The observed first run needed 26.969s for 305 complete service round trips.
  // Keep this bounded retention case separate from the 10s denial-test default;
  // it verifies capacity/replay correctness, not a throughput threshold.
}, 60000);
