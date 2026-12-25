import { expect, test, vi } from "vitest";
import {
  createAccountPreviewRestore,
  createChannelAccountPreviewTransport,
  runAccountPreviewRestore,
  type AccountPreviewRestoreDependencies,
} from "./account-preview-restore";
import type { PreviewOffer } from "@amble/protocol/client-preview";

const offer: PreviewOffer = {
  serverId: "host-a",
  daemonPublicKeyB64: "key",
  relayEndpoint: "relay.invalid:443",
  relayUseTls: true,
};
const APP_A = "11111111-1111-4111-8111-111111111111";
const APP_B = "22222222-2222-4222-8222-222222222222";

function connection(serverId: string, connectionId: string) {
  return {
    connectionId,
    credential: `credential-${connectionId}`,
    offer: { ...offer, serverId },
  };
}

test("a signed-out device restores nothing and reports the auth code", async () => {
  const transport = { associate: vi.fn(), restore: vi.fn() };
  const run = await runAccountPreviewRestore({
    savedConnections: async () => [connection("host-a", "one")],
    getAccessToken: async () => null,
    transport,
    storeGrants: vi.fn(),
  });
  expect(run).toMatchObject({ code: "ACCOUNT_AUTH_REQUIRED", grants: [], associated: [] });
  expect(transport.associate).not.toHaveBeenCalled();
});

test("with no saved connections nothing is attempted", async () => {
  const transport = { associate: vi.fn(), restore: vi.fn() };
  const run = await runAccountPreviewRestore({
    savedConnections: async () => [],
    getAccessToken: async () => "token",
    transport,
    storeGrants: vi.fn(),
  });
  expect(run).toMatchObject({ code: null, grants: [], associated: [] });
  expect(transport.associate).not.toHaveBeenCalled();
});

test("associates each grant and restores host-issued app credentials once per host", async () => {
  const storeGrants = vi.fn(async () => undefined);
  const transport = {
    associate: vi.fn(async () => ({ appId: APP_A })),
    restore: vi.fn(async () => [
      {
        appId: APP_A,
        target: { workspaceId: "workspace", scriptName: "app" },
        credential: "grant",
      },
    ]),
  };
  const run = await runAccountPreviewRestore({
    savedConnections: async () => [connection("host-a", "one"), connection("host-a", "two")],
    getAccessToken: async () => "token",
    transport,
    storeGrants,
  });
  expect(transport.associate).toHaveBeenCalledTimes(2);
  expect(transport.restore).toHaveBeenCalledTimes(1);
  expect(transport.restore).toHaveBeenCalledWith({ offer, accessToken: "token" });
  expect(run.associated).toEqual(["one", "two"]);
  expect(storeGrants).toHaveBeenCalledWith(
    [
      {
        serverId: "host-a",
        appId: APP_A,
        target: { workspaceId: "workspace", scriptName: "app" },
        credential: "grant",
      },
    ],
    ["host-a"],
  );
  expect(run).toMatchObject({ code: null, failures: [] });
  expect(run.restoredHosts).toEqual(["host-a"]);
});

test("one host's refusal never clears another host and stays bounded", async () => {
  const storeGrants = vi.fn(async () => undefined);
  const transport = {
    associate: vi.fn(async (input: { offer: PreviewOffer }) => {
      if (input.offer.serverId === "host-b") throw new Error("PREVIEW_ACCESS_DENIED");
      return { appId: APP_A };
    }),
    restore: vi.fn(async (input: { offer: PreviewOffer }) => {
      if (input.offer.serverId === "host-b") throw new Error("ACCOUNT_ACCESS_DENIED");
      return [{ appId: APP_A, target: { workspaceId: "w", scriptName: "s" }, credential: "grant" }];
    }),
  };
  const run = await runAccountPreviewRestore({
    savedConnections: async () => [connection("host-a", "one"), connection("host-b", "two")],
    getAccessToken: async () => "token",
    transport,
    storeGrants,
  });
  expect(run.associated).toEqual(["one"]);
  expect(run.grants).toHaveLength(1);
  expect(run.restoredHosts).toEqual(["host-a"]);
  expect(run.failures).toEqual([
    { serverId: "host-b", code: "PREVIEW_ACCESS_DENIED" },
    { serverId: "host-b", code: "ACCOUNT_ACCESS_DENIED" },
  ]);
  expect(storeGrants).toHaveBeenCalledTimes(1);
});

test("empty successful restore reconciles that host; offline hosts are excluded", async () => {
  const storeGrants = vi.fn(async () => undefined);
  const run = await runAccountPreviewRestore({
    savedConnections: async () => [
      connection("host-a", "manual-a"),
      connection("host-b", "manual-b"),
    ],
    getAccessToken: async () => "token",
    transport: {
      associate: vi.fn(async () => ({ appId: APP_A })),
      restore: vi.fn(async ({ offer: hostOffer }: { offer: PreviewOffer }) => {
        if (hostOffer.serverId === "host-b") throw new Error("PREVIEW_CONNECTION_FAILED");
        return [];
      }),
    },
    storeGrants,
  });
  expect(run.restoredHosts).toEqual(["host-a"]);
  expect(storeGrants).toHaveBeenCalledWith([], ["host-a"]);
  expect(run.failures).toEqual([{ serverId: "host-b", code: "PREVIEW_CONNECTION_FAILED" }]);
});

test("a scoped reconnect contacts only its authenticated host", async () => {
  const restore = vi.fn(async () => []);
  const run = await runAccountPreviewRestore(
    {
      savedConnections: async () => [
        connection("host-a", "manual-a"),
        connection("host-b", "manual-b"),
      ],
      getAccessToken: async () => "token",
      transport: { associate: vi.fn(async () => ({ appId: APP_A })), restore },
      storeGrants: vi.fn(),
    },
    "host-b",
  );
  expect(restore).toHaveBeenCalledOnce();
  expect(restore).toHaveBeenCalledWith({
    offer: { ...offer, serverId: "host-b" },
    accessToken: "token",
  });
  expect(run.restoredHosts).toEqual(["host-b"]);
});

test("an unbounded transport failure is reduced to a diagnostic code", async () => {
  const transport = {
    associate: vi.fn(async () => {
      throw new Error("socket said: upstream refused");
    }),
    restore: vi.fn(),
  };
  const run = await runAccountPreviewRestore({
    savedConnections: async () => [connection("host-a", "one")],
    getAccessToken: async () => "token",
    transport,
    storeGrants: vi.fn(),
  });
  expect(run.failures[0]).toEqual({ serverId: "host-a", code: "DEVICE_RESTORE_FAILED" });
});

test("the transport issues the account envelopes with the shared identity operations", async () => {
  const seen: { operation: string; authority: string; input: unknown; expectLinked?: boolean }[] =
    [];
  const channel = { close: vi.fn() };
  const port = {
    open: vi.fn(async () => channel),
    exchange: vi.fn(async () => undefined),
  };
  const proven = vi.fn(
    async (
      host: string,
      operation: string,
      authority: string,
      input: Record<string, unknown>,
      open: () => Promise<typeof channel>,
      exchange: (_channel: typeof channel, value: unknown) => Promise<unknown>,
      options?: { expectLinked?: boolean },
    ) => {
      seen.push({
        operation,
        authority,
        input: { host, ...input },
        expectLinked: options?.expectLinked,
      });
      await open();
      if (input.type === "amble.preview.associate")
        return { type: "amble.preview.associated", appId: APP_A };
      return {
        type: "amble.preview.restored",
        grants: [
          {
            appId: APP_B,
            target: { workspaceId: "workspace", scriptName: "app" },
            credential: "issued",
          },
        ],
      };
    },
  );
  const transport = createChannelAccountPreviewTransport(port, proven);
  await expect(
    transport.associate({ offer, credential: "original", accessToken: "token" }),
  ).resolves.toEqual({ appId: APP_A });
  await expect(transport.restore({ offer, accessToken: "token" })).resolves.toEqual([
    { appId: APP_B, target: { workspaceId: "workspace", scriptName: "app" }, credential: "issued" },
  ]);
  expect(seen[0]).toEqual({
    operation: "preview.link",
    authority: "original",
    expectLinked: false,
    input: {
      host: "host-a",
      type: "amble.preview.associate",
      credential: "original",
      accessToken: "token",
    },
  });
  expect(seen[1]).toEqual({
    operation: "preview.enroll",
    authority: "token",
    expectLinked: undefined,
    input: { host: "host-a", type: "amble.preview.restore", accessToken: "token" },
  });
  expect(port.open).toHaveBeenCalledTimes(2);
});

test("a host envelope of the wrong shape is refused", async () => {
  const channel = { close: vi.fn() };
  const port = { open: vi.fn(async () => channel), exchange: vi.fn() };
  const proven = vi.fn(async () => ({ type: "amble.preview.associated", appId: "not-a-uuid" }));
  const transport = createChannelAccountPreviewTransport(port, proven);
  await expect(
    transport.associate({ offer, credential: "original", accessToken: "token" }),
  ).rejects.toThrow();
});

test("a reconnect during a run coalesces into one follow-up run", async () => {
  let resolveFirst!: () => void;
  const first = new Promise<void>((resolve) => {
    resolveFirst = resolve;
  });
  let calls = 0;
  const deps: AccountPreviewRestoreDependencies = {
    savedConnections: async () => [],
    getAccessToken: async () => "token",
    transport: {
      associate: vi.fn(),
      restore: vi.fn(),
    },
    storeGrants: vi.fn(),
  };
  const hold = { value: true };
  const controller = createAccountPreviewRestore({
    ...deps,
    savedConnections: async () => {
      calls += 1;
      if (calls === 1 && hold.value) await first;
      return [];
    },
  });
  const one = controller.sync();
  const two = controller.sync();
  expect(two).toBe(one);
  resolveFirst();
  await one;
  await vi.waitFor(() => expect(calls).toBe(2));
  controller.close();
  await expect(controller.sync()).resolves.toBeNull();
});
