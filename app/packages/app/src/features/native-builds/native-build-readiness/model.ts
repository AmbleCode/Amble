import {
  NativeBuildReadinessBindingSchema,
  NativeBuildReadinessReportSchema,
  sameNativeBuildReadinessBinding,
  nativeBuildReadinessAggregate,
  type NativeBuildReadinessBinding,
  type NativeBuildReadinessReport,
  type NativeBuildReadinessRecovery,
  type NativeBuildReadinessDiagnosticCode,
} from "@getpaseo/protocol/native-build-readiness";
import type { ConnectedBuildReceipt } from "@getpaseo/protocol/connected-build";
import type { NativeBuildReadinessClient } from "@getpaseo/client/native-build-readiness";
import { randomUUID } from "expo-crypto";

export interface NativeBuildReadinessConnection {
  identity: string;
  client: NativeBuildReadinessClient;
}
export interface NativeBuildReadinessModelOptions {
  binding: NativeBuildReadinessBinding;
  sourceReceipt: ConnectedBuildReceipt | null;
  connection(): NativeBuildReadinessConnection | null;
  verifySource?(binding: NativeBuildReadinessBinding, signal: AbortSignal): Promise<boolean>;
  recover?(
    recovery: NativeBuildReadinessRecovery,
    binding: NativeBuildReadinessBinding,
  ): void | Promise<void>;
  inspectionId?(): string;
}
export interface NativeBuildReadinessState {
  binding: NativeBuildReadinessBinding;
  phase: "idle" | "checking" | "complete" | "failed" | "unavailable" | "cancelled";
  report: NativeBuildReadinessReport | null;
  stale: boolean;
  code: NativeBuildReadinessDiagnosticCode | null;
  active: boolean;
  canRecover: boolean;
}
interface Attempt {
  generation: number;
  connection: NativeBuildReadinessConnection;
  inspectionId: string;
  binding: NativeBuildReadinessBinding;
  controller: AbortController;
}
export function createNativeBuildReadinessModel(options: NativeBuildReadinessModelOptions) {
  let state: NativeBuildReadinessState = {
    binding: NativeBuildReadinessBindingSchema.parse(options.binding),
    phase: "idle",
    report: null,
    stale: false,
    code: null,
    active: true,
    canRecover: Boolean(options.recover),
  };
  let sourceReceipt = options.sourceReceipt ? structuredClone(options.sourceReceipt) : null;
  let generation = 0;
  let closed = false;
  let attempt: Attempt | null = null;
  const listeners = new Set<() => void>();
  const publish = (patch: Partial<NativeBuildReadinessState>) => {
    if (closed) return;
    state = { ...state, ...patch };
    for (const listener of listeners) listener();
  };
  const current = (run: Attempt) =>
    !closed &&
    state.active &&
    !run.controller.signal.aborted &&
    attempt === run &&
    generation === run.generation &&
    sameNativeBuildReadinessBinding(state.binding, run.binding) &&
    options.connection()?.identity === run.connection.identity &&
    options.connection()?.client === run.connection.client;
  const assertCurrent = (run: Attempt) => {
    if (!current(run)) throw new Error("NATIVE_BUILD_READINESS_TARGET_CHANGED");
  };
  const cancelAttempt = async (run: Attempt) => {
    run.controller.abort();
    try {
      await run.connection.client.cancel({
        workspaceId: run.binding.target.workspaceId,
        inspectionId: run.inspectionId,
        binding: run.binding,
      });
    } catch {
      /* Read-only cancellation may lose its response; no replay. */
    }
  };
  const invalidate = (send = true) => {
    generation++;
    const previous = attempt;
    attempt = null;
    if (previous && send) void cancelAttempt(previous);
  };
  const verifyConnectedSource = async (run: Attempt) => {
    const { source, target } = run.binding;
    const connected =
      source.serverId !== target.serverId ||
      source.projectId !== target.projectId ||
      source.workspaceId !== target.workspaceId;
    if (
      connected &&
      (!options.verifySource || !(await options.verifySource(run.binding, run.controller.signal)))
    )
      throw new Error("NATIVE_BUILD_READINESS_SOURCE_CHANGED");
  };
  const validateReport = (result: unknown, run: Attempt) => {
    const report = NativeBuildReadinessReportSchema.parse(result);
    if (
      !sameNativeBuildReadinessBinding(report.binding, run.binding) ||
      report.inspectionId !== run.inspectionId ||
      report.status !== nativeBuildReadinessAggregate(report.requirements)
    )
      throw new Error("NATIVE_BUILD_READINESS_INVALID");
    return report;
  };
  return {
    getState: () => state,
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    async check() {
      if (closed || !state.active || attempt) return;
      const connection = options.connection();
      if (!connection) {
        publish({
          phase: "unavailable",
          code: "NATIVE_BUILD_READINESS_UNSUPPORTED",
          stale: Boolean(state.report),
        });
        return;
      }
      const run: Attempt = {
        generation: ++generation,
        connection,
        inspectionId: (options.inspectionId ?? randomUUID)(),
        binding: structuredClone(state.binding),
        controller: new AbortController(),
      };
      attempt = run;
      publish({ phase: "checking", code: null, stale: Boolean(state.report) });
      try {
        await verifyConnectedSource(run);
        assertCurrent(run);
        const result = await connection.client.inspect({
          workspaceId: run.binding.target.workspaceId,
          inspectionId: run.inspectionId,
          binding: run.binding,
          sourceReceipt,
        });
        assertCurrent(run);
        if (result.kind !== "report")
          throw new Error(
            result.kind === "failed" ? result.code : "NATIVE_BUILD_READINESS_CANCELLED",
          );
        const report = validateReport(result, run);
        await verifyConnectedSource(run);
        assertCurrent(run);
        publish({ phase: "complete", report, stale: false, code: null });
      } catch (error) {
        if (current(run)) {
          const allowed = [
            "NATIVE_BUILD_READINESS_UNSUPPORTED",
            "NATIVE_BUILD_READINESS_SOURCE_CHANGED",
            "NATIVE_BUILD_READINESS_TARGET_CHANGED",
            "NATIVE_BUILD_READINESS_DENIED",
            "NATIVE_BUILD_READINESS_INVALID",
            "NATIVE_BUILD_READINESS_BUSY",
            "NATIVE_BUILD_READINESS_CANCELLED",
            "NATIVE_BUILD_READINESS_TIMEOUT",
          ] as const;
          const code =
            allowed.find((candidate) => error instanceof Error && candidate === error.message) ??
            "NATIVE_BUILD_READINESS_PROBE_FAILED";
          publish({
            phase: code === "NATIVE_BUILD_READINESS_UNSUPPORTED" ? "unavailable" : "failed",
            code,
            stale: Boolean(state.report),
          });
        }
      } finally {
        if (attempt === run) {
          attempt = null;
          if (state.phase === "checking")
            publish({
              phase: "unavailable",
              report: null,
              stale: false,
              code: "NATIVE_BUILD_READINESS_TARGET_CHANGED",
            });
        }
      }
    },
    async cancel() {
      const run = attempt;
      invalidate(false);
      publish({
        phase: "cancelled",
        code: "NATIVE_BUILD_READINESS_CANCELLED",
        stale: Boolean(state.report),
      });
      if (run) await cancelAttempt(run);
    },
    setActive(active: boolean) {
      if (closed || state.active === active) return;
      if (!active) invalidate();
      publish({
        active,
        ...(state.phase === "checking"
          ? { phase: "cancelled" as const, stale: Boolean(state.report) }
          : {}),
      });
    },
    setBinding(binding: NativeBuildReadinessBinding, receipt: ConnectedBuildReceipt | null) {
      const next = NativeBuildReadinessBindingSchema.parse(binding);
      if (closed) return;
      if (
        !sameNativeBuildReadinessBinding(next, state.binding) ||
        JSON.stringify(receipt) !== JSON.stringify(sourceReceipt)
      ) {
        invalidate();
        sourceReceipt = receipt ? structuredClone(receipt) : null;
        publish({ binding: next, report: null, stale: false, phase: "idle", code: null });
      }
    },
    connectionChanged() {
      invalidate();
      publish({ report: null, stale: false, phase: "idle", code: null });
    },
    async recover(recovery: NativeBuildReadinessRecovery) {
      if (
        closed ||
        !state.active ||
        state.stale ||
        state.phase !== "complete" ||
        !state.report?.requirements.some(
          (item) =>
            item.recovery === recovery && item.status !== "ready" && item.status !== "not-required",
        )
      )
        return;
      const started = generation;
      try {
        await options.recover?.(recovery, structuredClone(state.binding));
      } catch {
        if (!closed && state.active && generation === started)
          publish({ phase: "failed", stale: true, code: "NATIVE_BUILD_READINESS_PROBE_FAILED" });
      }
    },
    close() {
      if (closed) return;
      invalidate();
      closed = true;
      listeners.clear();
    },
  };
}
export type NativeBuildReadinessModel = ReturnType<typeof createNativeBuildReadinessModel>;
