import { expect, test, vi } from "vitest";
import { createBlockedAppSenders } from "./blocked-senders";
import { protectAppStreamClient } from "./stream-safety";
import type { AppStreamClient } from "./browser-channel";

function fixture() {
  let value: string | null = null;
  const blocks = createBlockedAppSenders({
    getItem: async () => value,
    setItem: async (_key, next) => {
      value = next;
    },
  });
  const close = vi.fn(async () => undefined);
  const frame = vi.fn(async () => new Uint8Array([1]));
  const raw = {
    connections: () => [
      { connectionId: "a", label: "App", serverId: "host:a", daemonPublicKeyB64: "key-a" },
      {
        connectionId: "renamed",
        label: "App",
        serverId: "host:a:new",
        daemonPublicKeyB64: "key-a",
      },
      { connectionId: "b", label: "Other", serverId: "host:b", daemonPublicKeyB64: "key-b" },
    ],
    open: vi.fn(async () => ({
      close,
      sendSignal: frame,
      sendInput: frame,
      onSignal: () => () => {},
    })),
    openRendered: vi.fn(async () => ({ close, frame, input: frame, width: 1, height: 1 })),
    openBuildDownloads: vi.fn(async () => ({
      close,
      read: frame,
      files: [],
      releaseId: "release",
    })),
    openNative: vi.fn(async () => ({
      close,
      capture: frame,
      input: frame,
      binding: {},
      viewport: {},
      relayed: true,
    })),
    enroll: vi.fn(async () => ({ connectionId: "a", label: "App" })),
    enrollTeam: vi.fn(async () => []),
    refreshLinks: vi.fn(async () => ({ refreshed: 0, failed: 0 })),
  };
  const client = protectAppStreamClient(raw as unknown as AppStreamClient, blocks);
  return { client, raw, blocks, close, frame };
}

test.each(["open", "openRendered", "openNative", "openBuildDownloads"] as const)(
  "%s denies a blocked sender before opening its transport, including renamed hosts",
  async (method) => {
    const { client, raw } = fixture();
    await client.setSenderBlocked!({ connectionId: "a", blocked: true });
    await expect(client[method]("renamed", new AbortController().signal)).rejects.toThrow(
      "PREVIEW_ACCESS_DENIED",
    );
    expect(raw[method]).not.toHaveBeenCalled();
  },
);

test("an active rendered session and pending frame retire on a block; other senders remain usable", async () => {
  const { client, raw, close } = fixture();
  const first = await client.openRendered("a");
  const other = await client.openRendered("b");
  let finish!: (data: Uint8Array) => void;
  (await raw.openRendered.mock.results[0].value).frame.mockImplementationOnce(
    () =>
      new Promise((resolve) => {
        finish = resolve;
      }),
  );
  const frame = first.frame();
  await vi.waitFor(() => expect(finish).toBeTypeOf("function"));
  await client.setSenderBlocked!({ connectionId: "a", blocked: true });
  finish(new Uint8Array([2]));
  await expect(frame).rejects.toThrow("PREVIEW_ACCESS_DENIED");
  expect(close).toHaveBeenCalled();
  await expect(other.frame()).resolves.toEqual(new Uint8Array([1]));
  await other.close();
});

test("a late open after block then unblock is closed before admission", async () => {
  const { client, raw, close } = fixture();
  let finish!: (session: Awaited<ReturnType<typeof raw.open>>) => void;
  raw.open.mockImplementationOnce(
    () =>
      new Promise((resolve) => {
        finish = resolve;
      }),
  );
  const opening = client.open("a");
  await vi.waitFor(() => expect(finish).toBeTypeOf("function"));
  await client.setSenderBlocked!({ connectionId: "a", blocked: true });
  await client.setSenderBlocked!({ connectionId: "renamed", blocked: false });
  finish({ close, sendSignal: vi.fn(), sendInput: vi.fn(), onSignal: () => () => {} });
  await expect(opening).rejects.toThrow("PREVIEW_ACCESS_DENIED");
  expect(close).toHaveBeenCalled();
  expect(await client.senderSafety!("a")).toMatchObject({ blocked: false });
});

test("a block from another local consumer closes hosted downloads and denies further bytes", async () => {
  const { client, blocks, close, frame } = fixture();
  const download = await client.openBuildDownloads("a");
  await blocks.block({ serverId: "new-host-id", daemonPublicKeyB64: "key-a", label: "App" });
  await vi.waitFor(() => expect(close).toHaveBeenCalled());
  await expect(download.read("file", 0, 1)).rejects.toThrow("PREVIEW_ACCESS_DENIED");
  expect(frame).not.toHaveBeenCalled();
});

test("failed rollback of a late blocked hosted open remains available for explicit close retry", async () => {
  const { client, raw, close } = fixture();
  let finish!: (session: Awaited<ReturnType<typeof raw.openRendered>>) => void;
  raw.openRendered.mockImplementationOnce(
    () =>
      new Promise((resolve) => {
        finish = resolve;
      }),
  );
  const opening = client.openRendered("a");
  await vi.waitFor(() => expect(finish).toBeTypeOf("function"));
  await client.setSenderBlocked!({ connectionId: "a", blocked: true });
  close.mockRejectedValueOnce(new Error("raw transport failure"));
  finish({ close, frame: vi.fn(), input: vi.fn(), width: 1, height: 1 });
  await expect(opening).rejects.toThrow("PREVIEW_STOP_FAILED");
  await client.setSenderBlocked!({ connectionId: "a", blocked: true });
  expect(close).toHaveBeenCalledTimes(2);
});
