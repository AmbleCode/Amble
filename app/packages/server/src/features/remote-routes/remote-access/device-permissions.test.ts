import { invitationPermissions } from "@getpaseo/protocol/invitation-permissions";
import { EventEmitter } from "node:events";
import type { AddressInfo } from "node:net";
import express from "express";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  OwnerManagementRequestSchema,
  OwnerManagementResponseSchema,
} from "@getpaseo/protocol/remote-access";
import { OWNER_V1_EMIT } from "@getpaseo/protocol/lyre-wire-names";
import { OWNER_PERMISSIONS } from "../../../server/authorization/index.js";
import { PairingSnapshot } from "../../pairing/client-identity/index.js";
import { enrollTest } from "../../pairing/client-identity/testing.js";
import { RemoteAccess } from "./access.js";
import { createRemoteOwnerRoutes, RemoteOwnerAdmission } from "./index.js";
import { createTempDirSync, removeTempDirSync } from "../../../test-utils/temp-dir.js";

const cleanups: Array<() => void> = [];
afterEach(() => {
  for (const cleanup of cleanups.splice(0)) cleanup();
});

function store() {
  const home = createTempDirSync("device-permissions-", { cleanup: "manual" });
  const snapshot = new PairingSnapshot(home);
  cleanups.push(() => {
    (snapshot as unknown as { close?: () => void }).close?.();
    removeTempDirSync(home);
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

  it("keeps permissions.manage for a full-access device stored before it existed", () => {
    const { snapshot, access } = setup();
    const legacyFullAccess = OWNER_PERMISSIONS.filter(
      (permission) => permission !== "permissions.manage",
    );
    seed(snapshot, "legacy", { permissions: legacyFullAccess });
    seed(snapshot, "restricted", { permissions: ["access.manage", "daemon.manage"] });
    expect(access.requirePrincipal("legacy").permissions).toContain("permissions.manage");
    expect(access.list().find((item) => item.id === "legacy")?.permissions).toEqual(
      expect.arrayContaining([...OWNER_PERMISSIONS]),
    );
    // A device that was never full access does not gain the new permission.
    expect(access.requirePrincipal("restricted").permissions).not.toContain("permissions.manage");
  });

  it("keeps permissions.manage removed after an explicit edit, across a reload", () => {
    const { snapshot, access } = setup();
    const legacyFullAccess = OWNER_PERMISSIONS.filter(
      (permission) => permission !== "permissions.manage",
    );
    seed(snapshot, "legacy", { permissions: legacyFullAccess });
    access.setPermissions("legacy", ["access.manage", "daemon.manage"]);
    expect(access.requirePrincipal("legacy").permissions).toEqual([
      "daemon.manage",
      "access.manage",
    ]);
    const reloaded = new RemoteAccess(snapshot, () => undefined);
    expect(reloaded.requirePrincipal("legacy").permissions).toEqual([
      "daemon.manage",
      "access.manage",
    ]);
    expect(reloaded.list().find((item) => item.id === "legacy")?.permissions).toEqual([
      "daemon.manage",
      "access.manage",
    ]);
  });
});

describe("Remote Desktop view and control are separate grants", () => {
  function setup() {
    const snapshot = store();
    const access = new RemoteAccess(snapshot, () => undefined);
    return { snapshot, access };
  }
  const withoutControl = OWNER_PERMISSIONS.filter((permission) => permission !== "desktop.control");

  it("keeps control for a device stored before the split that could use Remote Desktop", () => {
    const { snapshot, access } = setup();
    seed(snapshot, "old", { permissions: withoutControl });
    expect(access.requirePrincipal("old").permissions).toEqual(
      expect.arrayContaining(["desktop.use", "desktop.control"]),
    );
    expect(access.list().find((item) => item.id === "old")?.permissions).toContain(
      "desktop.control",
    );
  });

  it("keeps the screen for an older device that managed the computer without naming desktop.use", () => {
    const { snapshot, access } = setup();
    seed(snapshot, "manager", { permissions: ["workspace.read", "daemon.manage"] });
    expect(access.requirePrincipal("manager").permissions).toEqual(
      expect.arrayContaining(["desktop.use", "desktop.control"]),
    );
  });

  it("gives no screen to an older device that never could see it", () => {
    const { snapshot, access } = setup();
    seed(snapshot, "reader", { permissions: ["daemon.read", "workspace.read"] });
    expect(access.requirePrincipal("reader").permissions).toEqual([
      "daemon.read",
      "workspace.read",
    ]);
  });

  it("lets the owner keep viewing and drop control, across a reload", () => {
    const { snapshot, access } = setup();
    seed(snapshot, "old", { permissions: withoutControl });
    access.setPermissions("old", ["daemon.manage", "workspace.read", "desktop.use"]);
    const reloaded = new RemoteAccess(snapshot, () => undefined);
    expect(reloaded.requirePrincipal("old").permissions).toEqual([
      "daemon.manage",
      "workspace.read",
      "desktop.use",
    ]);
  });

  it("refuses control without viewing", () => {
    const { snapshot, access } = setup();
    seed(snapshot, "phone");
    expect(() => access.setPermissions("phone", ["workspace.read", "desktop.control"])).toThrow(
      "OWNER_ACCOUNT_DENIED",
    );
    expect(() =>
      access.validateOwnerApproval({ permissions: ["workspace.read", "desktop.control"] }),
    ).toThrow("OWNER_PERMISSION_REVIEW_REQUIRED");
  });

  it("gives a new invitation exactly what was chosen", () => {
    const { access } = setup();
    expect(
      access.validateOwnerApproval({ permissions: ["workspace.read", "desktop.use"] }).permissions,
    ).toEqual(["workspace.read", "desktop.use"]);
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
  const offer = {
    serverId: "host",
    daemonPublicKeyB64: "key",
    relayEndpoint: "relay.example:443",
    relayUseTls: true,
  };
  async function manage(
    permissions: readonly string[],
    message: object,
    setup?: (snapshot: PairingSnapshot) => void,
    olderApp = false,
  ) {
    const snapshot = store();
    const admission = new RemoteOwnerAdmission(
      snapshot,
      "host",
      undefined,
      null,
      undefined,
      () => offer,
    );
    const approved = vi.spyOn(admission.access, "approve");
    admission.setOlderAppCheck((principalId) => olderApp && principalId === "manager");
    seed(snapshot, "manager", { permissions });
    seed(snapshot, "phone");
    setup?.(snapshot);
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
      reply: JSON.parse(sent[0]!) as { type: string; code?: string },
      phone: admission.access.requirePrincipal("phone").permissions,
      manager: admission.access.requirePrincipal("manager").permissions,
      /** What a new invitation saved; the link itself leaves newer names out. */
      invited:
        (approved.mock.calls[0]?.[0] as { permissions: string[] } | undefined)?.permissions ?? [],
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

  it("lets a device with permissions.manage edit another device", async () => {
    const result = await manage(
      ["access.manage", "permissions.manage"],
      edit("phone", ["daemon.read"]),
    );
    expect(result.reply).toEqual({
      type: "lyre.owner.managed",
      action: "set-permissions",
      ok: true,
    });
    expect(result.phone).toEqual(["daemon.read"]);
  });

  it("refuses a device without permissions.manage", async () => {
    const result = await manage(
      ["access.manage", "daemon.manage", "workspace.write"],
      edit("phone", ["daemon.read"]),
    );
    expect(result.reply.type).toBe("lyre.identity.denied");
    expect(result.reply.code).toBe("OWNER_PERMISSIONS_DENIED");
    expect(result.phone).toEqual([...OWNER_PERMISSIONS]);
  });

  it("refuses a device without access.manage even when it has permissions.manage", async () => {
    const result = await manage(
      ["daemon.manage", "workspace.write", "permissions.manage"],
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

  it("refuses a device removing permissions.manage from itself", async () => {
    const result = await manage(
      [...OWNER_PERMISSIONS],
      edit(
        "manager",
        OWNER_PERMISSIONS.filter((permission) => permission !== "permissions.manage"),
      ),
    );
    expect(result.reply.type).toBe("lyre.identity.denied");
    expect(result.manager).toEqual([...OWNER_PERMISSIONS]);
  });

  it("lets a device narrow itself while keeping both management permissions", async () => {
    const result = await manage(
      [...OWNER_PERMISSIONS],
      edit("manager", ["access.manage", "permissions.manage"]),
    );
    expect(result.manager).toEqual(["access.manage", "permissions.manage"]);
  });

  it("refuses set-toggles without permissions.manage", async () => {
    const result = await manage(
      ["access.manage", "daemon.manage"],
      { action: "set-toggles", principalId: "limited", toggles: ["files.read"] },
      (snapshot) =>
        seed(snapshot, "limited", {
          viewer: true,
          permissions: ["daemon.read"],
          toggles: ["chats.read"],
        }),
    );
    expect(result.reply.type).toBe("lyre.identity.denied");
    expect(result.reply.code).toBe("OWNER_PERMISSIONS_DENIED");
  });

  it("lets a device with permissions.manage change toggles", async () => {
    const result = await manage(
      ["access.manage", "permissions.manage"],
      { action: "set-toggles", principalId: "limited", toggles: ["files.read"] },
      (snapshot) =>
        seed(snapshot, "limited", {
          viewer: true,
          permissions: ["daemon.read"],
          toggles: ["chats.read"],
        }),
    );
    expect(result.reply).toEqual({
      type: "lyre.owner.managed",
      action: "set-toggles",
      ok: true,
    });
  });

  it("lists effective permissions for Viewer and limited records only when asked", async () => {
    const asked = await manage(["access.manage"], { action: "list", includePermissions: true });
    expect(asked.reply).toMatchObject({
      principals: [{ id: "manager", permissions: ["access.manage"] }, { id: "phone" }],
    });
    const older = await manage(["access.manage"], { action: "list" });
    expect(JSON.stringify(older.reply)).not.toContain("permissions");
  });

  it("lists the permissions this host can grant a new device", async () => {
    const listed = await manage(["access.manage"], { action: "permissions" });
    expect(listed.reply).toEqual({
      type: "lyre.owner.managed",
      action: "permissions",
      permissions: [...OWNER_PERMISSIONS],
    });
  });

  it("refuses a new device from a device without permissions.manage", async () => {
    const refused = await manage(["access.manage", "daemon.manage"], {
      action: "approve",
      label: "Laptop",
      permissions: ["daemon.read"],
    });
    expect(refused.reply.type).toBe("lyre.identity.denied");
    expect(refused.reply.code).toBe("OWNER_PERMISSIONS_DENIED");
  });

  it("issues an invitation with the chosen permission set and keeps it on the device", async () => {
    const chosen = ["workspace.read", "daemon.read", "publish.manage"];
    const issued = await manage(["access.manage", "permissions.manage"], {
      action: "approve",
      label: "Laptop",
      permissions: chosen,
    });
    // Canonical host order, not the order the app sent.
    expect(issued.reply).toMatchObject({
      type: "lyre.owner.managed",
      action: "approve",
      invitation: {
        kind: OWNER_V1_EMIT,
        permissions: ["daemon.read", "workspace.read", "publish.manage"],
      },
    });
  });

  it.each([
    ["an empty set", []],
    ["a name outside the owner set", ["daemon.read", "app.share"]],
  ])("refuses a new device with %s", async (_name, permissions) => {
    const refused = await manage(["access.manage", "permissions.manage"], {
      action: "approve",
      label: "Laptop",
      permissions,
    });
    expect(refused.reply.type).toBe("lyre.identity.denied");
  });

  const setPhone =
    (permissions: string[]) =>
    (state: Parameters<Parameters<PairingSnapshot["transaction"]>[0]>[0]) =>
      Object.assign(state.owners.find((item) => item.id === "phone")!, {
        permissions,
        permissionSetExplicit: true,
        desktopControlSplit: true,
      });

  describe("from an app that does not know the screen control permission", () => {
    const admin = ["access.manage", "permissions.manage"];
    const view = ["desktop.use", "workspace.read"];
    const both = ["desktop.control", "desktop.use", "workspace.read"];
    const held = (permissions: string[]) => (snapshot: PairingSnapshot) =>
      snapshot.transaction(setPhone(permissions), { keepsAccess: true });
    const sorted = (list: readonly string[]) => [...list].sort();

    it("keeps the control a device already has", async () => {
      const result = await manage(admin, edit("phone", view), held(both), true);
      expect(sorted(result.phone)).toEqual(both);
    });

    it("gives control when it turns Remote Desktop on, as that switch meant before", async () => {
      const result = await manage(admin, edit("phone", view), held(["workspace.read"]), true);
      expect(sorted(result.phone)).toEqual(both);
    });

    it("does not give control to a device the owner set to view only", async () => {
      const result = await manage(admin, edit("phone", view), held(view), true);
      expect(sorted(result.phone)).toEqual(view);
    });

    it("removes control together with viewing", async () => {
      const result = await manage(admin, edit("phone", ["workspace.read"]), held(both), true);
      expect(result.phone).toEqual(["workspace.read"]);
    });

    it("saves both for a new device, as Remote Desktop meant before", async () => {
      const issued = await manage(
        admin,
        { action: "approve", label: "Laptop", permissions: view },
        undefined,
        true,
      );
      expect(sorted(issued.invited)).toEqual(both);
    });

    it("takes a current app's list literally", async () => {
      const result = await manage(admin, edit("phone", view), held(both));
      expect(sorted(result.phone)).toEqual(view);
    });
  });
});

describe("chosen permissions reach the connected device", () => {
  const offer = {
    serverId: "host",
    daemonPublicKeyB64: "key",
    relayEndpoint: "relay.example:443",
    relayUseTls: true,
  };

  it("stores, admits and reports exactly the permissions an invitation granted", async () => {
    const snapshot = store();
    const admission = new RemoteOwnerAdmission(
      snapshot,
      "host",
      undefined,
      null,
      undefined,
      () => offer,
    );
    const chosen = ["daemon.read", "workspace.read", "workspace.write"];
    const invitation = admission.access.approve({ label: "Laptop", permissions: chosen });
    expect(invitation.permissions).toEqual(chosen);
    const enrolled = enrollTest(admission.access, invitation.code);
    expect(enrolled.permissions).toEqual(chosen);
    expect(admission.access.requirePrincipal(enrolled.principalId).permissions).toEqual(chosen);

    const socket = Object.assign(new EventEmitter(), {
      send: vi.fn(async (_data: string) => {}),
      close: vi.fn(),
    });
    const accept = vi.fn(async () => {});
    admission.attach(socket, accept, vi.fn(), undefined, () => offer);
    socket.emit(
      "message",
      JSON.stringify({ type: "lyre.owner.admit", credential: enrolled.credential }),
    );
    await vi.waitFor(() => expect(accept).toHaveBeenCalledOnce());
    expect(accept.mock.calls[0]?.[0]).toMatchObject({
      principalId: enrolled.principalId,
      permissions: chosen,
    });
    admission.close();
    socket.emit("close");
  });

  it("refuses an invitation with an empty or foreign permission set", () => {
    const snapshot = store();
    const access = new RemoteAccess(snapshot, () => undefined);
    expect(() => access.approve({ label: "Laptop", permissions: [] })).toThrow();
    expect(() => access.approve({ label: "Laptop", permissions: ["app.share"] })).toThrow(
      "OWNER_PERMISSION_REVIEW_REQUIRED",
    );
    expect(() => access.approve({ label: "Laptop", permissions: ["made.up"] })).toThrow();
  });

  it("does not backfill permissions.manage into a new invitation chosen without it", () => {
    const snapshot = store();
    const access = new RemoteAccess(snapshot, () => undefined);
    const chosen = OWNER_PERMISSIONS.filter((permission) => permission !== "permissions.manage");
    const invitation = access.approve({ label: "Laptop", permissions: chosen });
    const enrolled = enrollTest(access, invitation.code);
    expect(enrolled.permissions).toEqual(invitationPermissions(chosen));
    expect(access.requirePrincipal(enrolled.principalId).permissions).toEqual(chosen);
  });
});
