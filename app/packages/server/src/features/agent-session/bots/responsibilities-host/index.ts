import { RESPONSIBILITY_ID_PREFIX } from "@getpaseo/protocol/bots-compat-aliases";
import type { StoredSchedule } from "@getpaseo/protocol/schedule/types";
import type {
  BotResponsibilitiesRequest,
  BotResponsibilitiesResult,
  BotResponsibilityTarget,
} from "@getpaseo/protocol/bot-responsibilities";
import type { AgentManager } from "../../../../server/agent/agent-manager.js";
import type { AgentStorage, StoredAgentRecord } from "../../../../server/agent/agent-storage.js";
import { scheduleRunClientMessageId } from "../../../../server/schedule/live-run-cancellation.js";
import type { BotsPagesService } from "../pages/index.js";
import { BotsRuntimeError, type BotsRuntimeService } from "../runtime/index.js";
import { BotsConnectionsError, type BotsConnectionsService } from "../connections/index.js";
import type { BotsOwnerAccess } from "../session/index.js";
import {
  FileBotsResponsibilityPersistence,
  BotsResponsibilitiesService,
  BotsResponsibilityError,
  type BotsResponsibilityAccess,
  type BotsResponsibilityPersistence,
  type BotsResponsibilityPorts,
  type BotsResponsibilityToolPort,
} from "../responsibilities/index.js";
import type { ResponsibilityScheduleService } from "./schedule-port.js";
import { createResponsibilityAuthority, type ResponsibilityAuthorityPorts } from "./authority.js";

export interface BotsResponsibilitiesHostPorts {
  serverId: string;
  directory: string;
  storage: Pick<AgentStorage, "get">;
  manager: Pick<
    AgentManager,
    "getAgent" | "hasInFlightRun" | "getCurrentForegroundRun" | "hasPendingBackgroundWork"
  >;
  authority: ResponsibilityAuthorityPorts["authority"];
  pages: Pick<BotsPagesService, "execute">;
  runtime: Pick<BotsRuntimeService, "assertAgentAllowed" | "beginAgentOperation">;
  connections: Pick<
    BotsConnectionsService,
    "validatePrelaunchMonitorSources" | "assertMonitorCoverage"
  > &
    Partial<Pick<BotsConnectionsService, "checkRuleSources" | "acknowledgeRuleCheck">>;
  schedules: ResponsibilityScheduleService;
  delivery: BotsResponsibilityPorts["delivery"];
  persistence?: BotsResponsibilityPersistence;
  diagnostic?(code: "BOT_RESPONSIBILITY_RECOVERY_UNAVAILABLE"): void;
}
const sameSourceTarget = (
  a: Pick<BotResponsibilityTarget, "agentId" | "workspaceId" | "dotId">,
  b: BotResponsibilityTarget,
) => a.agentId === b.agentId && a.workspaceId === b.workspaceId && a.dotId === b.dotId;
const retainedGoal = (record: Pick<StoredAgentRecord, "managedGoal"> | null) =>
  !!record?.managedGoal && record.managedGoal.goal.status !== "complete";

/** One composition adapter over existing host owners; construction starts no provider or timer. */
export async function createBotsResponsibilitiesHost(ports: BotsResponsibilitiesHostPorts) {
  let disposed = false;
  const generations = new Map<string, number>();
  const turnSignals = new Map<string, AbortSignal>();
  const runByAgent = new Map<
    string,
    { scheduleId: string; runId: string; clientMessageId: string }
  >();
  const activeLeases = new Set<{ release(): void }>();
  const assertOpen = () => {
    if (disposed) throw new BotsResponsibilityError("BOT_RESPONSIBILITY_UNAVAILABLE");
  };
  const assertBackgroundClear = async (agentId: string) => {
    const stored = await ports.storage.get(agentId);
    assertOpen();
    if (!stored) throw new BotsResponsibilityError("BOT_RESPONSIBILITY_STALE");
    if (retainedGoal(stored) || ports.manager.hasPendingBackgroundWork(agentId))
      throw new BotsResponsibilityError("BOT_RESPONSIBILITY_DEFERRED");
  };
  const authority = createResponsibilityAuthority({
    ...ports,
    assertOpen,
    generation: (id) => generations.get(id) ?? 0,
  });
  const ownerAccess = (ownerId: string): BotsResponsibilityAccess | null =>
    ownerId !== "owner" || disposed
      ? null
      : {
          ownerId,
          actor: "owner",
          sourceRulesSupported: true,
          authorize: async () => !disposed,
          assertCurrent: assertOpen,
        };
  const adapt = (access: BotsOwnerAccess, signal?: AbortSignal): BotsResponsibilityAccess => {
    const current = () =>
      !disposed &&
      !signal?.aborted &&
      access.actor === "owner" &&
      access.ownerId === "owner" &&
      access.current();
    return {
      ownerId: access.ownerId,
      actor: "owner",
      sourceRulesSupported: access.sourceRulesSupported === true,
      authorize: async () => current() && (await access.authorize()),
      assertCurrent: () => {
        assertOpen();
        if (!current()) throw new BotsResponsibilityError("BOT_RESPONSIBILITY_DENIED");
      },
    };
  };
  // Even if seeding fails, due responsibility work stays unavailable before provider loading.
  const unavailable = {
    beforeClaim: async () => "defer" as const,
    begin: async () => {
      throw new BotsResponsibilityError("BOT_RESPONSIBILITY_UNAVAILABLE");
    },
  };
  ports.schedules.setResponsibilityAdmission(unavailable);
  const remember = (schedule: StoredSchedule, runId: string) => {
    if (!schedule.id.startsWith(RESPONSIBILITY_ID_PREFIX) || schedule.target.type !== "agent")
      throw new BotsResponsibilityError("BOT_RESPONSIBILITY_DENIED");
    runByAgent.set(schedule.target.agentId, {
      scheduleId: schedule.id,
      runId,
      clientMessageId: scheduleRunClientMessageId(schedule.id, runId),
    });
  };
  const currentRun: BotsResponsibilityPorts["currentRun"] = (agentId) => {
    const known = runByAgent.get(agentId),
      observed = ports.manager.getCurrentForegroundRun(agentId);
    return known && observed?.clientMessageId === known.clientMessageId
      ? { runId: known.runId }
      : null;
  };
  const service = new BotsResponsibilitiesService({
    serverId: ports.serverId,
    persistence: ports.persistence ?? new FileBotsResponsibilityPersistence(ports.directory),
    resolveAuthority: async (access, target) => {
      // The parent wake lease outlives each tool lease. Retain its exact signal
      // so a published pause closes output while asynchronous cleanup is held.
      const signal = turnSignals.get(target.agentId);
      const resolved = await authority.resolve(access, target);
      const assertCurrent = () => {
        resolved.assertCurrent();
        if (signal?.aborted) throw new BotsRuntimeError("BOT_RUNTIME_CANCELLED");
      };
      assertCurrent();
      return { ...resolved, assertCurrent };
    },
    ownerAccess: async (id) => ownerAccess(id),
    targetForAgent: authority.targetForAgent,
    isPrivateAccessDenial: (error) =>
      (error instanceof BotsConnectionsError &&
        [
          "BOT_CONNECTIONS_DENIED",
          "BOT_CONNECTIONS_CHANGED",
          "BOT_CONNECTIONS_EXPIRED",
          "BOT_CONNECTIONS_AUTHENTICATION",
          "BOT_CONNECTIONS_APPROVAL_REQUIRED",
        ].includes(error.code)) ||
      (error instanceof BotsRuntimeError &&
        ["BOT_RUNTIME_DENIED", "BOT_RUNTIME_PAUSED", "BOT_RUNTIME_CANCELLED"].includes(error.code)),
    assertSources: async (access, record, check) => {
      if (record.sourceCeiling.some((source) => !sameSourceTarget(source.target, record.target)))
        throw new BotsResponsibilityError("BOT_RESPONSIBILITY_DENIED");
      await ports.runtime.assertAgentAllowed(record.target.agentId, access.ownerId);
      check();
      if (record.sourceCeiling.length === 0) return;
      // The owner-only validator deliberately never resolves a wake context or reenters runtime authority.
      const sourceGuard = await ports.connections.validatePrelaunchMonitorSources(
        {
          ownerId: access.ownerId,
          actor: "owner",
          callerId: "bot-responsibility-host",
          authorize: access.authorize,
        },
        record.sourceCeiling,
        check,
      );
      check();
      return sourceGuard;
    },
    assertReport: async (access, record, context, report, check) => {
      check();
      if (
        record.target.serverId !== ports.serverId ||
        !sameSourceTarget(context.target, record.target)
      )
        throw new BotsResponsibilityError("BOT_RESPONSIBILITY_DENIED");
      if (report.coverage?.complete && record.sourceCeiling.length > 0) {
        await ports.connections.assertMonitorCoverage(
          {
            ownerId: access.ownerId,
            actor: access.actor,
            agentId: access.agentId,
            callerId: access.actor === "agent" ? access.agentId! : "bot-responsibility-host",
            authorize: access.authorize,
          },
          context,
        );
        check();
      }
    },
    sourceRules:
      ports.connections.checkRuleSources && ports.connections.acknowledgeRuleCheck
        ? {
            check: (access, context, signal) =>
              ports.connections.checkRuleSources!(
                {
                  ownerId: access.ownerId,
                  actor: access.actor,
                  agentId: access.agentId,
                  callerId: access.actor === "agent" ? access.agentId! : "bot-responsibility-host",
                  authorize: access.authorize,
                },
                context,
                signal,
              ),
            acknowledge: (access, receipt) =>
              ports.connections.acknowledgeRuleCheck!(
                {
                  ownerId: access.ownerId,
                  actor: access.actor,
                  agentId: access.agentId,
                  callerId: access.actor === "agent" ? access.agentId! : "bot-responsibility-host",
                  authorize: access.authorize,
                },
                receipt,
              ),
          }
        : undefined,
    schedule: {
      reserve: async (input, check) => {
        assertOpen();
        await ports.schedules.reserveResponsibilityWake(input, check);
        check();
      },
      inspect: async (id) => {
        assertOpen();
        const schedule = await ports.schedules.inspect(id);
        assertOpen();
        if (
          !schedule.id.startsWith(RESPONSIBILITY_ID_PREFIX) ||
          schedule.target.type !== "agent" ||
          schedule.cadence.type !== "at"
        )
          return null;
        return {
          id: schedule.id,
          agentId: schedule.target.agentId,
          at: schedule.cadence.at,
          runs: schedule.runs.map((run) => ({ id: run.id, status: run.status })),
        };
      },
      pause: async (id) => {
        assertOpen();
        const saved = await ports.schedules.inspect(id);
        assertOpen();
        if (saved.status !== "completed") await ports.schedules.pause(id);
        assertOpen();
      },
      stopRun: async (scheduleId, runId) => {
        assertOpen();
        const result = await ports.schedules.cancelRun({ id: scheduleId, runId }, async (scope) => {
          if (
            scope.scheduleId !== scheduleId ||
            scope.runId !== runId ||
            !scheduleId.startsWith(RESPONSIBILITY_ID_PREFIX)
          )
            throw new BotsResponsibilityError("BOT_RESPONSIBILITY_DENIED");
          return { assertCurrent: assertOpen };
        });
        assertOpen();
        if (result.status === "settled") return "stopped";
        return result.status === "not_current" ? "not_current" : "failed";
      },
    },
    currentRun,
    readiness: async (agentId) => {
      assertOpen();
      await ports.runtime.assertAgentAllowed(agentId);
      const stored = await ports.storage.get(agentId);
      assertOpen();
      if (!stored || stored.archivedAt) return "unavailable";
      const live = ports.manager.getAgent(agentId);
      if (live?.pendingPermissions.size) return "pending_input";
      if (retainedGoal(stored) || ports.manager.hasPendingBackgroundWork(agentId)) return "busy";
      if (ports.manager.hasInFlightRun(agentId) || live?.lifecycle === "running") return "busy";
      // Ordinary interrupted work retains restart recovery before another delayed turn.
      if (!live && (stored.restartRecovery || stored.lastStatus === "running")) return "busy";
      return "ready";
    },
    delivery: ports.delivery,
  });
  // Seed only the observed/recovering identity per agent, so this map is bounded by agent count,
  // rather than accumulating every historical wake. No original schedule prompt is replayed.
  for (const schedule of await ports.schedules.list()) {
    if (!schedule.id.startsWith(RESPONSIBILITY_ID_PREFIX) || schedule.target.type !== "agent")
      continue;
    const record = await ports.storage.get(schedule.target.agentId);
    const observed = ports.manager.getCurrentForegroundRun(
      schedule.target.agentId,
    )?.clientMessageId;
    for (const run of schedule.runs) {
      const id = scheduleRunClientMessageId(schedule.id, run.id);
      if (id === record?.restartRecovery?.clientMessageId || id === observed)
        remember(schedule, run.id);
    }
  }
  await service.permitsAgentRestart("owner", "__seed__");
  try {
    await service.flushOutbox("owner");
  } catch {
    ports.diagnostic?.("BOT_RESPONSIBILITY_RECOVERY_UNAVAILABLE");
  }
  ports.schedules.setResponsibilityAdmission({
    beforeClaim: (schedule) => {
      assertOpen();
      return service.beforeClaim("owner", schedule.id);
    },
    failed: async (schedule, runId) => {
      assertOpen();
      remember(schedule, runId);
      await service.observeFailedWake("owner", schedule.id, runId);
    },
    begin: async (schedule, runId) => {
      assertOpen();
      if (schedule.target.type !== "agent")
        throw new BotsResponsibilityError("BOT_RESPONSIBILITY_DENIED");
      const agentId = schedule.target.agentId;
      const base = ownerAccess("owner");
      const target = await authority.targetForAgent(agentId);
      if (!base || !target) throw new BotsResponsibilityError("BOT_RESPONSIBILITY_DENIED");
      const originalAuthority = await authority.resolve(base, target);
      const original = await ports.storage.get(agentId);
      originalAuthority.assertCurrent();
      if (!original) throw new BotsResponsibilityError("BOT_RESPONSIBILITY_STALE");
      const principalId =
        original.restartRecovery?.principalId ??
        (original.owner?.kind === "device" ? original.owner.principalId : undefined);
      if ((principalId ?? "local-owner") !== originalAuthority.snapshot.principalId)
        throw new BotsResponsibilityError("BOT_RESPONSIBILITY_STALE");
      const runtime = await ports.runtime.beginAgentOperation(agentId, "turn");
      if (turnSignals.has(agentId)) {
        runtime.release();
        throw new BotsResponsibilityError("BOT_RESPONSIBILITY_DEFERRED");
      }
      turnSignals.set(agentId, runtime.signal);
      const forgetSignal = () => {
        if (turnSignals.get(agentId) === runtime.signal) turnSignals.delete(agentId);
      };
      let acquired: Awaited<ReturnType<typeof service.beginWake>> | null = null;
      try {
        remember(schedule, runId);
        const lease = await service.beginWake("owner", schedule.id, runId);
        acquired = lease;
        await lease.assertAdmissionCurrent();
        originalAuthority.assertCurrent();
        const check = () => {
          assertOpen();
          if (runtime.signal.aborted) throw new BotsResponsibilityError("BOT_RESPONSIBILITY_STALE");
          if (ports.manager.hasPendingBackgroundWork(agentId))
            throw new BotsResponsibilityError("BOT_RESPONSIBILITY_DEFERRED");
          lease.assertCanRun();
        };
        const combined = {
          runOptions: { restartPrincipalId: principalId, isRestartRecovery: true as const },
          initializationAdmission: {
            recheck: async (
              context: Parameters<typeof lease.initializationAdmission.assertCurrent>[0],
            ) => {
              await runtime.assertCurrent();
              await lease.initializationAdmission.recheck?.(context);
              await assertBackgroundClear(agentId);
              check();
            },
            assertCurrent: (
              context: Parameters<typeof lease.initializationAdmission.assertCurrent>[0],
            ) => {
              check();
              lease.initializationAdmission.assertCurrent(context);
            },
          },
          assertAdmissionCurrent: async () => {
            await runtime.assertCurrent();
            await lease.assertAdmissionCurrent();
            await assertBackgroundClear(agentId);
            check();
          },
          assertCanRun: check,
          settled: lease.settled,
          deferred: lease.deferred,
          release: () => {
            lease.release();
            runtime.release();
            forgetSignal();
            activeLeases.delete(combined);
          },
        };
        activeLeases.add(combined);
        return combined;
      } catch (error) {
        acquired?.release();
        runtime.release();
        forgetSignal();
        throw error;
      }
    },
  });
  const tools: BotsResponsibilityToolPort = {
    service,
    resolveAccess: async (agentId) => {
      try {
        const target = await authority.targetForAgent(agentId);
        if (!target) return null;
        const base = ownerAccess("owner");
        if (!base) return null;
        const original = await authority.resolve(base, target);
        const access: BotsResponsibilityAccess = {
          ownerId: "owner",
          actor: "agent",
          agentId,
          authorize: async () => {
            await authority.resolve(base, target);
            return true;
          },
          assertCurrent: original.assertCurrent,
        };
        return access;
      } catch {
        return null;
      }
    },
  };
  return {
    service,
    tools,
    /** Bot reset only: the host's own owner access, never an agent's. */
    goals: {
      open: (agentIds: ReadonlySet<string>) =>
        service.openForAgents(ownerAccess("owner"), agentIds),
      complete: (agentIds: ReadonlySet<string>) =>
        service.completeForAgents(ownerAccess("owner"), agentIds),
    },
    execute: (access: BotsOwnerAccess, request: BotResponsibilitiesRequest, signal?: AbortSignal) =>
      service.execute(adapt(access, signal), request),
    assertDelivery: (
      access: BotsOwnerAccess,
      request: BotResponsibilitiesRequest,
      result: BotResponsibilitiesResult,
      signal?: AbortSignal,
    ) => service.assertDelivery(adapt(access, signal), request, result, signal),
    async monitorContext(agentId: string) {
      assertOpen();
      const context = await service.monitorContext(agentId);
      assertOpen();
      if (!context && currentRun(agentId))
        throw new BotsResponsibilityError("BOT_RESPONSIBILITY_STALE");
      return context;
    },
    mayReplayCommittedReport: (agentId: string, input: unknown) =>
      service.mayReplayCommittedReport(agentId, input),
    async permitsAgentRestart(agentId: string) {
      assertOpen();
      const record = await ports.storage.get(agentId),
        known = runByAgent.get(agentId);
      if (known && record?.restartRecovery?.clientMessageId === known.clientMessageId) return false;
      return service.permitsAgentRestart("owner", agentId);
    },
    invalidateAgent(agentId: string) {
      generations.set(agentId, (generations.get(agentId) ?? 0) + 1);
      service.invalidateAgent(agentId);
    },
    dispose() {
      if (disposed) return;
      disposed = true;
      service.dispose();
      for (const lease of activeLeases) lease.release();
      ports.schedules.setResponsibilityAdmission(unavailable);
    },
  };
}
