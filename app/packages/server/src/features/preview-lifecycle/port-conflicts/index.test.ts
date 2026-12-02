import { expect, test } from "vitest";
import {
  buildInspectScript,
  inspectPortListener,
  parsePortListener,
  PortConflictError,
  PortConflictPolicy,
} from "./index.js";

const LISTENER = {
  pid: 4242,
  name: "node",
  started: "133700000000000001",
  canStop: true,
};

test("parsePortListener accepts a sanitized names-only record", () => {
  expect(parsePortListener(JSON.stringify(LISTENER))).toEqual(LISTENER);
  expect(parsePortListener(JSON.stringify({ ...LISTENER, canStop: false }))).toEqual({
    ...LISTENER,
    canStop: false,
  });
});

test("parsePortListener rejects records that could leak a path, command line or bad identity", () => {
  expect(parsePortListener("not json")).toBeUndefined();
  expect(parsePortListener(JSON.stringify({ ...LISTENER, pid: -1 }))).toBeUndefined();
  expect(parsePortListener(JSON.stringify({ ...LISTENER, pid: 1.5 }))).toBeUndefined();
  expect(
    parsePortListener(JSON.stringify({ ...LISTENER, name: "C:\\secret\\app.exe" })),
  ).toBeUndefined();
  expect(parsePortListener(JSON.stringify({ ...LISTENER, started: "abc" }))).toBeUndefined();
  expect(parsePortListener(JSON.stringify([LISTENER]))).toBeUndefined();
});

test("the inspection script requests names only, never a path or command line", () => {
  const script = buildInspectScript(3000, 1234);
  expect(script).toContain("Get-NetTCPConnection");
  expect(script).toContain("GetOwnerSid");
  expect(script).not.toMatch(/CommandLine/);
  expect(script).not.toMatch(/\.Path\b/);
  expect(script).not.toMatch(/UserName/);
});

test("inspectPortListener short-circuits invalid ports and non-Windows hosts", async () => {
  let calls = 0;
  const runPowerShell = async () => {
    calls += 1;
    return JSON.stringify(LISTENER);
  };
  expect(await inspectPortListener(0, { platform: "win32", runPowerShell })).toBeUndefined();
  expect(await inspectPortListener(70000, { platform: "win32", runPowerShell })).toBeUndefined();
  expect(await inspectPortListener(3000, { platform: "linux", runPowerShell })).toBeUndefined();
  expect(calls).toBe(0);
});

test("inspectPortListener parses an injected Windows response", async () => {
  const listener = await inspectPortListener(3000, {
    platform: "win32",
    parentPid: 99,
    runPowerShell: async (script) => {
      expect(script).toContain("LocalPort 3000");
      return JSON.stringify(LISTENER);
    },
  });
  expect(listener).toEqual(LISTENER);
});

test("a non-manager cannot receive a stop token and sees no owner details", async () => {
  const policy = new PortConflictPolicy({
    canManage: () => false,
    managed: () => undefined,
    inspect: async () => LISTENER,
  });
  const conflict = await policy.describe(3000, "visitor");
  expect(conflict.token).toBeUndefined();
  expect(conflict.message).toContain("Contact the app owner");
});

test("a foreign owner that cannot be stopped yields no token", async () => {
  const policy = new PortConflictPolicy({
    canManage: () => true,
    managed: () => undefined,
    inspect: async () => ({ ...LISTENER, canStop: false }),
  });
  const conflict = await policy.describe(3000, "owner");
  expect(conflict.token).toBeUndefined();
  expect(conflict.app).toBe("node");
});

test("resolving a stoppable listener re-inspects and stops the same identity", async () => {
  const stops: Array<{ port: number; pid: number }> = [];
  const policy = new PortConflictPolicy({
    canManage: () => true,
    managed: () => undefined,
    inspect: async () => LISTENER,
    stop: async (port, expected) => {
      stops.push({ port, pid: expected.pid });
    },
  });
  const conflict = await policy.describe(3000, "owner");
  expect(conflict.token).toBeTypeOf("string");
  await policy.resolve(conflict.token, "owner");
  expect(stops).toEqual([{ port: 3000, pid: 4242 }]);
});

test("denies a changed listener, a reused identity, a stale token and a different actor", async () => {
  let current = { ...LISTENER };
  const policy = new PortConflictPolicy({
    canManage: () => true,
    managed: () => undefined,
    inspect: async () => current,
    stop: async () => undefined,
  });

  const changed = await policy.describe(3000, "owner");
  current = { ...LISTENER, pid: 9, started: "133700000000000009" };
  await expect(policy.resolve(changed.token, "owner")).rejects.toBeInstanceOf(PortConflictError);

  current = { ...LISTENER };
  const oneUse = await policy.describe(3000, "owner");
  await policy.resolve(oneUse.token, "owner");
  await expect(policy.resolve(oneUse.token, "owner")).rejects.toBeInstanceOf(PortConflictError);

  const actorBound = await policy.describe(3000, "owner");
  await expect(policy.resolve(actorBound.token, "other")).rejects.toBeInstanceOf(PortConflictError);

  let now = 0;
  const expiring = new PortConflictPolicy({
    canManage: () => true,
    managed: () => undefined,
    inspect: async () => LISTENER,
    stop: async () => undefined,
    now: () => now,
  });
  const stale = await expiring.describe(3000, "owner");
  now = 60_001;
  await expect(expiring.resolve(stale.token, "owner")).rejects.toBeInstanceOf(PortConflictError);
});

test("a managed owner is stopped only while its identity is unchanged", async () => {
  let stopped = 0;
  const first = {
    identity: {},
    name: "dev server",
    stop: async () => {
      stopped += 1;
    },
  };
  const second = {
    identity: {},
    name: "dev server",
    stop: async () => {
      stopped += 1;
    },
  };
  let owner = first;
  const policy = new PortConflictPolicy({
    canManage: () => true,
    managed: () => owner,
    inspect: async () => undefined,
  });
  const conflict = await policy.describe(3000, "owner");
  expect(conflict.token).toBeTypeOf("string");
  owner = second;
  await expect(policy.resolve(conflict.token, "owner")).rejects.toBeInstanceOf(PortConflictError);
  expect(stopped).toBe(0);
});
