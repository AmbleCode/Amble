import path from "node:path";
import {
  NativeBuildReadinessRequestSchema,
  NativeBuildReadinessRequirementSchema,
  NativeBuildReadinessReportSchema,
  nativeBuildReadinessAggregate,
  sameNativeBuildReadinessBinding,
  type NativeBuildReadinessRequest,
  type NativeBuildReadinessResult,
  type NativeBuildReadinessDiagnosticCode,
  type NativeBuildReadinessRequirement,
} from "@getpaseo/protocol/native-build-readiness";
import { reconcileReadinessItems, sameReadinessPeer } from "./checks.js";
import type {
  NativeBuildReadinessAuthority,
  NativeBuildReadinessInspector,
  NativeBuildReadinessInspectors,
  NativeBuildReadinessServiceOptions,
  ResolvedNativeBuildReadinessContext,
} from "./types.js";

interface Attempt {
  authority: NativeBuildReadinessAuthority;
  binding: NativeBuildReadinessRequest["binding"];
  controller: AbortController;
  task: Promise<NativeBuildReadinessResult>;
}
type InspectRequest = Extract<
  NativeBuildReadinessRequest,
  { type: "native.build.readiness.inspect.request" }
>;
function assertTarget(
  request: InspectRequest,
  context: ResolvedNativeBuildReadinessContext,
  serverId: string,
): void {
  const { workspace, selection, binding } = context;
  if (
    !path.isAbsolute(workspace.root) ||
    !workspace.revision ||
    !selection.revision ||
    selection.nativeTargetId !== request.binding.intent.nativeTargetId ||
    workspace.workspaceId !== request.workspaceId ||
    workspace.projectId !== request.binding.target.projectId ||
    binding.target.serverId !== serverId
  )
    throw new Error("NATIVE_BUILD_READINESS_TARGET_CHANGED");
  const intent = request.binding.intent;
  if (
    intent.kind === "ios-signed-export" &&
    (selection.platform !== "ios" || !selection.requiresSigning)
  )
    throw new Error("NATIVE_BUILD_READINESS_TARGET_CHANGED");
  if (intent.kind === "native-build" && selection.configuration !== intent.configuration)
    throw new Error("NATIVE_BUILD_READINESS_TARGET_CHANGED");
}
function assertSource(request: InspectRequest, context: ResolvedNativeBuildReadinessContext): void {
  const receipt = request.sourceReceipt;
  const connected = !sameReadinessPeer(request.binding.source, request.binding.target);
  if (
    (connected || request.binding.intent.kind === "ios-signed-export") &&
    (!receipt ||
      receipt.digest !== request.binding.sourceDigest ||
      !sameReadinessPeer(receipt.source, request.binding.source) ||
      !sameReadinessPeer(receipt.target, request.binding.target))
  )
    throw new Error("NATIVE_BUILD_READINESS_SOURCE_CHANGED");
  if (
    context.sourceReceipt &&
    (!receipt ||
      context.sourceReceipt.digest !== receipt.digest ||
      !sameReadinessPeer(context.sourceReceipt.source, receipt.source) ||
      !sameReadinessPeer(context.sourceReceipt.target, receipt.target))
  )
    throw new Error("NATIVE_BUILD_READINESS_SOURCE_CHANGED");
}
function guardContext(
  resolved: ResolvedNativeBuildReadinessContext,
  request: InspectRequest,
  signal: AbortSignal,
  allowed: () => Promise<boolean>,
) {
  const pinned = JSON.stringify([resolved.workspace, resolved.selection, resolved.sourceReceipt]);
  const valid = () =>
    !signal.aborted &&
    !resolved.signal.aborted &&
    resolved.current() &&
    JSON.stringify([resolved.workspace, resolved.selection, resolved.sourceReceipt]) === pinned &&
    sameNativeBuildReadinessBinding(resolved.binding, request.binding);
  const authorize = async () =>
    valid() && (await allowed()) && (await resolved.authorize()) && valid();
  const verifySelection = async () => {
    if (!(await authorize())) throw new Error("NATIVE_BUILD_READINESS_DENIED");
    if (resolved.verifySelection && !(await resolved.verifySelection()))
      throw new Error("NATIVE_BUILD_READINESS_TARGET_CHANGED");
    if (!(await authorize())) throw new Error("NATIVE_BUILD_READINESS_DENIED");
  };
  const context: ResolvedNativeBuildReadinessContext = {
    ...resolved,
    binding: structuredClone(request.binding),
    signal: AbortSignal.any([signal, resolved.signal]),
    current: valid,
    authorize,
  };
  return { context, verifySelection };
}
async function inspectRows(
  context: ResolvedNativeBuildReadinessContext,
  inspector: NativeBuildReadinessInspector,
  invalidCode = "NATIVE_BUILD_READINESS_INVALID",
): Promise<NativeBuildReadinessRequirement[]> {
  if (!(await context.authorize())) throw new Error("NATIVE_BUILD_READINESS_DENIED");
  const output = await inspector(context);
  if (!(await context.authorize())) throw new Error("NATIVE_BUILD_READINESS_DENIED");
  if (!Array.isArray(output) || output.length > 32) throw new Error(invalidCode);
  return output.map((row) => NativeBuildReadinessRequirementSchema.parse(row));
}
async function collectReadinessRows(
  context: ResolvedNativeBuildReadinessContext,
  inspectors: NativeBuildReadinessInspectors,
): Promise<NativeBuildReadinessRequirement[]> {
  const callbacks = [
    inspectors.inspectSource,
    inspectors.inspectNative,
    inspectors.inspectProject,
    inspectors.inspectStorage,
  ];
  if (context.selection.requiresDesktopSession && inspectors.inspectDesktopSession)
    callbacks.push(inspectors.inspectDesktopSession);
  if (context.binding.intent.kind === "ios-signed-export" && inspectors.inspectExport)
    callbacks.push(inspectors.inspectExport);
  if (context.selection.framework === "flutter" && inspectors.inspectFlutter)
    callbacks.push(inspectors.inspectFlutter);
  const rows: NativeBuildReadinessRequirement[] = [];
  for (const callback of callbacks) {
    rows.push(...(await inspectRows(context, callback)));
    if (rows.length > 128) throw new Error("NATIVE_BUILD_READINESS_INVALID");
  }
  // Source files can change during host probes, independently of registry placement.
  rows.push(
    ...(await inspectRows(context, inspectors.inspectSource, "NATIVE_BUILD_READINESS_DENIED")),
  );
  return rows;
}
function inspectionFailure(
  error: unknown,
  timedOut: boolean,
  authority: NativeBuildReadinessAuthority,
  controller: AbortController,
  disposed: boolean,
): NativeBuildReadinessDiagnosticCode {
  if (timedOut) return "NATIVE_BUILD_READINESS_TIMEOUT";
  if (authority.signal.aborted || !authority.current() || disposed)
    return "NATIVE_BUILD_READINESS_DENIED";
  if (controller.signal.aborted) return "NATIVE_BUILD_READINESS_CANCELLED";
  const code = error instanceof Error ? error.message : null;
  if (
    code === "NATIVE_BUILD_READINESS_DENIED" ||
    code === "NATIVE_BUILD_READINESS_TARGET_CHANGED" ||
    code === "NATIVE_BUILD_READINESS_SOURCE_CHANGED"
  )
    return code;
  return "NATIVE_BUILD_READINESS_PROBE_FAILED";
}
export function createNativeBuildReadinessService(options: NativeBuildReadinessServiceOptions) {
  const attempts = new Map<string, Attempt>();
  let disposed = false;
  const timeoutMs = options.timeoutMs ?? 60_000;
  if (!Number.isInteger(timeoutMs) || timeoutMs < 1 || timeoutMs > 120_000)
    throw new Error("NATIVE_BUILD_READINESS_INVALID");
  const failed = (
    inspectionId: string,
    code: NativeBuildReadinessDiagnosticCode,
  ): NativeBuildReadinessResult => ({ kind: "failed", inspectionId, code });
  async function allowed(authority: NativeBuildReadinessAuthority): Promise<boolean> {
    return (
      !disposed &&
      !authority.signal.aborted &&
      authority.current() &&
      (await authority.authorize()) &&
      !disposed &&
      !authority.signal.aborted &&
      authority.current()
    );
  }
  async function inspect(
    request: InspectRequest,
    authority: NativeBuildReadinessAuthority,
    controller: AbortController,
  ): Promise<NativeBuildReadinessResult> {
    let timedOut = false;
    const timer = setTimeout(() => {
      timedOut = true;
      controller.abort();
    }, timeoutMs);
    const signal = AbortSignal.any([authority.signal, controller.signal]);
    try {
      if (!(await allowed(authority)))
        return failed(request.inspectionId, "NATIVE_BUILD_READINESS_DENIED");
      const resolved = await options.resolveContext(request.binding, request.sourceReceipt, {
        ...authority,
        signal,
      });
      if (!resolved || !(await allowed(authority)))
        return failed(request.inspectionId, "NATIVE_BUILD_READINESS_DENIED");
      const { context, verifySelection } = guardContext(resolved, request, signal, () =>
        allowed(authority),
      );
      assertTarget(request, context, options.serverId);
      assertSource(request, context);
      await verifySelection();
      const rows = await collectReadinessRows(context, options.inspectors);
      const requirements = reconcileReadinessItems(context, rows);
      await verifySelection();
      return NativeBuildReadinessReportSchema.parse({
        kind: "report",
        inspectionId: request.inspectionId,
        binding: request.binding,
        selectionRevision: context.selection.revision,
        checkedAt: new Date((options.now ?? Date.now)()).toISOString(),
        status: nativeBuildReadinessAggregate(requirements),
        requirements,
      });
    } catch (error) {
      return failed(
        request.inspectionId,
        inspectionFailure(error, timedOut, authority, controller, disposed),
      );
    } finally {
      clearTimeout(timer);
    }
  }
  return {
    async request(
      input: NativeBuildReadinessRequest,
      authority: NativeBuildReadinessAuthority,
    ): Promise<NativeBuildReadinessResult> {
      if (!(await allowed(authority)))
        return failed(input.inspectionId, "NATIVE_BUILD_READINESS_DENIED");
      const parsed = NativeBuildReadinessRequestSchema.safeParse(input);
      if (!parsed.success) return failed(input.inspectionId, "NATIVE_BUILD_READINESS_INVALID");
      const request = parsed.data;
      if (
        request.workspaceId !== request.binding.target.workspaceId ||
        request.binding.target.serverId !== options.serverId
      )
        return failed(request.inspectionId, "NATIVE_BUILD_READINESS_DENIED");
      const key = `${authority.sessionId}\0${request.inspectionId}`;
      const existing = attempts.get(key);
      if (request.type === "native.build.readiness.cancel.request") {
        if (
          !existing ||
          existing.authority.principalId !== authority.principalId ||
          !sameNativeBuildReadinessBinding(existing.binding, request.binding)
        )
          return failed(request.inspectionId, "NATIVE_BUILD_READINESS_DENIED");
        existing.controller.abort();
        await existing.task;
        if (!(await allowed(authority)))
          return failed(request.inspectionId, "NATIVE_BUILD_READINESS_DENIED");
        return { kind: "cancelled", inspectionId: request.inspectionId };
      }
      if (
        existing ||
        attempts.size >= 16 ||
        [...attempts.values()].filter(
          (attempt) => attempt.authority.sessionId === authority.sessionId,
        ).length >= 2
      )
        return failed(request.inspectionId, "NATIVE_BUILD_READINESS_BUSY");
      const controller = new AbortController();
      const attempt: Attempt = {
        authority,
        binding: request.binding,
        controller,
        task: Promise.resolve(failed(request.inspectionId, "NATIVE_BUILD_READINESS_BUSY")),
      };
      attempts.set(key, attempt);
      attempt.task = inspect(request, authority, controller);
      try {
        return await attempt.task;
      } finally {
        if (attempts.get(key) === attempt) attempts.delete(key);
      }
    },
    async revokeSession(sessionId: string) {
      const owned = [...attempts.values()].filter(
        (attempt) => attempt.authority.sessionId === sessionId,
      );
      for (const attempt of owned) attempt.controller.abort();
      await Promise.allSettled(owned.map((attempt) => attempt.task));
    },
    async dispose() {
      disposed = true;
      const owned = [...attempts.values()];
      for (const attempt of owned) attempt.controller.abort();
      await Promise.allSettled(owned.map((attempt) => attempt.task));
    },
  };
}
export type NativeBuildReadinessService = ReturnType<typeof createNativeBuildReadinessService>;
