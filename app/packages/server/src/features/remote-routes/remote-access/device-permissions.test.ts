import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import type { AddressInfo } from "node:net";
import express from "express";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  OwnerManagementRequestSchema,
  OwnerManagementResponseSchema,
} from "@getpaseo/protocol/remote-access";
import { OWNER_PERMISSIONS } from "../../../server/authorization/index.js";
import { PairingSnapshot } from "../../pairing/client-identity/index.js";
import { RemoteAccess } from "./access.js";
import { createRemoteOwnerRoutes, RemoteOwnerAdmission } from "./index.js";

const cleanups: Array<() => void> = [];
afterEach(() => {
  for (const cleanup of cleanups.splice(0)) cleanup();
});

function store() {
  const home = mkdtempSync(path.join(tmpdir(), "device-permissions-"));
  const snapshot = new PairingSnapshot(home);
  cleanups.push(() => {
    (snapshot as unknown as { close?: () => void }).close?.();
    rmSync(home, { recursive: true, force: true, maxRetries: 5 });
  });
  return snapshot;
}

function seed(snapshot: PairingSnapshot, id: string, extra: object = {}) {
  snapshot.transaction(
    (state) => {
      state.owners.push({
        id,
        label: id,
        permissions: [...OWNER_PERMISSIONS],
        hash: id.padEnd(64, "0").slice(0, 64),
        revoked: false,
        ...extra,
      });
    },
    { keepsAccess: true },
  );
}

describe("RemoteAccess.setPermissions", () => {
  function setup() {
    const snapshot = store();
    seed(snapshot, "phone");
    const access = new RemoteAccess(snapshot, () => undefined);
    const changed = vi.fn();
    access.onPermissionsChanged(changed);
    return { snapshot, access, changed };
  }

  it("saves the chosen set and tells the host, so live sessions follow", () => {
    const { access, changed } = setup();
    access.setPermissions("phone", ["workspace.read", "daemon.read"]);
    expect(access.requirePrincipal("phone").permissions).toEqual(["daemon.read", "workspace.read"]);
    expect(changed).toHaveBeenCalledWith("phone", ["daemon.read", "workspace.read"], true);
  });

  it("can give a permission back", () => {
    const { access, changed } = setup();
    access.setPermissions("phone", ["daemon.read"]);
    access.setPermissions("phone", ["daemon.read", "workspace.read"]);
    expect(changed).toHaveBeenLastCalledWith("phone", ["daemon.read", "workspace.read"], false);
  });

  it("leaves stored names outside the owner set alone", () => {
    const { snapshot, access } = setup();
    seed(snapshot, "newer", { permissions: ["daemon.read", "future.thing"] });
    access.setPermissions("newer", ["workspace.read"]);
    expect(snapshot.read().owners.find((item) => item.id === "newer")?.permissions).toEqual([
      "workspace.read",
      "future.thing",
    ]);
  });

  it.each([
    ["an empty set", "phone", []],
    ["a name that is not a permission", "phone", ["daemon.read", "made.up"]],
    ["a permission outside the owner set", "phone", ["app.share"]],
    ["an unknown device", "nobody", ["daemon.read"]],
  ])("refuses %s and changes nothing", (_name, id, permissions) => {
    const { access, changed } = setup();
    expect(() => access.setPermissions(id, permissions)).toThrow("OWNER_ACCOUNT_DENIED");
    expect(access.requirePrincipal("phone").permissions).toEqual([...OWNER_PERMISSIONS]);
    expect(changed).not.toHaveBeenCalled();
  });

  it.each([
    ["a revoked device", { revoked: true }],
    ["a project-scoped record", { projectIds: ["project"], permissions: ["workspace.read"] }],
  ])("refuses %s", (_name, extra) => {
    const { snapshot, access } = setup();
    seed(snapshot, "other", extra);
    expect(() => access.setPermissions("other", ["daemon.manage"])).toThrow("OWNER_ACCOUNT_DENIED");
  });

  it("upgrades a limited device to the chosen Full Access permissions and clears its toggles", () => {
    const { snapshot, access, changed } = setup();
    seed(snapshot, "tablet", {
      viewer: true,
      permissions: ["daemon.read"],
      toggles: ["chats.read"],
      connectedAccounts: false,
    });
    // What it can currently do is reported as effective permissions.
    expect(access.list().find((item) => item.id === "tablet")).toMatchObject({
      permissions: ["workspace.read"],
      toggles: ["chats.read"],
    });

    const granted = access.setPermissions("tablet", [
      "daemon.read",
      "daemon.manage",
      "workspace.read",
    ]);

    expect(granted).toEqual(["daemon.read", "daemon.manage", "workspace.read"]);
    expect(access.requirePrincipal("tablet")).toEqual({
      principalId: "tablet",
      permissions: ["daemon.read", "daemon.manage", "workspace.read"],
    });
    expect(access.list().find((item) => item.id === "tablet")).not.toHaveProperty("viewer");
    expect(access.list().find((item) => item.id === "tablet")).not.toHaveProperty("toggles");
    expect(access.list().find((item) => item.id === "tablet")?.permissions).toEqual([
      "daemon.read",
      "daemon.manage",
      "workspace.read",
    ]);
    // It is no longer a limited device to edit through the toggles door.
    expect(() => access.setToggles("tablet", ["chats.read"])).toThrow("OWNER_ACCOUNT_DENIED");
    expect(changed).toHaveBeenCalledWith(
      "tablet",
      ["daemon.read", "daemon.manage", "workspace.read"],
      false,
    );
  });

  it("upgrades a converted Viewer and keeps connected accounts off unless asked", () => {
    const { snapshot, access } = setup();
    seed(snapshot, "viewer", { viewer: true, permissions: ["daemon.read"] });
    expect(access.list().find((item) => item.id === "viewer")?.permissions).toEqual([]);
    access.setPermissions("viewer", ["daemon.manage", "workspace.read"]);
    expect(access.requirePrincipal("viewer").permissions).toEqual([
      "daemon.manage",
      "workspace.read",
    ]);
    expect(access.allowsConnectedAccounts("viewer")).toBe(false);
  });

  it("lets the owner switch connected accounts on while upgrading a restricted device", () => {
    const { snapshot, access } = setup();
    seed(snapshot, "tablet", {
      viewer: true,
      permissions: ["daemon.read"],
      toggles: ["chats.read"],
    });
    access.setPermissions("tablet", ["daemon.manage", "workspace.read"], true);
    expect(access.allowsConnectedAccounts("tablet")).toBe(true);
  });
});

describe("host-local /permissions route", () => {
  it("applies a valid edit and refuses a malformed one", async () => {
    const snapshot = store();
    seed(snapshot, "phone");
    const access = new RemoteAccess(snapshot, () => undefined);
    const app = express();
    app.use(express.json());
    app.use(
      createRemoteOwnerRoutes(access, () => {
        throw new Error("unused");
      }),
    );
    const server = app.listen(0, "127.0.0.1");
    await new Promise<void>((resolve) => server.once("listening", resolve));
    cleanups.push(() => void server.close());
    const post = (body: object) =>
      fetch(`http://127.0.0.1:${(server.address() as AddressInfo).port}/permissions`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(body),
      });
    const applied = await post({ principalId: "phone", permissions: ["daemon.read"] });
    expect(await applied.json()).toEqual({ ok: true });
    expect(access.requirePrincipal("phone").permissions).toEqual(["daemon.read"]);
    expect((await post({ principalId: "phone" })).status).toBe(403);
  });
});

describe("owner management", () => {
  async function manage(permissions: readonly string[], message: object) {
    const snapshot = store();
    const admission = new RemoteOwnerAdmission(snapshot, "host");
    seed(snapshot, "manager", { permissions });
    seed(snapshot, "phone");
    const owners = admission.access as unknown as {
      authenticate(credential: string): unknown;
    };
    owners.authenticate = () => admission.access.requirePrincipal("manager");
    const sent: string[] = [];
    let listener: (raw: unknown) => void = () => undefined;
    admission.attach(
      {
        send: (data: string) => void sent.push(data),
        close: () => undefined,
        on: (event: string, handler: (...args: unknown[]) => void) => {
          if (event === "message") listener = handler as (raw: unknown) => void;
        },
        off: () => undefined,
      },
      async () => undefined,
      () => undefined,
    );
    listener(JSON.stringify({ type: "lyre.owner.manage", credential: "secret", ...message }));
    await vi.waitFor(() => expect(sent).toHaveLength(1));
    admission.close();
    return {
      reply: JSON.parse(sent[0]!) as { type: string },
      phone: admission.access.requirePrincipal("phone").permissions,
      manager: admission.access.requirePrincipal("manager").permissions,
    };
  }
  const edit = (principalId: string, permissions: string[]) => ({
    action: "set-permissions",
    principalId,
    permissions,
  });

  it("parses the request and the reply", () => {
    expect(
      OwnerManagementRequestSchema.safeParse({
        type: "lyre.owner.manage",
        credential: "c",
        ...edit("phone", ["daemon.read"]),
      }).success,
    ).toBe(true);
    expect(
      OwnerManagementResponseSchema.safeParse({
        type: "lyre.owner.managed",
        action: "set-permissions",
        ok: true,
      }).success,
    ).toBe(true);
  });

  it("lets a device with access.manage edit another device", async () => {
    const result = await manage(["access.manage"], edit("phone", ["daemon.read"]));
    expect(result.reply).toEqual({
      type: "lyre.owner.managed",
      action: "set-permissions",
      ok: true,
    });
    expect(result.phone).toEqual(["daemon.read"]);
  });

  it("refuses a device without access.manage", async () => {
    const result = await manage(
      ["daemon.manage", "workspace.write"],
      edit("phone", ["daemon.read"]),
    );
    expect(result.reply.type).toBe("lyre.identity.denied");
    expect(result.phone).toEqual([...OWNER_PERMISSIONS]);
  });

  it("refuses a device removing access.manage from itself", async () => {
    const result = await manage([...OWNER_PERMISSIONS], edit("manager", ["daemon.read"]));
    expect(result.reply.type).toBe("lyre.identity.denied");
    expect(result.manager).toEqual([...OWNER_PERMISSIONS]);
  });

  it("lets a device narrow itself while keeping access.manage", async () => {
    const result = await manage([...OWNER_PERMISSIONS], edit("manager", ["access.manage"]));
    expect(result.manager).toEqual(["access.manage"]);
  });

  it("lists effective permissions for Viewer and limited records only when asked", async () => {
    const asked = await manage(["access.manage"], { action: "list", includePermissions: true });
    expect(asked.reply).toMatchObject({
      principals: [{ id: "manager", permissions: ["access.manage"] }, { id: "phone" }],
    });
    const older = await manage(["access.manage"], { action: "list" });
    expect(JSON.stringify(older.reply)).not.toContain("permissions");
  });
});
