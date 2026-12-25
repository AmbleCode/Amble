// @ts-nocheck
/* eslint-disable @typescript-eslint/no-explicit-any */
// Opt-in diagnostic (AMBLE_CODEX_LIFECYCLE_TRACE). Importing this module does not patch any class.
import { AsyncLocalStorage } from "node:async_hooks";
import { randomUUID } from "node:crypto";

let activeTrace: any;
// Optional one-call integration at wrapSessionProvider's return expression.
export function linkLifecycleWrapper(provider: any, inner: any, outer: any) {
  return activeTrace?.linkWrapper(provider, inner, outer) ?? outer;
}

export function installLifecycleTrace({
  Session,
  Manager,
  Client,
  emit,
  enabled = false,
  targetAgentIds = [],
}: any): any {
  if (!enabled)
    return {
      enabled: false,
      restore() {},
      linkWrapper(_provider: any, _inner: any, outer: any) {
        return outer;
      },
    };
  if (!Array.isArray(targetAgentIds) || !targetAgentIds.length)
    throw new Error("Explicit diagnostic agent IDs are required");
  const targets = new Set(targetAgentIds);
  const scope = new AsyncLocalStorage();
  const identities = new WeakMap();
  const restorers = [];
  const traceId = randomUUID();
  let sequence = 0;
  function identity(session) {
    if (!session || (typeof session !== "object" && typeof session !== "function")) return null;
    let value = identities.get(session);
    if (!value) identities.set(session, (value = `${traceId}:${++sequence}`));
    return value;
  }
  function record(event, session, fields = {}) {
    try {
      const agentId = session?.agentId ?? scope.getStore()?.agentId ?? null;
      if (!targets.has(agentId)) return;
      // Never serialize config, prompts, environment, permissions or account homes.
      emit({
        event,
        at: new Date().toISOString(),
        pid: process.pid,
        objectId: identity(session),
        nativeThreadId:
          session?.currentThreadId ??
          session?.cachedRuntimeInfo?.sessionId ??
          session?.resumeHandle?.sessionId ??
          null,
        closed: session?.closed ?? null,
        connectionState: session?.connectionState ?? null,
        ...scope.getStore(),
        ...fields,
        agentId,
      });
    } catch {
      /* Diagnostics must never change lifecycle results. */
    }
  }
  function patch(prototype, name, make) {
    const descriptor = Object.getOwnPropertyDescriptor(prototype ?? {}, name);
    if (!descriptor || typeof descriptor.value !== "function") return;
    Object.defineProperty(prototype, name, { ...descriptor, value: make(descriptor.value) });
    restorers.push(() => Object.defineProperty(prototype, name, descriptor));
  }
  patch(
    Session?.prototype,
    "close",
    (original) =>
      function (...args) {
        // Capture synchronously, before close changes the native identity or yields.
        record("codex.session.close.invoked", this, {
          reason: scope.getStore()?.reason ?? "unscoped-close",
          callerStack: new Error("Codex session close caller").stack,
        });
        return original.apply(this, args);
      },
  );
  patch(
    Session?.prototype,
    "connect",
    (original) =>
      function (...args) {
        record("codex.session.connect", this);
        return original.apply(this, args);
      },
  );
  patch(
    Session?.prototype,
    "getRuntimeInfo",
    (original) =>
      function (...args) {
        if (this.closed)
          record("codex.session.closed-runtime-info", this, {
            hasCachedRuntimeInfo: !!this.cachedRuntimeInfo,
          });
        return original.apply(this, args);
      },
  );
  const reasons = {
    createAgentInternal: "initial-create",
    resumeAgentFromPersistenceInternal: "saved-resume",
    registerSession: "registration",
    reloadAgentSessionInternal: "reload-or-account-switch",
    closeReloadedSession: "close-previous-for-reload",
    closeUnregisteredSession: "unregistered-cleanup",
    closeAgent: "explicit-or-shutdown-close",
    closeAgentRuntime: "managed-runtime-close",
    updateProviderRegistry: "provider-registry-refresh-or-retirement",
    prepareForShutdown: "shutdown",
    archiveAgent: "archive",
    unarchiveSnapshotUnlocked: "unarchive",
    buildLaunchContext: "launch-context",
    sweepIdleAgentRuntimes: "idle-release-sweep",
    listDraftCommands: "draft-command-probe",
    listDraftFeatures: "draft-feature-probe",
    requireExternalMcpSupport: "external-mcp-check",
  };
  for (const [method, reason] of Object.entries(reasons)) {
    patch(
      Manager?.prototype,
      method,
      (original) =>
        function (...args) {
          const parent = scope.getStore();
          const candidate =
            method === "registerSession"
              ? args[2]
              : method === "createAgentInternal"
                ? args[1]
                : method === "closeReloadedSession"
                  ? args[1]
                  : typeof args[0] === "string"
                    ? args[0]
                    : undefined;
          const session = [
            "registerSession",
            "closeReloadedSession",
            "closeUnregisteredSession",
            "requireExternalMcpSupport",
          ].includes(method)
            ? args[0]
            : null;
          return scope.run(
            {
              operationId: randomUUID(),
              parentOperationId: parent?.operationId ?? null,
              reason,
              managerMethod: method,
              agentId: candidate ?? parent?.agentId ?? session?.agentId ?? null,
              registrationObjectId:
                method === "registerSession" ? identity(session) : parent?.registrationObjectId,
              lifecycleDetail: method === "closeAgentRuntime" ? (args[3] ?? "close") : undefined,
            },
            () => {
              record("codex.lifecycle.operation", session);
              return original.apply(this, args);
            },
          );
        },
    );
  }
  for (const method of ["createSession", "resumeSession"]) {
    patch(
      Client?.prototype,
      method,
      (original) =>
        async function (...args) {
          const context = args[method === "createSession" ? 1 : 2];
          const parent = scope.getStore();
          return scope.run(
            {
              ...parent,
              agentId: context?.agentId ?? parent?.agentId ?? null,
              factoryMethod: method,
            },
            async () => {
              const session = await original.apply(this, args);
              record("codex.session.factory-return", session);
              return session;
            },
          );
        },
    );
  }
  const installedTrace = {
    enabled: true,
    linkWrapper(provider, inner, outer) {
      record("codex.session.wrapper-link", inner, {
        selectedProvider: provider,
        innerObjectId: identity(inner),
        outerObjectId: identity(outer),
      });
      return outer;
    },
    restore() {
      for (const restore of restorers.toReversed()) restore();
      if (activeTrace === installedTrace) activeTrace = undefined;
    },
  };
  activeTrace = installedTrace;
  return installedTrace;
}
