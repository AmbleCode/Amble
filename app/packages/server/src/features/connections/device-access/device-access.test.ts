import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  OwnerManagementRequestSchema,
  OwnerManagementResponseSchema,
} from "@getpaseo/protocol/remote-access";
import { ScheduleSummarySchema, StoredScheduleSchema } from "@getpaseo/protocol/schedule/types";
import { pairedDeviceOwner } from "../../../server/agent/agent-owner.js";
import { OWNER_PERMISSIONS } from "../../../server/authorization/index.js";
import { PairingSnapshot } from "../../pairing/client-identity/index.js";
import { RemoteAccess } from "../../remote-routes/remote-access/access.js";
import { createServiceConnectionToolPort } from "../service-connections/agent-tools.js";
import {
  CONNECTED_ACCOUNTS_DENIED,
  guardConnectedAccountTools,
  withoutHostAccountServers,
} from "./index.js";

const cleanups: Array<() => void> = [];
afterEach(() => {
  for (const cleanup of cleanups.splice(0)) cleanup();
});

function access(records: Array<{ id: string } & Record<string, unknown>>) {
  const home = mkdtempSync(path.join(tmpdir(), "device-accounts-"));
  const snapshot = new PairingSnapshot(home);
  cleanups.push(() => {
    (snapshot as unknown as { close?: () => void }).close?.();
    rmSync(home, { recursive: true, force: true, maxRetries: 5 });
  });
  snapshot.transaction(
    (state) => {
      for (const record of records)
        state.owners.push({
          label: record.id,
          permissions: [...OWNER_PERMISSIONS],
          hash: record.id.padEnd(64, "0").slice(0, 64),
          revoked: false,
          ...record,
        });
    },
    { keepsAccess: true },
  );
  return { snapshot, remote: new RemoteAccess(snapshot, () => undefined) };
}

describe("which devices may use the connected accounts", () => {
  it.each([
    ["a Full Access device", {}, true],
    ["a Full Access device switched off", { connectedAccounts: false }, false],
    ["a device with switches", { viewer: true, toggles: ["chats.read"] }, false],
    ["a Viewer", { viewer: true }, false],
    ["a limited device switched on", { viewer: true, connectedAccounts: true }, true],
    ["a revoked device", { revoked: true }, false],
  ])("%s: %s", (_name, extra, allowed) => {
    const { remote } = access([{ id: "phone", ...extra }]);
    expect(remote.allowsConnectedAccounts("phone")).toBe(allowed);
  });

  it("does not decide for an id that was never a pairing", () => {
    expect(access([]).remote.allowsConnectedAccounts("slack-channel")).toBe(true);
  });

  it("goes off when a device is made limited, and back on only when said", () => {
    const { remote } = access([{ id: "phone" }]);
    remote.setPermissions("phone", ["workspace.read", "workspace.write"]);
    expect(remote.allowsConnectedAccounts("phone")).toBe(false);
    remote.setPermissions("phone", [...OWNER_PERMISSIONS]);
    expect(remote.allowsConnectedAccounts("phone")).toBe(false);
    remote.setPermissions("phone", [...OWNER_PERMISSIONS], true);
    expect(remote.allowsConnectedAccounts("phone")).toBe(true);
  });

  it("can be given to a limited device and taken from a Full Access one", () => {
    const { remote } = access([{ id: "phone" }]);
    remote.setPermissions("phone", ["workspace.read"], true);
    expect(remote.allowsConnectedAccounts("phone")).toBe(true);
    remote.setPermissions("phone", [...OWNER_PERMISSIONS], false);
    expect(remote.allowsConnectedAccounts("phone")).toBe(false);
  });
});

describe("connector apps in a launch", () => {
  const host = {
    gmail: { type: "http" as const, url: "https://mail.example/mcp" },
    local: { type: "stdio" as const, command: "owner-tool", args: ["--serve"] },
  };
  const own = { type: "http" as const, url: "https://project.example/mcp" };

  it("removes the computer's servers, including with a refreshed token", () => {
    const config = {
      mcpServers: {
        gmail: { ...host.gmail, headers: { Authorization: "Bearer newer" } },
        local: host.local,
        project: own,
      },
    };
    expect(withoutHostAccountServers(config, host)).toEqual({ mcpServers: { project: own } });
  });

  it("keeps a different server the request defined under the same name", () => {
    const config = { mcpServers: { gmail: own } };
    expect(withoutHostAccountServers(config, host)).toBe(config);
  });

  it("leaves no empty map behind", () => {
    expect(withoutHostAccountServers({ mcpServers: { gmail: host.gmail } }, host)).toEqual({});
  });
});

describe("tools that spend saved credentials", () => {
  function setup(allowed: () => boolean, caller: string | undefined) {
    let run: (input: unknown, context: unknown) => Promise<unknown> = async () => undefined;
    const spend = vi.fn(async () => ({ content: [] }));
    const register = guardConnectedAccountTools<object, unknown, unknown, object>(
      (_name, _config, handler) => {
        run = handler;
      },
      caller,
      { agentMayUseConnectedAccounts: allowed },
    );
    register("integrations_get_context", {}, spend);
    return { spend, call: () => run({}, {}) };
  }

  it("refuses without touching the credential", async () => {
    const { spend, call } = setup(() => false, "agent");
    expect(await call()).toEqual({
      content: [{ type: "text", text: CONNECTED_ACCOUNTS_DENIED }],
      isError: true,
    });
    expect(spend).not.toHaveBeenCalled();
  });

  it("runs when allowed", async () => {
    const { spend, call } = setup(() => true, "agent");
    await call();
    expect(spend).toHaveBeenCalledOnce();
  });

  it("asks again on every call, so switching it off reaches a running chat", async () => {
    let allowed = true;
    const { spend, call } = setup(() => allowed, "agent");
    await call();
    allowed = false;
    await call();
    expect(spend).toHaveBeenCalledOnce();
  });

  it("is unchanged for this computer's own tool calls", async () => {
    const { spend, call } = setup(() => false, undefined);
    await call();
    expect(spend).toHaveBeenCalledOnce();
  });
});

describe("connections_read", () => {
  const placement = <T>(record: T) => ({ record, assertCurrent: () => undefined });
  function resolve(permissions: readonly string[], choice: boolean) {
    const session = {};
    const port = createServiceConnectionToolPort({
      paseoHome: tmpdir(),
      getHostTier: () => null,
      getAgent: () => ({
        cwd: tmpdir(),
        workspaceId: "w",
        provider: "claude",
        owner: { kind: "device", principalId: "phone" },
        session,
      }),
      isRemoteProvider: () => false,
      requirePrincipal: () => ({ permissions }),
      allowsConnectedAccounts: () => choice,
      captureWorkspace: async () => placement({ cwd: tmpdir(), projectId: "p" }),
      captureProject: async () => placement({}),
    });
    return port.resolveAccess("agent");
  }
  const limited = ["workspace.read", "workspace.write"];

  it("is refused for a Full Access device that was switched off", async () => {
    expect(await resolve(OWNER_PERMISSIONS, false)).toBeNull();
  });
  it("is refused for a limited device by default", async () => {
    expect(await resolve(limited, false)).toBeNull();
  });
  it("is allowed for a Full Access device", async () => {
    expect(await resolve(OWNER_PERMISSIONS, true)).not.toBeNull();
  });
  it("is allowed for a limited device that was switched on", async () => {
    expect(await resolve(limited, true)).not.toBeNull();
  });
});

describe("wire compatibility", () => {
  it("parses messages with and without the new fields", () => {
    const base = {
      type: "lyre.owner.manage",
      action: "set-permissions",
      credential: "c",
      principalId: "p",
      permissions: ["daemon.read"],
    };
    expect(OwnerManagementRequestSchema.safeParse(base).success).toBe(true);
    expect(
      OwnerManagementRequestSchema.safeParse({ ...base, connectedAccounts: false }).success,
    ).toBe(true);
    for (const extra of [{}, { connectedAccounts: true }])
      expect(
        OwnerManagementResponseSchema.safeParse({
          type: "lyre.owner.managed",
          action: "list",
          serverId: "s",
          principals: [{ id: "p", label: "Phone", ...extra }],
          users: [],
        }).success,
      ).toBe(true);
  });

  it("reads a schedule saved before devices were recorded, and keeps them out of summaries", () => {
    const stored = {
      id: "s",
      name: null,
      prompt: "check mail",
      cadence: { type: "every", everyMs: 60000 },
      target: { type: "agent", agentId: "00000000-0000-4000-8000-000000000000" },
      status: "active",
      createdAt: "2026-12-15T00:00:00.000Z",
      updatedAt: "2026-12-15T00:00:00.000Z",
      nextRunAt: null,
      lastRunAt: null,
      pausedAt: null,
      expiresAt: null,
      maxRuns: null,
      runs: [],
    };
    expect(StoredScheduleSchema.parse(stored).deviceOwners).toBeUndefined();
    const stamped = StoredScheduleSchema.parse({ ...stored, deviceOwners: ["phone"] });
    expect(stamped.deviceOwners).toEqual(["phone"]);
    expect(ScheduleSummarySchema.parse(stamped)).not.toHaveProperty("deviceOwners");
  });
});

describe("child agents", () => {
  it("inherit the device that started their parent", () => {
    const owner = { kind: "device" as const, principalId: "phone" };
    expect(pairedDeviceOwner(owner)).toEqual(owner);
    expect(pairedDeviceOwner(undefined)).toBeUndefined();
  });
});
