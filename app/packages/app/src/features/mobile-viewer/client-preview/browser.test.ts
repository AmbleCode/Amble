import { expect, test, vi } from "vitest";
import { createBrowserUserBridge } from "./browser";
import { indexedDB } from "fake-indexeddb";
import { verifyClientIdentity, type IdentityContext } from "@getpaseo/relay/e2ee";
vi.stubGlobal("indexedDB", indexedDB);

const offer = {
  serverId: "host",
  daemonPublicKeyB64: "fixture",
  relayEndpoint: "fixture.invalid:443",
  relayUseTls: true,
};
function storage() {
  const values = new Map<string, string>();
  return {
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => {
      values.set(key, value);
    },
    removeItem: (key: string) => {
      values.delete(key);
    },
  };
}

test("a blocked sender receives no automatic browser identity-link request", async () => {
  const saved = storage();
  saved.setItem(
    "amble.browser.tester-connections.v1",
    JSON.stringify([{ connectionId: "blocked", label: "App", credential: "private", offer }]),
  );
  const request = vi.fn();
  const bridge = createBrowserUserBridge(saved, request);
  await bridge.updateSavedPairings!({
    blockedSenders: [{ serverId: "renamed", daemonPublicKeyB64: "fixture" }],
  });
  expect(request).not.toHaveBeenCalled();
});
test("user enrollment survives reload without exposing credentials in public metadata", async () => {
  const saved = storage();
  let challenge: IdentityContext;
  const request = vi.fn(async (body) => {
    if (body.operation === "identity-begin") {
      challenge = { ...body.request, host: "host", challenge: "B".repeat(42) + "A=" };
      return { ticket: "a".repeat(48), challenge };
    }
    if (body.operation === "identity-finish") {
      expect(verifyClientIdentity(challenge, body.input.identity.signature)).toBe(true);
      return { id: "viewer", label: "Test app", credential: "secret" };
    }
    if (body.operation === "identity-cancel") return { cancelled: true };
    return {
      viewerId: "lease",
      url: `http://${"a".repeat(48)}.localhost:1234`,
      partition: "private",
    };
  });
  const bridge = createBrowserUserBridge(saved, request);
  expect(await bridge.enroll({ code: "invite", offer })).toEqual({
    connectionId: "viewer",
    label: "Test app",
  });
  const reloaded = createBrowserUserBridge(saved, request);
  expect(await reloaded.connections()).toEqual([
    {
      connectionId: "viewer",
      label: "Test app",
      appOnly: true,
      serverId: "host",
      daemonPublicKeyB64: "fixture",
    },
  ]);
  await reloaded.open({ connectionId: "viewer", browserId: "browser" });
  expect(request.mock.calls.find((call) => call[0].operation === "open-tester")?.[0]).toEqual({
    operation: "open-tester",
    input: { offer, credential: "secret" },
  });
  await expect(
    reloaded.open({
      connectionId: "viewer",
      browserId: "browser",
      remote: {
        serverId: "host",
        workspaceId: "other",
        scriptName: "preview",
      },
    }),
  ).rejects.toThrow("PREVIEW_ACCESS_DENIED");
  await expect(reloaded.hostState()).rejects.toThrow("PREVIEW_ACCESS_DENIED");
});

test("blocked storage does not consume an invitation", async () => {
  const saved = storage();
  saved.setItem = () => {
    throw new Error("blocked");
  };
  const request = vi.fn();
  await expect(
    createBrowserUserBridge(saved, request).enroll({ code: "invite", offer }),
  ).rejects.toThrow("PREVIEW_SECURE_STORAGE_UNAVAILABLE");
  expect(request).not.toHaveBeenCalled();
});

test("icon lookup keeps identity proof, validates display-only metadata, and preserves old-host fallback", async () => {
  const saved = storage();
  let challenge: IdentityContext;
  let reply: unknown = { linked: true, appIcon: { mimeType: "image/png", data: "iVBORw0KGgo=" } };
  const request = vi.fn(async (body) => {
    if (body.operation === "identity-begin") {
      challenge = { ...body.request, host: "host", challenge: "B".repeat(42) + "A=" };
      return { ticket: "a".repeat(48), challenge };
    }
    if (body.operation === "identity-finish") {
      expect(verifyClientIdentity(challenge, body.input.identity.signature)).toBe(true);
      if (body.input.type === "lyre.preview.enroll")
        return { id: "viewer", label: "Test app", credential: "secret" };
      expect(body.input.includeAppIcon).toBe(true);
      return reply;
    }
    return { cancelled: true };
  });
  const bridge = createBrowserUserBridge(saved, request);
  await bridge.enroll({ code: "invite", offer });
  expect(await bridge.appIcon!({ connectionId: "viewer" })).toEqual({
    mimeType: "image/png",
    data: "iVBORw0KGgo=",
  });
  reply = { linked: true, appIcon: { mimeType: "image/svg+xml", data: "PHN2Zy8+" } };
  await expect(bridge.appIcon!({ connectionId: "viewer" })).rejects.toThrow();
  reply = { linked: true };
  await expect(bridge.appIcon!({ connectionId: "viewer" })).rejects.toThrow();
  expect(await bridge.connections()).toEqual([
    {
      connectionId: "viewer",
      label: "Test app",
      appOnly: true,
      serverId: "host",
      daemonPublicKeyB64: "fixture",
    },
  ]);
  request.mockClear();
  await expect(bridge.appIcon!({ connectionId: "other-project" })).rejects.toThrow(
    "PREVIEW_ACCESS_DENIED",
  );
  expect(request).not.toHaveBeenCalled();
});

test("connections saved before the User rename retain app-only access", async () => {
  const saved = storage();
  saved.setItem(
    "amble.browser.tester-connections.v1",
    JSON.stringify([
      { connectionId: "existing-app", label: "Existing app", credential: "secret", offer },
    ]),
  );
  const request = vi.fn(async () => ({
    viewerId: "lease",
    url: `http://${"a".repeat(48)}.localhost:1234`,
    partition: "private",
  }));
  const bridge = createBrowserUserBridge(saved, request);
  expect(await bridge.connections()).toEqual([
    {
      connectionId: "existing-app",
      label: "Existing app",
      appOnly: true,
      serverId: "host",
      daemonPublicKeyB64: "fixture",
    },
  ]);
  await bridge.open({ connectionId: "existing-app", browserId: "browser" });
  expect(request).toHaveBeenCalledWith({
    operation: "open-tester",
    input: { offer, credential: "secret" },
  });
  await expect(
    bridge.approve({ label: "Other user", workspaceId: "other", scriptName: "dev" }),
  ).rejects.toThrow("PREVIEW_ACCESS_DENIED");
  expect(request).toHaveBeenCalledTimes(1);
});

test("Forget removes one manual app, closes only its viewer and preserves sibling/account records", async () => {
  const saved = storage();
  const key = "amble.browser.tester-connections.v1";
  const records = ["manual", "sibling", "account:app"].map((connectionId) => ({
    connectionId,
    label: connectionId,
    credential: connectionId,
    offer,
  }));
  saved.setItem(key, JSON.stringify(records));
  let count = 0;
  const request = vi.fn(async (input) =>
    input.operation === "open-tester"
      ? {
          viewerId: `viewer-${++count}`,
          url: `http://${"a".repeat(48)}.localhost:1234`,
          partition: "private",
        }
      : undefined,
  );
  const bridge = createBrowserUserBridge(saved, request, undefined, undefined, undefined);
  await bridge.open({ connectionId: "manual", browserId: "one" });
  await bridge.open({ connectionId: "sibling", browserId: "two" });
  await bridge.forgetConnection!("manual");
  expect(JSON.parse(saved.getItem(key)!)).toEqual(records.slice(1));
  expect(request.mock.calls.filter(([input]) => input.operation === "close")).toEqual([
    [{ operation: "close", viewerId: "viewer-1" }],
  ]);
  expect(await bridge.connections()).toEqual([
    {
      connectionId: "sibling",
      label: "sibling",
      appOnly: true,
      serverId: "host",
      daemonPublicKeyB64: "fixture",
    },
    {
      connectionId: "account:app",
      label: "account:app",
      serverId: "host",
      daemonPublicKeyB64: "fixture",
    },
  ]);
  for (const id of ["account:app", "absent", ""])
    await expect(bridge.forgetConnection!(id)).rejects.toThrow("PREVIEW_ACCESS_DENIED");
  expect(JSON.parse(saved.getItem(key)!)).toEqual(records.slice(1));
  await expect(bridge.open({ connectionId: "manual", browserId: "three" })).rejects.toThrow(
    "PREVIEW_ACCESS_DENIED",
  );
});

test("Forget storage failure preserves saved bytes and active viewer", async () => {
  const saved = storage(),
    key = "amble.browser.tester-connections.v1";
  const original = JSON.stringify([
    { connectionId: "manual", label: "App", credential: "private", offer },
  ]);
  saved.setItem(key, original);
  const request = vi.fn(async (_input: unknown) => ({
    viewerId: "open",
    url: `http://${"a".repeat(48)}.localhost:1234`,
    partition: "private",
  }));
  const bridge = createBrowserUserBridge(saved, request);
  await bridge.open({ connectionId: "manual", browserId: "one" });
  saved.setItem = () => {
    throw new Error("storage failed with private text");
  };
  await expect(bridge.forgetConnection!("manual")).rejects.toThrow(
    "PREVIEW_CREDENTIALS_UNAVAILABLE",
  );
  expect(saved.getItem(key)).toBe(original);
  expect(request).not.toHaveBeenCalledWith({ operation: "close", viewerId: "open" });
  expect(request).toHaveBeenCalledTimes(1);
});

test("Forget fences a pending open without closing another app", async () => {
  const saved = storage(),
    key = "amble.browser.tester-connections.v1";
  saved.setItem(
    key,
    JSON.stringify([{ connectionId: "manual", label: "App", credential: "private", offer }]),
  );
  let release!: (result: unknown) => void;
  const request = vi.fn(async (input) =>
    input.operation === "open-tester"
      ? new Promise((resolve) => {
          release = resolve;
        })
      : undefined,
  );
  const bridge = createBrowserUserBridge(saved, request);
  const pending = bridge.open({ connectionId: "manual", browserId: "one" });
  const rejected = expect(pending).rejects.toThrow("PREVIEW_VIEWER_CLOSED");
  await bridge.forgetConnection!("manual");
  release({
    viewerId: "late",
    url: `http://${"a".repeat(48)}.localhost:1234`,
    partition: "private",
  });
  await rejected;
  expect(request).toHaveBeenCalledWith({ operation: "close", viewerId: "late" });
  expect(await bridge.connections()).toEqual([]);
});
