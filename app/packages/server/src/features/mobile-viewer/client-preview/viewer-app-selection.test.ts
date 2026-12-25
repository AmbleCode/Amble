import { writeFileSync } from "node:fs";
import path from "node:path";
import { EventEmitter, once } from "node:events";
import { afterEach, expect, test, vi } from "vitest";
import {
  PairingSnapshot,
  closeTestSnapshots,
  enrollTest,
} from "../../pairing/client-identity/testing.js";
import { TIER_LIMITS } from "../../account-billing/entitlements/tier-limits.js";
import { ViewerAppSelection } from "./viewer-app-selection.js";
import { PreviewAccess } from "./access.js";
import { PrivatePreviewHost } from "./host.js";
import { createViewerAppControl } from "./viewer-app-control.js";
import { createTempDirSync, removeTempDirSync } from "../../../test-utils/temp-dir.js";

const homes: string[] = [];
afterEach(() => {
  closeTestSnapshots();
  for (const directory of homes.splice(0)) removeTempDirSync(directory);
});
function home() {
  const value = createTempDirSync("amble-viewer-choice-", { cleanup: "manual" });
  homes.push(value);
  return value;
}
const development = { workspaceId: "notes", scriptName: "web" };
const built = { workspaceId: "notes", scriptName: "amble-local-publish:notes" };
test("the shared selection owner rejects unready, unknown and cross-workspace apps before committing", async () => {
  const root = home();
  const host = new PrivatePreviewHost({
    home: root,
    pairings: new PairingSnapshot(root),
    serverId: "host",
    resolve: () => null,
    launch: async () => {},
    isConfiguredService: async () => true,
  });
  let ready = false;
  const control = createViewerAppControl({
    host,
    targets: async () => [
      { ...development, title: "Notes preview" },
      { ...built, title: "Notes build" },
      { workspaceId: "other", scriptName: "other-app", title: "Other" },
    ],
    available: async (target) => target.scriptName === "web" || ready,
  });
  const select = {
    type: "preview.viewer-app.request",
    operation: "select",
    requestId: "choice",
    ...built,
    expectedScriptName: null,
  } as const;
  try {
    await expect(control.handle(select, async () => {})).rejects.toThrow("PREVIEW_TARGET_DENIED");
    ready = true;
    await expect(
      control.handle({ ...select, scriptName: "other-app" }, async () => {}),
    ).rejects.toThrow("PREVIEW_TARGET_DENIED");
    let permitted = true;
    const slow = createViewerAppControl({
      host,
      targets: async () => {
        permitted = false;
        return [{ ...built, title: "Notes" }];
      },
      available: async () => true,
    });
    await expect(
      slow.handle(select, async () => {
        if (!permitted) throw new Error("PREVIEW_ACCESS_DENIED");
      }),
    ).rejects.toThrow("PREVIEW_ACCESS_DENIED");
    expect(host.viewerApps.get("notes")).toBeUndefined();
    expect((await control.handle(select, async () => {})).selected).toBe(built.scriptName);
    await expect(control.handle({ ...select, scriptName: "web" }, async () => {})).rejects.toThrow(
      "PREVIEW_TARGET_DENIED",
    );
  } finally {
    host.close();
  }
});

test("version metadata is requested explicitly and selection prepares the exact saved build before commit", async () => {
  const root = home();
  const host = new PrivatePreviewHost({
    home: root,
    pairings: new PairingSnapshot(root),
    serverId: "host",
    resolve: () => null,
    launch: async () => {},
    isConfiguredService: async () => true,
  });
  const pinned = { ...built, scriptName: `${built.scriptName}@release` };
  let authorized = true;
  const prepare = vi.fn(async (_target, check) => {
    await check();
    expect(host.viewerApps.get("notes")).toBeUndefined();
  });
  const control = createViewerAppControl({
    host,
    targets: async () => [
      { ...pinned, title: "Notes", buildVersion: { appId: "notes", releaseId: "release" } },
    ],
    available: async () => true,
    prepare,
  });
  const check = async () => {
    if (!authorized) throw new Error("PREVIEW_ACCESS_DENIED");
  };
  const input = {
    ...pinned,
    type: "preview.viewer-app.request",
    requestId: "choice",
    operation: "get",
  } as const;
  try {
    expect((await control.handle(input, check)).targets[0]).not.toHaveProperty("buildVersion");
    expect(
      (await control.handle({ ...input, includeBuildVersions: true }, check)).targets[0]
        ?.buildVersion?.releaseId,
    ).toBe("release");
    prepare.mockImplementationOnce(async () => {
      authorized = false;
    });
    const select = {
      ...input,
      operation: "select",
      expectedScriptName: null,
      includeBuildVersions: true,
    } as const;
    await expect(control.handle(select, check)).rejects.toThrow("PREVIEW_ACCESS_DENIED");
    expect(host.viewerApps.get("notes")).toBeUndefined();
    authorized = true;
    expect((await control.handle(select, check)).selected).toBe(pinned.scriptName);
    expect(prepare).toHaveBeenLastCalledWith(pinned, check);
  } finally {
    await host.close();
  }
});

test("choice persists outside pairing data and rejects stale writes and corrupt storage", () => {
  const root = home();
  const store = new ViewerAppSelection(root);
  expect(store.set(built, null)).toBe(true);
  expect(new ViewerAppSelection(root).get("notes")).toEqual(built);
  expect(() => store.set(development, null)).toThrow("PREVIEW_TARGET_DENIED");
  expect(store.get("notes")).toEqual(built);
  const copy = store.get("notes")!;
  copy.workspaceId = "other";
  expect(store.get("notes")).toEqual(built);
  writeFileSync(path.join(root, "client-preview-viewer-apps.json"), "corrupt");
  expect(() => new ViewerAppSelection(root)).toThrow("PREVIEW_ACCESS_UNAVAILABLE");
});

test("existing, pending and account-restored viewers follow the choice while original revocation and package scope stay exact", () => {
  const root = home();
  const store = new ViewerAppSelection(root);
  const pairings = new PairingSnapshot(root);
  const onRevoke = vi.fn();
  let accountAllowed = true;
  const access = new PreviewAccess(
    pairings,
    onRevoke,
    () => ({ ...TIER_LIMITS.free, pairedDevices: 30 }),
    { stillAuthorized: () => accountAllowed },
    store,
  );
  const original = enrollTest(
    access,
    access.approve(
      "Phone",
      development,
      "attach-only",
      undefined,
      { sourceId: "old-stream", grant: "control" },
      true,
    ),
  );
  const pending = access.approve("Later phone", development, "attach-only");
  const otherTarget = { workspaceId: "other", scriptName: "web" };
  const other = enrollTest(access, access.approve("Other project", otherTarget));
  const restored = access.grantAccountGrants({
    accountId: "account",
    publicKey: "A".repeat(43) + "=",
    apps: [{ appId: "d31ec448-2a54-4b3c-8c70-65199634c001", ...development }],
  })[0]!;
  store.set(built, null);
  expect(access.authenticate(original.credential).target).toEqual(built);
  expect(access.authenticate(original.credential).streamScope).toBeUndefined();
  expect(access.authenticate(original.credential).allowBuildDownloads).toBeUndefined();
  expect(access.allowsBuildDownloads(original.id, built)).toBe(false);
  expect(access.allows(original.id, development)).toBe(false);
  expect(access.allows(original.id, built)).toBe(true);
  expect(access.allowsOriginalGrant(original.id, development)).toBe(true);
  expect(access.authenticate(other.credential).target).toEqual(otherTarget);
  expect(access.authenticate(enrollTest(access, pending).credential).target).toEqual(built);
  expect(access.authenticate(restored.credential).target).toEqual(built);
  expect(pairings.read().previews.find((d) => d.id === original.id)?.target).toEqual(development);
  accountAllowed = false;
  expect(() => access.authenticate(restored.credential)).toThrow("PREVIEW_ACCESS_DENIED");
  access.revoke(original.id);
  expect(() => access.authenticate(original.credential)).toThrow("PREVIEW_ACCESS_DENIED");
  expect(access.allowsOriginalGrant(original.id, development)).toBe(false);
});

test.each([false, true])(
  "a switch during admission signals recovery only while the grant is live (revoked: %s)",
  async (revoked) => {
    const root = home();
    const admission = new EventEmitter();
    const host = new PrivatePreviewHost({
      home: root,
      pairings: new PairingSnapshot(root),
      serverId: "host",
      resolve: () => ({ port: 1234, runtimeId: "web" }),
      launch: async () => {},
      isConfiguredService: async () => {
        const resume = once(admission, "resume");
        admission.emit("started");
        await resume;
        return true;
      },
    });
    const grant = enrollTest(host.access, host.access.approve("Phone", development, "attach-only"));
    const socket = Object.assign(new EventEmitter(), {
      send: async (raw: string) => {
        socket.emit("response", raw);
      },
      close: () => socket.emit("close"),
    });
    const started = once(admission, "started");
    const response = once(socket, "response");
    try {
      host.attachDirect(socket);
      socket.emit(
        "message",
        JSON.stringify({ type: "amble.preview.open", credential: grant.credential }),
      );
      await started;
      host.selectViewerApp(built, null);
      if (revoked) host.access.revoke(grant.id);
      admission.emit("resume");
      const [raw] = await response;
      expect(JSON.parse(raw)).toEqual(
        revoked
          ? { type: "amble.preview.denied", code: "PREVIEW_ACCESS_DENIED" }
          : { type: "amble.preview.source-changed" },
      );
    } finally {
      host.close();
    }
  },
);

test("switch aborts old direct/local leases, signals re-admission and preserves credentials across host restart", async () => {
  const root = home();
  const pairings = new PairingSnapshot(root);
  const dependencies = {
    pairings,
    serverId: "host",
    home: root,
    resolve: (_id: string, target: { scriptName: string }) => ({
      port: 1234,
      runtimeId: target.scriptName,
    }),
    isConfiguredService: async () => true,
    launch: async () => {},
  };
  let host = new PrivatePreviewHost(dependencies);
  const grant = enrollTest(host.access, host.access.approve("Phone", development, "attach-only"));
  const request = async (
    route: "direct" | "local",
    input: unknown,
  ): Promise<Record<string, unknown>> => {
    const socket = Object.assign(new EventEmitter(), {
      send: async (raw: string) => {
        socket.emit("response", raw);
      },
      close: () => socket.emit("close"),
    });
    const response = once(socket, "response");
    if (route === "direct") host.attachDirect(socket);
    else host.attachLocal(socket);
    socket.emit("message", JSON.stringify(input));
    const [raw] = await response;
    socket.close();
    return JSON.parse(raw);
  };
  try {
    const open = { type: "amble.preview.open", credential: grant.credential };
    const direct = await request("direct", open);
    const local = await request("local", open);
    const old = host.sessions.resolve({
      principalId: `direct:${grant.id}`,
      token: direct.token as string,
    }).signal;
    expect(host.selectViewerApp(built, null)).toEqual({ changed: true, viewers: 1 });
    expect(old.aborted).toBe(true);
    for (const [route, lease] of [
      ["direct", direct],
      ["local", local],
    ] as const) {
      expect(
        await request(route, {
          type: "amble.preview.status",
          credential: grant.credential,
          token: lease.token,
        }),
      ).toEqual({ type: "amble.preview.source-changed" });
    }
    const next = await request("direct", open);
    expect(
      host.sessions.resolve({
        principalId: `direct:${grant.id}`,
        token: next.token as string,
        target: built,
      }),
    ).toEqual(expect.objectContaining({ port: 1234 }));
    // A new healthy release under the same moving target also prompts re-admission.
    host.targetChanged(built, true);
    expect(
      await request("direct", {
        type: "amble.preview.status",
        credential: grant.credential,
        token: next.token,
      }),
    ).toEqual({ type: "amble.preview.source-changed" });
    const pinned = { ...built, scriptName: `${built.scriptName}@retained` };
    host.selectViewerApp(pinned, built.scriptName);
    const fixed = await request("direct", open);
    host.targetChanged(built, true);
    expect(
      host.sessions.resolve({
        principalId: `direct:${grant.id}`,
        token: fixed.token as string,
        target: pinned,
      }).signal.aborted,
    ).toBe(false);
    expect(() =>
      host.sessions.resolve({ principalId: `local:${grant.id}`, token: direct.token as string }),
    ).toThrow();
    host.close();
    host = new PrivatePreviewHost(dependencies);
    expect(host.access.authenticate(grant.credential).target).toEqual(pinned);
    expect((await request("direct", open)).token).toBeTruthy();
    host.access.revoke(grant.id);
    expect(await request("direct", open)).toEqual({
      type: "amble.preview.denied",
      code: "PREVIEW_ACCESS_DENIED",
    });
  } finally {
    host.close();
  }
});
