import { describe, expect, test } from "vitest";
import {
  createCloudBuildRuntimeController,
  deriveCloudBuildDeploymentId,
  CLOUD_BUILD_DATABASE_POLICY,
  CLOUD_BUILD_RUNTIME_POLICY,
  type CloudBuildGatewayReceipt,
  type CloudBuildRuntimeDrivers,
  type CloudBuildRuntimeHandle,
  type CloudBuildRuntimeInput,
} from "./index.js";

const scope = { accountId: "owner", projectId: "project", appId: "app" };
const release = (n: number) => `00000000-0000-4000-8000-${n.toString().padStart(12, "0")}`;
const input = (n = 1): CloudBuildRuntimeInput => ({
  releaseId: release(n),
  artifact: { id: "sealed-upload", sha256: "a".repeat(64), sizeBytes: 128 },
  node: { kind: "node", entrypoint: "server/index.js", args: [] },
});
const gate = <T>() => {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((done) => {
    resolve = done;
  });
  return { promise, resolve };
};

function fixture() {
  const calls: string[] = [],
    staged = new Map<string, CloudBuildRuntimeHandle>();
  const routes = new Map<string, CloudBuildGatewayReceipt>();
  let authorized = true,
    healthy = true,
    serial = 0;
  const committed = (
    handle: CloudBuildRuntimeHandle,
    access: "private" | "public",
  ): CloudBuildGatewayReceipt => ({
    state: "committed",
    scopeKey: handle.scopeKey,
    releaseId: handle.releaseId,
    deploymentId: handle.deploymentId,
    previewUrl: `https://${handle.deploymentId}.preview.example/`,
    tls: true,
    isolatedOrigin: true,
    access,
    gatewayOnly: true,
  });
  const drivers: CloudBuildRuntimeDrivers = {
    artifacts: {
      async verify() {
        calls.push("verify");
        return true;
      },
    },
    database: {
      async ensure(scopeKey) {
        calls.push("database");
        return {
          id: "database",
          scopeKey,
          credentialRef: "credential",
          enforcedPolicy: CLOUD_BUILD_DATABASE_POLICY,
        };
      },
    },
    containers: {
      async stage(scopeKey, value, policy) {
        calls.push("stage");
        serial++;
        const handle = {
          id: `container-${serial}`,
          networkId: `network-${serial}`,
          scopeKey,
          deploymentId: value.deploymentId,
          releaseId: value.releaseId,
          artifactSha256: value.artifact.sha256,
          enforcedPolicy: policy,
        };
        staged.set(value.releaseId, handle);
        return { state: "staged", handle };
      },
      async lookup(_key, value) {
        const handle = staged.get(value.releaseId);
        return handle ? { state: "staged", handle } : { state: "missing" };
      },
      async probe() {
        calls.push("probe");
        return healthy;
      },
      async remove(handle) {
        calls.push("remove");
        staged.delete(handle.releaseId);
      },
    },
    gateway: {
      async promote(handle, access) {
        calls.push(`promote:${access}`);
        const receipt = committed(handle, access);
        routes.set(handle.releaseId, receipt);
        return receipt;
      },
      async inspect(handle) {
        return routes.get(handle.releaseId) ?? { state: "not_committed" };
      },
      async revoke(handle) {
        calls.push("revoke");
        routes.delete(handle.releaseId);
        return "revoked";
      },
    },
  };
  const controller = createCloudBuildRuntimeController({
    drivers,
    previewDomain: "preview.example",
    authorize() {
      return authorized;
    },
  });
  return {
    drivers,
    controller,
    calls,
    staged,
    routes,
    committed,
    deny() {
      authorized = false;
    },
    unhealthy() {
      healthy = false;
    },
  };
}

describe("cloud build runtime", () => {
  test("private by default, verification and health precede routing; no default database", async () => {
    const f = fixture(),
      receipt = await f.controller.deploy(scope, input());
    expect(receipt).toEqual({
      state: "ready",
      releaseId: release(1),
      previewUrl: `https://${deriveCloudBuildDeploymentId(scope, release(1))}.preview.example/`,
    });
    expect(f.calls).toEqual(["verify", "stage", "probe", "promote:private"]);
    expect(CLOUD_BUILD_RUNTIME_POLICY).toMatchObject({
      nonRoot: true,
      noHostMounts: true,
      noDockerSocket: true,
    });
    await f.controller.dispose();
    expect(f.routes.size).toBe(1);
    expect(f.calls).not.toContain("remove");
  });
  test("authorization precedes body validation and provisioning", async () => {
    const f = fixture();
    f.deny();
    expect((await f.controller.deploy(scope, null)).code).toBe("CLOUD_RUNTIME_DENIED");
    expect(f.calls).toEqual([]);
  });
  test("one app cannot provision overlapping deployments", async () => {
    const f = fixture(),
      verified = gate<boolean>();
    f.drivers.artifacts.verify = () => verified.promise;
    const first = f.controller.deploy(scope, input());
    expect((await f.controller.deploy(scope, input(2))).code).toBe("CLOUD_RUNTIME_BUSY");
    verified.resolve(true);
    expect((await first).state).toBe("ready");
    expect(f.calls.filter((call) => call === "stage")).toHaveLength(1);
  });
  test("public requires separate explicit confirmation and live authority", async () => {
    const f = fixture();
    expect((await f.controller.deploy(scope, { ...input(), visibility: "public" })).code).toBe(
      "CLOUD_RUNTIME_INVALID",
    );
    expect(
      (await f.controller.deploy(scope, { ...input(), visibility: "public", confirmPublic: true }))
        .state,
    ).toBe("ready");
    expect(f.calls.at(-1)).toBe("promote:public");
  });
  test("a deploy grant alone does not authorize public publication", async () => {
    const f = fixture(),
      controller = createCloudBuildRuntimeController({
        drivers: f.drivers,
        previewDomain: "preview.example",
        authorize: (_scope, action) => action !== "publish-public",
      });
    expect(
      (await controller.deploy(scope, { ...input(), visibility: "public", confirmPublic: true }))
        .code,
    ).toBe("CLOUD_RUNTIME_DENIED");
    expect(f.calls).toEqual([]);
  });
  test.each(["../../server.js", "/server.js", "C:/server.js", "-eval.js", "server/../../entry.js"])(
    "rejects unsafe Node entrypoint %s",
    async (entrypoint) => {
      const f = fixture(),
        value = input();
      value.node.entrypoint = entrypoint;
      expect((await f.controller.deploy(scope, value)).code).toBe("CLOUD_RUNTIME_INVALID");
      expect(f.calls).toEqual([]);
    },
  );
  test("rejects an executable selector instead of the fixed Node runtime", async () => {
    const f = fixture();
    expect(
      (
        await f.controller.deploy(scope, {
          ...input(),
          node: { ...input().node, executable: "sh" },
        })
      ).code,
    ).toBe("CLOUD_RUNTIME_INVALID");
  });
  test("artifact admission denies before creating a database", async () => {
    const f = fixture();
    f.drivers.artifacts.verify = async () => false;
    expect(
      (await f.controller.deploy(scope, { ...input(), database: { kind: "postgres" } })).code,
    ).toBe("CLOUD_RUNTIME_INVALID");
    expect(f.calls).toEqual([]);
  });
  test("database persists across releases and failed health keeps the previous release", async () => {
    const f = fixture();
    expect(
      (await f.controller.deploy(scope, { ...input(), database: { kind: "postgres" } })).state,
    ).toBe("ready");
    expect(
      (await f.controller.deploy(scope, { ...input(2), database: { kind: "postgres" } })).state,
    ).toBe("ready");
    f.unhealthy();
    expect(
      (await f.controller.deploy(scope, { ...input(3), database: { kind: "postgres" } })).code,
    ).toBe("CLOUD_RUNTIME_UNHEALTHY");
    expect(f.routes.size).toBe(2);
    expect(f.staged.size).toBe(2);
    expect(f.calls.filter((call) => call === "database")).toHaveLength(3);
  });
  test("revocation after database provisioning fences startup and keeps the database", async () => {
    const f = fixture(),
      ensure = f.drivers.database.ensure;
    f.drivers.database.ensure = async (...args) => {
      const database = await ensure(...args);
      f.deny();
      return database;
    };
    expect(
      (await f.controller.deploy(scope, { ...input(), database: { kind: "postgres" } })).code,
    ).toBe("CLOUD_RUNTIME_DENIED");
    expect(f.calls).toEqual(["verify", "database"]);
  });
  test("caller edits during awaits cannot replace the approved artifact/runtime", async () => {
    const f = fixture(),
      blocked = gate<boolean>(),
      value = input();
    f.drivers.artifacts.verify = () => blocked.promise;
    const task = f.controller.deploy(scope, value);
    value.node.entrypoint = "changed.js";
    value.artifact.sha256 = "b".repeat(64);
    blocked.resolve(true);
    expect((await task).state).toBe("ready");
    expect(f.staged.get(release(1))!.artifactSha256).toBe("a".repeat(64));
  });
  test("same release cannot replay a changed approval or public/private policy", async () => {
    const f = fixture();
    await f.controller.deploy(scope, { ...input(), visibility: "public", confirmPublic: true });
    expect((await f.controller.deploy(scope, input())).code).toBe("CLOUD_RUNTIME_INVALID");
    expect(
      (
        await f.controller.deploy(scope, {
          ...input(),
          artifact: { ...input().artifact, sha256: "b".repeat(64) },
        })
      ).code,
    ).toBe("CLOUD_RUNTIME_INVALID");
    expect(f.calls.filter((call) => call === "stage")).toHaveLength(1);
  });
  test("a cleaned failed attempt can retry the exact approved release", async () => {
    const f = fixture();
    f.drivers.containers.probe = async () => false;
    expect((await f.controller.deploy(scope, input())).state).toBe("failed");
    f.drivers.containers.probe = async () => true;
    expect((await f.controller.deploy(scope, input())).state).toBe("ready");
    expect(f.calls.filter((call) => call === "stage")).toHaveLength(2);
  });
  test("scope changes the deployment origin even when release IDs match", () => {
    expect(deriveCloudBuildDeploymentId(scope, release(1))).not.toBe(
      deriveCloudBuildDeploymentId({ ...scope, appId: "other" }, release(1)),
    );
  });
  test("unacknowledged isolation cannot route; owned candidate is removed", async () => {
    const f = fixture(),
      stage = f.drivers.containers.stage;
    f.drivers.containers.stage = async (...args) => {
      const staged = await stage(...args);
      if (staged.state === "staged")
        staged.handle.enforcedPolicy = { ...CLOUD_BUILD_RUNTIME_POLICY, nonRoot: false } as never;
      return staged;
    };
    expect((await f.controller.deploy(scope, input())).code).toBe("CLOUD_RUNTIME_ISOLATION");
    expect(f.calls).toEqual(["verify", "stage", "remove"]);
  });
  test("parallel candidates reserve isolated networks before health awaits", async () => {
    const f = fixture(),
      blocked = gate<boolean>(),
      stage = f.drivers.containers.stage;
    f.drivers.containers.probe = () => blocked.promise;
    f.drivers.containers.stage = async (...args) => {
      const staged = await stage(...args);
      if (staged.state === "staged") staged.handle.networkId = "shared-network";
      return staged;
    };
    const first = f.controller.deploy(scope, input());
    await Promise.resolve();
    await Promise.resolve();
    await Promise.resolve();
    expect((await f.controller.deploy({ ...scope, appId: "other" }, input(2))).code).toBe(
      "CLOUD_RUNTIME_ISOLATION",
    );
    blocked.resolve(true);
    expect((await first).state).toBe("ready");
    expect(f.calls).not.toContain("remove");
  });
  test("cross-app database credentials cannot be reused even with a different database id", async () => {
    const f = fixture();
    await f.controller.deploy(scope, { ...input(), database: { kind: "postgres" } });
    f.drivers.database.ensure = async (scopeKey) => ({
      id: "different-database",
      scopeKey,
      credentialRef: "credential",
      enforcedPolicy: CLOUD_BUILD_DATABASE_POLICY,
    });
    expect(
      (
        await f.controller.deploy(
          { ...scope, appId: "other" },
          { ...input(2), database: { kind: "postgres" } },
        )
      ).code,
    ).toBe("CLOUD_RUNTIME_ISOLATION");
    expect(f.calls.filter((call) => call === "stage")).toHaveLength(1);
  });
  test("unknown promotion is retained through disposal and reconciled without rerunning", async () => {
    const f = fixture(),
      promote = f.drivers.gateway.promote;
    f.drivers.gateway.promote = async (...args) => {
      await promote(...args);
      throw new Error("private provider response");
    };
    expect((await f.controller.deploy(scope, input())).state).toBe("unknown");
    expect((await f.controller.reconcile(scope, release(1))).state).toBe("ready");
    expect(f.calls.filter((call) => call === "stage")).toHaveLength(1);
    await f.controller.dispose();
    expect(f.staged.size).toBe(1);
  });
  test("unknown staging is recovered through read-only scoped lookup", async () => {
    const f = fixture(),
      stage = f.drivers.containers.stage;
    f.drivers.containers.stage = async (...args) => {
      await stage(...args);
      return { state: "unknown" };
    };
    expect((await f.controller.deploy(scope, input())).state).toBe("unknown");
    expect((await f.controller.reconcile(scope, release(1))).state).toBe("failed");
    expect(f.calls.at(-1)).toBe("remove");
  });
  test("a forged gateway origin fails closed without deleting a possibly live candidate", async () => {
    const f = fixture();
    f.drivers.gateway.promote = async (handle) => ({
      ...f.committed(handle, "private"),
      previewUrl: "https://control.example/",
    });
    expect(await f.controller.deploy(scope, input())).toMatchObject({
      state: "unknown",
      code: "CLOUD_RUNTIME_ISOLATION",
    });
    expect(f.calls).not.toContain("remove");
  });
  test("revocation during promotion revokes the candidate before compute removal", async () => {
    const f = fixture(),
      promote = f.drivers.gateway.promote;
    f.drivers.gateway.promote = async (...args) => {
      const receipt = await promote(...args);
      f.deny();
      return receipt;
    };
    expect((await f.controller.deploy(scope, input())).code).toBe("CLOUD_RUNTIME_DENIED");
    expect(f.calls.slice(-2)).toEqual(["revoke", "remove"]);
    expect(f.routes.size).toBe(0);
  });
  test("explicit retirement revokes sessions before removing compute and never deletes DB", async () => {
    const f = fixture();
    await f.controller.deploy(scope, { ...input(), database: { kind: "postgres" } });
    expect((await f.controller.retire(scope, release(1))).state).toBe("retired");
    expect(f.calls.slice(-2)).toEqual(["revoke", "remove"]);
    expect("remove" in f.drivers.database).toBe(false);
  });
  test("unknown route revocation never removes compute", async () => {
    const f = fixture();
    await f.controller.deploy(scope, input());
    f.drivers.gateway.revoke = async () => "unknown";
    expect((await f.controller.retire(scope, release(1))).state).toBe("unknown");
    expect(f.calls).not.toContain("remove");
  });
  test("disposal aborts a pre-promotion candidate and preserves database data", async () => {
    const f = fixture(),
      entered = gate<void>(),
      probed = gate<boolean>();
    f.drivers.containers.probe = async (_handle, _timeout, operation) => {
      entered.resolve();
      operation.signal.addEventListener("abort", () => probed.resolve(false), { once: true });
      return probed.promise;
    };
    const task = f.controller.deploy(scope, { ...input(), database: { kind: "postgres" } });
    await entered.promise;
    await f.controller.dispose();
    expect((await task).state).toBe("cancelled");
    expect(f.calls.at(-1)).toBe("remove");
    expect(f.routes.size).toBe(0);
  });
  test("disposal waits for recovery lookup and prevents post-disposal cleanup", async () => {
    const f = fixture(),
      stage = f.drivers.containers.stage,
      entered = gate<void>();
    f.drivers.containers.stage = async (...args) => {
      await stage(...args);
      return { state: "unknown" };
    };
    await f.controller.deploy(scope, input());
    f.drivers.containers.lookup = (_key, _input, operation) =>
      new Promise((resolve) => {
        entered.resolve();
        operation.signal.addEventListener("abort", () => resolve({ state: "missing" }), {
          once: true,
        });
      });
    const recovery = f.controller.reconcile(scope, release(1));
    await entered.promise;
    await f.controller.dispose();
    expect((await recovery).state).toBe("failed");
    expect(f.calls).not.toContain("remove");
    expect(f.staged.size).toBe(1);
  });
});
