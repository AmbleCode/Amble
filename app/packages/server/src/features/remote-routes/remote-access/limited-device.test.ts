import { mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { EventEmitter } from "node:events";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import {
  PairingSnapshot,
  closeTestSnapshots,
  enrollTest,
} from "../../pairing/client-identity/testing.js";
import {
  DEVICE_TOGGLES,
  OWNER_PERMISSIONS,
  SessionAuthorization,
  TOGGLE_RULES,
  effectiveToggles,
  type DeviceToggle,
} from "../../../server/authorization/index.js";
import {
  folderRequestAllowed,
  togglesAllowInbound,
  togglesAllowOutbound,
} from "../../../server/authorization/device-toggles.js";
import { DEVICE_TOGGLE_RULES } from "@getpaseo/protocol/remote-access";
import type { SessionInboundMessage, SessionOutboundMessage } from "../../../server/messages.js";
import { RemoteAccess } from "./access.js";
import { RemoteOwnerAdmission } from "./index.js";

let home: string;
let access: RemoteAccess;

beforeEach(() => {
  home = mkdtempSync(path.join(tmpdir(), "amble-limited-"));
  access = new RemoteAccess(new PairingSnapshot(home), () => {});
});
afterEach(async () => {
  closeTestSnapshots();
  await rm(home, { recursive: true, force: true });
});

const request = (type: string, rest: object = {}) =>
  ({ type, requestId: "r", ...rest }) as unknown as SessionInboundMessage;
const event = (type: string) => ({ type }) as unknown as SessionOutboundMessage;

function pairLimited(toggles: DeviceToggle[]) {
  const { code } = access.approveLimited({ label: "Tablet", toggles });
  return enrollTest(access, code);
}

describe("a limited device in the pairing store", () => {
  test("holds no host permission anywhere that does not read its toggles", () => {
    const paired = pairLimited(["chats.read"]);
    const admission = access.requirePrincipal(paired.principalId);
    expect(admission).toMatchObject({ permissions: [], viewer: true, toggles: ["chats.read"] });
    expect(() => access.requireAccountManager(paired.credential)).toThrow("OWNER_ACCOUNT_DENIED");
    expect(access.allowsAccountOwner(paired.principalId, "anyone")).toBe(false);
  });

  test("can be changed by the owner and the change is read at once", () => {
    const paired = pairLimited(["chats.read", "chats.send"]);
    access.setToggles(paired.principalId, ["files.read"]);
    expect(access.requirePrincipal(paired.principalId).toggles).toEqual(["files.read"]);
  });

  test("refuses an empty, unknown or incomplete choice", () => {
    for (const toggles of [[], ["everything"], ["chats.send"], ["files.write", "terminal"]])
      expect(() => access.approveLimited({ toggles })).toThrow("OWNER_PERMISSION_REVIEW_REQUIRED");
    const paired = pairLimited(["chats.read"]);
    expect(() => access.setToggles(paired.principalId, ["daemon.manage"])).toThrow(
      "OWNER_PERMISSION_REVIEW_REQUIRED",
    );
  });

  test("never turns a Full Access device into one that can be edited here", () => {
    const { code } = access.approve({ label: "Mine", permissions: [...OWNER_PERMISSIONS] });
    const full = enrollTest(access, code);
    expect(() => access.setToggles(full.principalId, ["chats.read"])).toThrow(
      "OWNER_ACCOUNT_DENIED",
    );
    const admission = access.requirePrincipal(full.principalId);
    expect(admission.permissions).toEqual(OWNER_PERMISSIONS);
    expect(admission.toggles).toBeUndefined();
  });

  test("ends with revocation like any other device", () => {
    const paired = pairLimited(["terminal"]);
    access.revoke(paired.principalId);
    expect(() => access.requirePrincipal(paired.principalId)).toThrow("OWNER_CREDENTIAL_DENIED");
  });

  test("a live admission switches to the chosen Owner permissions when upgraded", async () => {
    const root = mkdtempSync(path.join(tmpdir(), "amble-limited-upgrade-"));
    const snapshot = new PairingSnapshot(root);
    const admission = new RemoteOwnerAdmission(snapshot, "host");
    try {
      const paired = enrollTest(
        admission.access,
        admission.access.approveLimited({ label: "Tablet", toggles: ["chats.read"] }).code,
      );
      const socket = Object.assign(new EventEmitter(), {
        send: vi.fn(async (_data: string) => {}),
        close: vi.fn(),
      });
      const accept = vi.fn(async () => {});
      admission.attach(socket, accept, vi.fn());
      socket.emit(
        "message",
        JSON.stringify({ type: "lyre.owner.admit", credential: paired.credential }),
      );
      await vi.waitFor(() => expect(accept).toHaveBeenCalledOnce());
      const admitted = accept.mock.calls[0]![0] as {
        permissions: readonly string[];
        deviceToggles?: () => ReadonlySet<DeviceToggle> | null;
      };
      const before = new SessionAuthorization(
        admitted.permissions,
        false,
        undefined,
        admitted.deviceToggles,
      );
      expect(admitted.deviceToggles?.()?.has("chats.read")).toBe(true);
      expect(before.allowsPermission("daemon.manage")).toBe(false);

      admission.access.setPermissions(
        paired.principalId,
        ["daemon.manage", "workspace.read"],
        true,
      );

      // The open connection reads its toggles live; null means it is now a full grant.
      expect(admitted.deviceToggles?.()).toBeNull();
      const after = new SessionAuthorization(
        ["daemon.manage", "workspace.read"],
        false,
        undefined,
        admitted.deviceToggles,
      );
      expect(after.allowsPermission("daemon.manage")).toBe(true);
      expect(after.listPermissions()).toEqual(["daemon.manage", "workspace.read"]);
    } finally {
      admission.close();
      (snapshot as unknown as { close?: () => void }).close?.();
      rmSync(root, { recursive: true, force: true, maxRetries: 5 });
    }
  });
});

describe("what each toggle lets through", () => {
  const listed = (toggle: DeviceToggle) => TOGGLE_RULES[toggle].inbound;
  const everything = [...new Set(DEVICE_TOGGLES.flatMap(listed))];

  test("one toggle opens its own requests and no other toggle's", () => {
    for (const toggle of DEVICE_TOGGLES) {
      const granted = effectiveToggles([toggle, DEVICE_TOGGLE_RULES[toggle].requires ?? toggle]);
      const open = new Set([...granted].flatMap(listed));
      for (const type of everything)
        expect(togglesAllowInbound(granted, type), `${toggle} ${type}`).toBe(open.has(type));
    }
  });

  test("never opens pairing, device, setting or host requests, whatever is on", () => {
    const all = effectiveToggles(DEVICE_TOGGLES);
    for (const type of [
      "paired.devices.request",
      "set_daemon_config_request",
      "daemon.get_pairing_offer.request",
      "preview.access.approve.request",
      "hosts.link.open.request",
      "hosts.add.request",
      "daemon.update.request",
      "plugin.rpc.invoke.request",
      "something.added.next.year.request",
    ]) {
      const granted = new SessionAuthorization([], false, undefined, () => all);
      expect(granted.allowsInbound(request(type)), type).toBe(false);
    }
  });

  test("a limited paired device cannot enable worker permission overrides", () => {
    const all = effectiveToggles(DEVICE_TOGGLES);
    const session = new SessionAuthorization(OWNER_PERMISSIONS, false, undefined, () => all);
    expect(
      session.allowsInbound({
        type: "set_daemon_config_request",
        requestId: "orchestration",
        config: { orchestration: { workerPermissionLevel: "full" } },
      }),
    ).toBe(false);
  });

  test("opens nothing once every toggle is gone", () => {
    const none = new Set<DeviceToggle>();
    const session = new SessionAuthorization(OWNER_PERMISSIONS, false, undefined, () => none);
    expect(session.allowsInbound(request("client_heartbeat"))).toBe(false);
    expect(session.allowsOutbound(event("rpc_error"))).toBe(false);
    expect(session.listPermissions()).toEqual([]);
  });

  test("follows the owner's change on the open connection", () => {
    let current = effectiveToggles(["terminal"]);
    const session = new SessionAuthorization([], false, undefined, () => current);
    expect(session.allowsInbound(request("list_terminals_request"))).toBe(true);
    current = effectiveToggles(["chats.read"]);
    expect(session.allowsInbound(request("list_terminals_request"))).toBe(false);
    expect(session.allowsOutbound(event("terminals_changed"))).toBe(false);
    expect(session.allowsOutbound(event("agent_stream"))).toBe(true);
  });

  test("sends chat events only to a device that may see chats", () => {
    for (const type of ["agent_stream", "agent_attention_required"] as const) {
      expect(togglesAllowOutbound(effectiveToggles(["terminal"]), type)).toBe(false);
      expect(togglesAllowOutbound(effectiveToggles(["files.read"]), type)).toBe(false);
    }
  });
});

describe("folders a limited device may name", () => {
  let project: string;
  let outside: string;
  beforeEach(() => {
    project = path.join(home, "project");
    outside = path.join(home, "outside");
    mkdirSync(path.join(project, "src"), { recursive: true });
    mkdirSync(outside);
    writeFileSync(path.join(outside, "secret"), "x");
    symlinkSync(outside, path.join(project, "door"), "junction");
  });
  const allowed = (type: string, rest: object) =>
    folderRequestAllowed(request(type, rest), async () => [project]);

  test("accepts files inside a registered project, new ones included", async () => {
    await expect(allowed("file_explorer_request", { cwd: project, path: "src" })).resolves.toBe(
      true,
    );
    await expect(
      allowed("fs.file.write.request", { cwd: project, path: "src/new.ts" }),
    ).resolves.toBe(true);
  });

  test("refuses every way out of it", async () => {
    for (const rest of [
      { cwd: outside, path: "secret" },
      { cwd: home, path: "." },
      { cwd: project, path: "../outside/secret" },
      { cwd: project, path: path.join(outside, "secret") },
      { cwd: project, path: "door/secret" },
      { cwd: project, path: "door/new-file" },
      { cwd: "project", path: "src" },
      { path: "src" },
    ])
      await expect(allowed("file_explorer_request", rest), JSON.stringify(rest)).resolves.toBe(
        false,
      );
  });

  test("refuses git views of a repository that is larger than the project", async () => {
    const commits = () => allowed("checkout.commits.list.request", { cwd: project });
    await expect(commits()).resolves.toBe(true);
    mkdirSync(path.join(home, ".git"));
    await expect(commits()).resolves.toBe(false);
    await expect(allowed("file_explorer_request", { cwd: project, path: "src" })).resolves.toBe(
      true,
    );
    mkdirSync(path.join(project, ".git"));
    await expect(commits()).resolves.toBe(true);
  });
});
