import { expect, test, vi } from "vitest";
import type { SessionOutboundMessage } from "@getpaseo/protocol/messages";
import { SessionAuthorization } from "../../../../server/authorization/index.js";
import { SessionDelivery } from "../../../../server/session/owned-subscriptions/index.js";
import {
  deliverBotsCallEnded,
  botsSessionFeatureFlags,
  createBotsSessionHandler,
} from "./index.js";
import type { BotsSessionServices } from "./index.js";
import { BotResponsibilitySchema } from "@getpaseo/protocol/bot-responsibilities";
import { CLIENT_CAPS } from "@getpaseo/protocol/client-capabilities";

const payload = { agentId: "researcher", requestId: "enable-attempt", reason: "paused" as const };

test("call-ended negotiates each recipient and never broadcasts to an older attached peer", () => {
  const current = {};
  const older = {};
  const emit = vi.fn();
  const supports = vi.fn((source?: object) => source !== older);
  deliverBotsCallEnded(
    { sources: [older, current], supports, authorize: () => true, emit },
    payload,
  );
  expect(emit.mock.calls).toEqual([[{ type: "bot.runtime.call-ended", payload }, current]]);
  expect(supports.mock.calls).toEqual([[older], [current]]);
  emit.mockClear();
  deliverBotsCallEnded({ sources: [older], supports, authorize: () => true, emit }, payload);
  expect(emit).not.toHaveBeenCalled();
});

test("a source-less legacy session requires its own explicit event capability", () => {
  const emit = vi.fn();
  deliverBotsCallEnded(
    { sources: [], supports: () => false, authorize: () => true, emit },
    payload,
  );
  expect(emit).not.toHaveBeenCalled();
  deliverBotsCallEnded({ sources: [], supports: () => true, authorize: () => true, emit }, payload);
  expect(emit.mock.calls).toEqual([[{ type: "bot.runtime.call-ended", payload }]]);
});

test.each([
  ["workspace developer", ["workspace.read", "workspace.write"], false],
  ["app viewer", [], false],
  ["desktop viewer", ["daemon.manage"], true],
] as const)(
  "%s cannot receive an owner call-ended event despite capability",
  (_name, permissions, viewer) => {
    const authorization = new SessionAuthorization(permissions, viewer);
    const emit = vi.fn();
    deliverBotsCallEnded(
      {
        sources: [{}],
        supports: () => true,
        authorize: (message) => authorization.allowsOutbound(message),
        emit,
      },
      payload,
    );
    expect(emit).not.toHaveBeenCalled();
  },
);

test("owner revocation is checked again on later host-ended events", () => {
  const authorization = new SessionAuthorization(["daemon.manage"]);
  const emit = vi.fn();
  const ports = {
    sources: [{}],
    supports: () => true,
    authorize: (message: SessionOutboundMessage) => authorization.allowsOutbound(message),
    emit,
  };
  deliverBotsCallEnded(ports, payload);
  expect(emit).toHaveBeenCalledOnce();
  authorization.replacePermissions([]);
  deliverBotsCallEnded(ports, payload);
  expect(emit).toHaveBeenCalledOnce();
});

test("an event with the enable request identity never consumes the voice RPC reply", async () => {
  const sent: SessionOutboundMessage[] = [];
  const source = {};
  const delivery = new SessionDelivery((_source, message) => sent.push(message));
  delivery.attach(source, true);
  const response: SessionOutboundMessage = {
    type: "set_voice_mode_response",
    payload: {
      requestId: payload.requestId,
      enabled: true,
      agentId: payload.agentId,
      accepted: true,
      error: null,
    },
  };
  await delivery.request(
    source,
    {
      type: "set_voice_mode",
      requestId: payload.requestId,
      agentId: payload.agentId,
      enabled: true,
    },
    async () => {
      expect(delivery.reply({ type: "bot.runtime.call-ended", payload }, source)).toBe(false);
      expect(sent).toEqual([]);
      expect(delivery.reply(response, source)).toBe(true);
    },
  );
  expect(sent).toEqual([response]);
  await delivery.close();
});

test.each([false, true])(
  "Bot feature flags retain false service values and owner authority=%s",
  (ownerAllowed) => {
    const handler = createBotsSessionHandler({
      services: { runtime: {}, computer: {}, creation: {} } as BotsSessionServices,
      ownerAllowed: () => ownerAllowed,
      callerId: () => "owner-device",
      authorizeAgent: async () => true,
      signal: () => new AbortController().signal,
      emit: () => {},
    });
    expect(
      botsSessionFeatureFlags({
        allowsBotPages: () => false,
        allowsBotCapability: handler.allows,
      }),
    ).toEqual({
      botPages: false,
      botEventConditions: false,
      botChiefOfStaff: false,
      botChiefOfStaffLooks: false,
      botMorningBrief: false,
      botSync: false,
      botTracking: false,
      agUiProviders: false,
      botRoomTranscript: false,
      botRoom: false,
      botHandoffRecovery: false,
      eventTriggers: false,
      eventTriggerSenders: false,
      botSpecialists: false,
      botAccountSpecialists: false,
      botKnowledge: false,
      botRuntime: ownerAllowed,
      botLearning: false,
      botComputerActions: ownerAllowed,
      botLiveBrowser: false,
      botComputerBrowserLog: ownerAllowed,
      botComputerErase: false,
      botComputerSignIns: ownerAllowed,
      botNotifications: ownerAllowed,
      botPause: ownerAllowed,
      botRecentLooks: false,
      botLiveBrowserHelpCancel: false,
      agentBrowserPreview: false,
      botLiveBrowserGeneration: false,
      botTeachRecorder: false,
      botTeachDrafts: false,
      botPetLibrary: false,
      botHandoffNote: false,
      botCallRules: false,
      botCostHistory: false,
      botHandoffRules: false,
      botLook: false,
      botCapabilityDefaults: false,
      botOwnerApprovals: false,
      botChordsMemory: false,
      botHostBrowser: false,
      botResearch: false,
      botSlackTools: false,
      botWorkflows: false,
      botConnections: false,
      botConnectionsV2: false,
      botAccess: false,
      botApprovalDefaults: false,
      botResponsibilities: false,
      botSourceRules: false,
      botsWireNames: true,
      scheduleAt: false,
      scheduleAtReset: false,
      botRunTarget: false,
      botCreation: ownerAllowed,
      // Needs the page store too, and this session has none.
      botChatCreation: false,
      botIsolation: true,
      botCloudDesktop: false,
      botRunAudit: true,
      botRunAuditAsk: true,
      botRunRecall: true,
      botRunReflection: false,
      botCorrections: false,
      botSkillCompare: false,
      botProactivity: false,
      botCheckpoints: false,
      botDailyCopies: false,
      botMemorySource: false,
      botMemoryCuration: false,
      botReportDelete: false,
      chatBotTarget: false,
      botCurator: false,
      botImport: false,
    });
  },
);

function ruleRecord() {
  return BotResponsibilitySchema.parse({
    id: "rule",
    target: {
      dotId: "dot",
      serverId: "host",
      workspaceId: "workspace",
      agentId: "11111111-1111-4111-8111-111111111111",
    },
    provider: "claude",
    model: "reviewed-model",
    name: "Reviewed snapshots",
    objective: "React to a changed snapshot",
    updateCriteria: "Changed eligible results",
    sourceCeiling: [],
    revision: 1,
    status: "waiting",
    desiredState: "active",
    nextWakeAt: null,
    scheduleId: null,
    activeWake: null,
    progress: "",
    lastSuccessfulCoverage: null,
    lastReport: null,
    lastMeaningfulDigest: null,
    budget: { maxWakes: 3, expiresAt: "2026-10-23T10:00:00Z" },
    wakesUsed: 0,
    cleanup: "none",
    updatedAt: "2026-10-22T10:00:00Z",
    sourceRule: {
      mode: "scheduled-source-change",
      comparisonVersion: 1,
      everyMs: 60_000,
      maxUnchangedEveryMs: 240_000,
      maxCheckMs: 60_000,
    },
  });
}
test.each([
  "responsibilities",
  "connections",
  CLIENT_CAPS.botResponsibilities,
  CLIENT_CAPS.botConnectionsV2,
  CLIENT_CAPS.botSourceRules,
  null,
] as const)(
  "source-rule advertisement requires each service and peer capability: missing=%s",
  (missing) => {
    const flags = botsSessionFeatureFlags({
      allowsBotPages: () => false,
      allowsBotCapability: (feature) =>
        feature !== missing && (feature === "responsibilities" || feature === "connections"),
      supports: (capability) => capability !== missing,
    });
    expect(flags.botSourceRules).toBe(missing === null);
  },
);

test("a Bot's run schedule is read from its own store through the Bots request", async () => {
  const result = { type: "run_schedule", botId: "researcher", saved: null } as const;
  const execute = vi.fn(async () => result);
  const emitted: unknown[] = [];
  const handler = createBotsSessionHandler({
    services: { bots: {}, botRunSchedules: { execute } } as unknown as BotsSessionServices,
    ownerAllowed: () => true,
    callerId: () => "owner-device",
    authorizeAgent: async () => true,
    signal: () => new AbortController().signal,
    emit: (message) => emitted.push(message),
  });
  await handler.dispatch({
    type: "bot.bots.request",
    requestId: "read-schedule",
    request: { action: "run_schedule", botId: "researcher" },
  });
  expect(execute).toHaveBeenCalledOnce();
  expect(emitted).toEqual([
    {
      type: "bot.bots.response",
      payload: { requestId: "read-schedule", result, error: null },
    },
  ]);
});

test.each([
  [true, true, true],
  [true, false, false],
  [false, true, false],
])(
  "Bot chat creation is advertised only when the host can connect one: creation=%s pages=%s",
  (creation, pages, advertised) => {
    const flags = botsSessionFeatureFlags({
      allowsBotPages: () => pages,
      allowsBotCapability: (feature) => feature === "creation" && creation,
    });
    expect(flags.botChatCreation).toBe(advertised);
  },
);
test.each([false, true])(
  "source policy projection follows the recipient capability=%s",
  async (modern) => {
    const record = ruleRecord(),
      execute = vi.fn<NonNullable<BotsSessionServices["responsibilities"]>["execute"]>(
        async () => ({ type: "snapshot" as const, records: [record], nextRequestId: "1" }),
      );
    const guard = vi.fn(),
      sent: SessionOutboundMessage[] = [];
    const handler = createBotsSessionHandler({
      services: { responsibilities: { execute, assertDelivery: async () => guard } },
      ownerAllowed: () => true,
      supports: (feature) => feature !== "botSourceRules" || modern,
      callerId: () => "current-owner",
      authorizeAgent: async () => true,
      signal: () => new AbortController().signal,
      emit: (message) => {
        expect(guard).toHaveBeenCalled();
        sent.push(message);
      },
    });
    await handler.dispatch({
      type: "bot.responsibilities.request",
      requestId: "rpc",
      request: { action: "snapshot", target: record.target },
    });
    expect(execute.mock.calls[0]![0]).toMatchObject({ sourceRulesSupported: modern });
    const message = sent[0];
    if (
      message?.type !== "bot.responsibilities.response" ||
      message.payload.result?.type !== "snapshot"
    )
      throw new Error("fixture reply");
    const returned = message.payload.result.records[0]!;
    if (modern) expect(returned.sourceRule).toEqual(record.sourceRule);
    else {
      expect(Object.hasOwn(returned, "sourceRule")).toBe(false);
      expect(() =>
        BotResponsibilitySchema.omit({ sourceRule: true }).strict().parse(returned),
      ).not.toThrow();
    }
  },
);
test("an older recipient cannot create a source policy through the Session service boundary", async () => {
  const record = ruleRecord(),
    execute = vi.fn(),
    emit = vi.fn();
  const handler = createBotsSessionHandler({
    services: { responsibilities: { execute, assertDelivery: async () => () => {} } },
    ownerAllowed: () => true,
    supports: (feature) => feature !== "botSourceRules",
    callerId: () => "current-owner",
    authorizeAgent: async () => true,
    signal: () => new AbortController().signal,
    emit,
  });
  await expect(
    handler.dispatch({
      type: "bot.responsibilities.request",
      requestId: "rpc",
      request: {
        action: "create",
        requestId: "1",
        target: record.target,
        expectedProvider: record.provider,
        expectedModel: record.model,
        name: record.name,
        objective: record.objective,
        updateCriteria: record.updateCriteria,
        sourceCeiling: record.sourceCeiling,
        sourceRule: record.sourceRule,
        nextWakeAt: "2026-10-22T20:01:00Z",
        budget: record.budget,
      },
    }),
  ).rejects.toThrow("BOT_RESPONSIBILITY_UNSUPPORTED");
  expect(execute).not.toHaveBeenCalled();
  expect(emit).not.toHaveBeenCalled();
});
test("late private-source denial at the actual Session emit returns no private rule", async () => {
  let sourceCurrent = true;
  const sent: SessionOutboundMessage[] = [],
    record = ruleRecord();
  const handler = createBotsSessionHandler({
    services: {
      responsibilities: {
        execute: async () => ({ type: "responsibility", record, nextRequestId: "1" }),
        assertDelivery: async () => {
          queueMicrotask(() => {
            sourceCurrent = false;
          });
          return () => {
            if (!sourceCurrent) throw new Error("BOT_RESPONSIBILITY_PRIVATE_UNAVAILABLE");
          };
        },
      },
    },
    ownerAllowed: () => true,
    supports: () => true,
    callerId: () => "current-owner",
    authorizeAgent: async () => true,
    signal: () => new AbortController().signal,
    emit: (message) => {
      sent.push(message);
    },
  });
  await handler.dispatch({
    type: "bot.responsibilities.request",
    requestId: "rpc",
    request: { action: "snapshot", target: record.target },
  });
  expect(sent).toEqual([
    {
      type: "bot.responsibilities.response",
      payload: { requestId: "rpc", result: null, error: "BOT_RESPONSIBILITY_PRIVATE_UNAVAILABLE" },
    },
  ]);
});
