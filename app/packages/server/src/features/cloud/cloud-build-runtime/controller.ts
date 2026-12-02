import { createHash } from "node:crypto";
import { identifier, uuid, object, validate } from "./validation.js";
import {
  CLOUD_BUILD_DATABASE_POLICY,
  CLOUD_BUILD_RUNTIME_POLICY,
  type CloudBuildRuntimeDependencies,
  type CloudBuildRuntimeInput,
  type CloudBuildRuntimeResult,
  type CloudBuildRuntimeCode,
  type CloudBuildScope,
  type CloudBuildRuntimeHandle,
  type CloudBuildDatabaseHandle,
  type CloudBuildGatewayReceipt,
  type CloudBuildStagingInput,
} from "./types.js";

const scopeKey = (scope: CloudBuildScope) =>
  JSON.stringify([scope.accountId, scope.projectId, scope.appId]);
export const deriveCloudBuildDeploymentId = (scope: CloudBuildScope, releaseId: string) =>
  createHash("sha256")
    .update(`${scopeKey(scope)}:${releaseId}`)
    .digest("hex")
    .slice(0, 32);
const matches = (actual: unknown, expected: object) =>
  object(actual) && Object.entries(expected).every(([name, value]) => actual[name] === value);
const result = (
  state: CloudBuildRuntimeResult["state"],
  code?: CloudBuildRuntimeCode,
  releaseId?: string,
): CloudBuildRuntimeResult => ({ state, ...(code && { code }), ...(releaseId && { releaseId }) });

export function createCloudBuildRuntimeController(dependencies: CloudBuildRuntimeDependencies) {
  if (!/^(?:[a-z0-9](?:[a-z0-9-]*[a-z0-9])?\.)+[a-z]{2,63}$/.test(dependencies.previewDomain)) {
    throw new Error("CLOUD_RUNTIME_INVALID");
  }
  const { drivers } = dependencies;
  const records = new Map<
    string,
    {
      input: CloudBuildStagingInput;
      handle?: CloudBuildRuntimeHandle;
      receipt: CloudBuildRuntimeResult;
    }
  >();
  const reservations = new Map<string, CloudBuildRuntimeHandle>();
  const databases = new Map<string, CloudBuildDatabaseHandle>();
  const busy = new Set<string>();
  const running = new Map<AbortController, Promise<CloudBuildRuntimeResult>>();
  let disposed = false;
  const allowed = (scope: CloudBuildScope, action: "deploy" | "publish-public" | "retire") => {
    try {
      return dependencies.authorize(scope, action) === true;
    } catch {
      return false;
    }
  };
  const validScope = (scope: CloudBuildScope) =>
    object(scope) &&
    [scope.accountId, scope.projectId, scope.appId].every(
      (id) => typeof id === "string" && identifier.test(id),
    );
  const canOwnHandle = (
    handle: CloudBuildRuntimeHandle,
    key: string,
    input: CloudBuildStagingInput,
  ) =>
    handle.scopeKey === key &&
    handle.releaseId === input.releaseId &&
    identifier.test(handle.id) &&
    identifier.test(handle.networkId) &&
    handle.deploymentId === input.deploymentId &&
    ![...reservations.values()].some(
      (other) =>
        other.id === handle.id ||
        other.networkId === handle.networkId ||
        other.deploymentId === handle.deploymentId,
    );
  const checkDatabase = (database: CloudBuildDatabaseHandle, key: string) =>
    database.scopeKey === key &&
    identifier.test(database.id) &&
    identifier.test(database.credentialRef) &&
    matches(database.enforcedPolicy, CLOUD_BUILD_DATABASE_POLICY) &&
    (!databases.has(key) || databases.get(key)!.id === database.id) &&
    ![...databases.entries()].some(
      ([owner, other]) =>
        owner !== key &&
        (other.id === database.id || other.credentialRef === database.credentialRef),
    );
  const checkHandle = (
    handle: CloudBuildRuntimeHandle,
    key: string,
    input: CloudBuildStagingInput,
  ) =>
    identifier.test(handle.id) &&
    identifier.test(handle.networkId) &&
    /^[a-f0-9]{32}$/.test(handle.deploymentId) &&
    handle.scopeKey === key &&
    handle.releaseId === input.releaseId &&
    handle.deploymentId === input.deploymentId &&
    handle.artifactSha256 === input.artifact.sha256 &&
    matches(handle.enforcedPolicy, CLOUD_BUILD_RUNTIME_POLICY) &&
    ![...reservations.values()].some(
      (other) =>
        other.id === handle.id ||
        other.networkId === handle.networkId ||
        other.deploymentId === handle.deploymentId,
    );
  const validPromotion = (
    promoted: CloudBuildGatewayReceipt,
    handle: CloudBuildRuntimeHandle,
    input: CloudBuildRuntimeInput,
  ) =>
    promoted.previewUrl === `https://${handle.deploymentId}.${dependencies.previewDomain}/` &&
    promoted.scopeKey === handle.scopeKey &&
    promoted.releaseId === input.releaseId &&
    promoted.deploymentId === handle.deploymentId &&
    promoted.access === input.visibility &&
    promoted.tls === true &&
    promoted.isolatedOrigin === true &&
    promoted.gatewayOnly === true;

  async function deploy(
    scope: CloudBuildScope,
    rawInput: unknown,
    signal?: AbortSignal,
  ): Promise<CloudBuildRuntimeResult> {
    // Scope comes from the authenticated control plane; admission precedes body validation.
    if (!allowed(scope, "deploy")) return result("failed", "CLOUD_RUNTIME_DENIED");
    if (!validScope(scope)) return result("failed", "CLOUD_RUNTIME_INVALID");
    scope = { ...scope };
    const validated = validate(rawInput);
    if (!validated) return result("failed", "CLOUD_RUNTIME_INVALID");
    const input: CloudBuildStagingInput = {
      ...validated,
      deploymentId: deriveCloudBuildDeploymentId(scope, validated.releaseId),
    };
    const isAuthorized = () =>
      allowed(scope, "deploy") &&
      (input.visibility !== "public" || allowed(scope, "publish-public"));
    if (!isAuthorized()) return result("failed", "CLOUD_RUNTIME_DENIED", input.releaseId);
    if (disposed) return result("failed", "CLOUD_RUNTIME_UNAVAILABLE", input.releaseId);
    const key = scopeKey(scope),
      deploymentKey = `${key}:${input.releaseId}`;
    if (busy.has(key)) return result("failed", "CLOUD_RUNTIME_BUSY", input.releaseId);
    const existing = records.get(deploymentKey);
    if (existing) {
      if (JSON.stringify(existing.input) !== JSON.stringify(input))
        return result("failed", "CLOUD_RUNTIME_INVALID", input.releaseId);
      if (existing.handle || !["failed", "cancelled"].includes(existing.receipt.state))
        return { ...existing.receipt };
      records.delete(deploymentKey); // Known uncommitted/cleaned attempt may retry its exact approval.
    }
    if (records.size + running.size >= 128 || running.size >= 4)
      return result("failed", "CLOUD_RUNTIME_BUSY", input.releaseId);
    const abort = new AbortController();
    const onAbort = () => abort.abort();
    signal?.addEventListener("abort", onAbort, { once: true });
    if (signal?.aborted) abort.abort();
    busy.add(key);
    let handle: CloudBuildRuntimeHandle | undefined,
      routeMayExist = false;
    const operation = { signal: abort.signal, isAuthorized };
    const fence = () => {
      if (abort.signal.aborted)
        return result("cancelled", "CLOUD_RUNTIME_CANCELLED", input.releaseId);
      if (!isAuthorized()) return result("failed", "CLOUD_RUNTIME_DENIED", input.releaseId);
      return undefined;
    };
    const cleanup = async () => {
      if (!handle) return;
      try {
        await drivers.containers.remove(handle);
        reservations.delete(deploymentKey);
        handle = undefined;
      } catch {
        /* Retain owned handle for recovery. */
      }
    };
    const promote = async (
      candidate: CloudBuildRuntimeHandle,
    ): Promise<CloudBuildRuntimeResult> => {
      routeMayExist = true;
      const promoted = await drivers.gateway.promote(candidate, input.visibility!, operation);
      if (promoted.state === "failed") {
        routeMayExist = false;
        return fence() ?? result("failed", "CLOUD_RUNTIME_UNAVAILABLE", input.releaseId);
      }
      if (promoted.state === "unknown")
        return result("unknown", "CLOUD_RUNTIME_UNKNOWN", input.releaseId);
      if (!validPromotion(promoted, candidate, input))
        return result("unknown", "CLOUD_RUNTIME_ISOLATION", input.releaseId);
      const outcome = fence();
      if (outcome) {
        if ((await drivers.gateway.revoke(candidate)) !== "revoked")
          return result("unknown", "CLOUD_RUNTIME_UNKNOWN", input.releaseId);
        routeMayExist = false;
        return outcome;
      }
      return { state: "ready", releaseId: input.releaseId, previewUrl: promoted.previewUrl };
    };
    const task = (async (): Promise<CloudBuildRuntimeResult> => {
      let outcome = fence();
      if (outcome) return outcome;
      try {
        const verified = await drivers.artifacts.verify(key, input, operation);
        outcome = fence();
        if (outcome) return outcome;
        if (!verified) return result("failed", "CLOUD_RUNTIME_INVALID", input.releaseId);
        let database: CloudBuildDatabaseHandle | undefined;
        if (input.database) {
          database = await drivers.database.ensure(key, CLOUD_BUILD_DATABASE_POLICY, operation);
          outcome = fence();
          if (outcome) return outcome;
          if (!checkDatabase(database, key)) {
            return result("failed", "CLOUD_RUNTIME_ISOLATION", input.releaseId);
          }
          databases.set(key, { ...database });
        }
        const staged = await drivers.containers.stage(
          key,
          input,
          CLOUD_BUILD_RUNTIME_POLICY,
          database,
          operation,
        );
        if (staged.state === "unknown")
          return result("unknown", "CLOUD_RUNTIME_UNKNOWN", input.releaseId);
        if (staged.state === "failed")
          return fence() ?? result("failed", "CLOUD_RUNTIME_UNAVAILABLE", input.releaseId);
        // A foreign/duplicate resource must never enter this controller's cleanup ownership.
        if (!canOwnHandle(staged.handle, key, input)) {
          return result("unknown", "CLOUD_RUNTIME_ISOLATION", input.releaseId);
        }
        handle = { ...staged.handle };
        if (!checkHandle(handle, key, input))
          return result("failed", "CLOUD_RUNTIME_ISOLATION", input.releaseId);
        reservations.set(deploymentKey, handle);
        outcome = fence();
        if (outcome) return outcome;
        const healthy = await drivers.containers.probe(handle, 30_000, operation);
        outcome = fence();
        if (outcome) return outcome;
        if (!healthy) return result("failed", "CLOUD_RUNTIME_UNHEALTHY", input.releaseId);
        return await promote(handle);
      } catch {
        return routeMayExist || !handle
          ? result("unknown", "CLOUD_RUNTIME_UNKNOWN", input.releaseId)
          : (fence() ?? result("failed", "CLOUD_RUNTIME_UNAVAILABLE", input.releaseId));
      } finally {
        if (!routeMayExist) await cleanup();
      }
    })();
    running.set(abort, task);
    try {
      const receipt = await task;
      records.set(deploymentKey, { input, ...(handle && { handle }), receipt });
      return { ...receipt };
    } finally {
      busy.delete(key);
      running.delete(abort);
      signal?.removeEventListener("abort", onAbort);
    }
  }

  async function retire(
    scope: CloudBuildScope,
    releaseId: string,
  ): Promise<CloudBuildRuntimeResult> {
    if (!allowed(scope, "retire")) return result("failed", "CLOUD_RUNTIME_DENIED");
    if (!validScope(scope) || !uuid.test(releaseId))
      return result("failed", "CLOUD_RUNTIME_INVALID");
    scope = { ...scope };
    if (disposed) return result("failed", "CLOUD_RUNTIME_UNAVAILABLE", releaseId);
    const key = scopeKey(scope),
      deploymentKey = `${key}:${releaseId}`,
      record = records.get(deploymentKey);
    if (busy.has(key) || running.size >= 4)
      return result("failed", "CLOUD_RUNTIME_BUSY", releaseId);
    if (!record?.handle) return result("failed", "CLOUD_RUNTIME_UNAVAILABLE", releaseId);
    const ownedHandle = record.handle;
    busy.add(key);
    const abort = new AbortController();
    record.receipt = result("unknown", "CLOUD_RUNTIME_UNKNOWN", releaseId);
    const task = (async (): Promise<CloudBuildRuntimeResult> => {
      try {
        if (
          (await drivers.gateway.revoke(ownedHandle, {
            signal: abort.signal,
            isAuthorized: () => allowed(scope, "retire"),
          })) !== "revoked"
        ) {
          return result("unknown", "CLOUD_RUNTIME_UNKNOWN", releaseId);
        }
        if (abort.signal.aborted) return result("cancelled", "CLOUD_RUNTIME_CANCELLED", releaseId);
        if (!allowed(scope, "retire")) return result("failed", "CLOUD_RUNTIME_DENIED", releaseId);
        await drivers.containers.remove(ownedHandle);
        reservations.delete(deploymentKey);
        record.handle = undefined;
        record.receipt = result("retired", undefined, releaseId);
        return allowed(scope, "retire")
          ? { ...record.receipt }
          : result("failed", "CLOUD_RUNTIME_DENIED", releaseId);
      } catch {
        return result("unknown", "CLOUD_RUNTIME_UNKNOWN", releaseId);
      } finally {
        busy.delete(key);
      }
    })();
    running.set(abort, task);
    try {
      return await task;
    } finally {
      running.delete(abort);
    }
  }

  async function reconcile(
    scope: CloudBuildScope,
    releaseId: string,
  ): Promise<CloudBuildRuntimeResult> {
    if (!allowed(scope, "deploy")) return result("failed", "CLOUD_RUNTIME_DENIED");
    if (!validScope(scope) || !uuid.test(releaseId))
      return result("failed", "CLOUD_RUNTIME_INVALID");
    scope = { ...scope };
    const key = scopeKey(scope),
      deploymentKey = `${key}:${releaseId}`,
      record = records.get(deploymentKey);
    if (!record) return result("failed", "CLOUD_RUNTIME_UNAVAILABLE", releaseId);
    const isAuthorized = () =>
      !disposed &&
      allowed(scope, "deploy") &&
      (record.input.visibility !== "public" || allowed(scope, "publish-public"));
    if (!isAuthorized()) return result("failed", "CLOUD_RUNTIME_DENIED", releaseId);
    if (disposed) return result("failed", "CLOUD_RUNTIME_UNAVAILABLE", releaseId);
    if (busy.has(key) || running.size >= 4)
      return result("failed", "CLOUD_RUNTIME_BUSY", releaseId);
    if (record.receipt.state !== "unknown") return { ...record.receipt };
    busy.add(key);
    const abort = new AbortController(),
      operation = { signal: abort.signal, isAuthorized };
    const task = (async (): Promise<CloudBuildRuntimeResult> => {
      try {
        if (!record.handle) {
          const found = await drivers.containers.lookup(key, record.input, operation);
          if (!isAuthorized()) return result("failed", "CLOUD_RUNTIME_DENIED", releaseId);
          if (found.state === "unknown") return { ...record.receipt };
          if (found.state === "missing") {
            record.receipt = result("failed", "CLOUD_RUNTIME_UNAVAILABLE", releaseId);
            return { ...record.receipt };
          }
          if (!checkHandle(found.handle, key, record.input))
            return result("unknown", "CLOUD_RUNTIME_ISOLATION", releaseId);
          record.handle = { ...found.handle };
          reservations.set(deploymentKey, record.handle);
        }
        const inspected = await drivers.gateway.inspect(record.handle, operation);
        if (!isAuthorized()) return result("failed", "CLOUD_RUNTIME_DENIED", releaseId);
        if (inspected.state === "unknown") return { ...record.receipt };
        if (inspected.state === "committed") {
          if (!validPromotion(inspected, record.handle, record.input))
            return result("unknown", "CLOUD_RUNTIME_ISOLATION", releaseId);
          record.receipt = { state: "ready", releaseId, previewUrl: inspected.previewUrl };
        } else {
          await drivers.containers.remove(record.handle);
          reservations.delete(deploymentKey);
          record.handle = undefined;
          record.receipt = result("failed", "CLOUD_RUNTIME_UNAVAILABLE", releaseId);
        }
        return isAuthorized()
          ? { ...record.receipt }
          : result("failed", "CLOUD_RUNTIME_DENIED", releaseId);
      } catch {
        return result("unknown", "CLOUD_RUNTIME_UNKNOWN", releaseId);
      } finally {
        busy.delete(key);
      }
    })();
    running.set(abort, task);
    try {
      return await task;
    } finally {
      running.delete(abort);
    }
  }

  return {
    deploy,
    retire,
    reconcile,
    async dispose() {
      disposed = true;
      for (const abort of running.keys()) abort.abort();
      await Promise.allSettled(running.values());
      // Published deployments and persistent databases outlive control-plane lifetimes.
    },
  };
}
