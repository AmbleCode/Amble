import { createClientChannel, createDaemonChannel, type Transport } from "@getpaseo/relay/e2ee";
import { generateKeyPair, exportPublicKey } from "@getpaseo/relay";
import { FileDownloadCommandSchema } from "@getpaseo/protocol/file-download";
import { afterEach, expect, test, vi } from "vitest";
import { readFile, readdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { createHash } from "node:crypto";
import { DownloadTransfers } from "./transfers.js";
import { DownloadTokenStore } from "./token-store.js";
import { getDownloadableFileInfo } from "../file-explorer/service.js";
import { DOWNLOAD_CHUNK_BYTES } from "@getpaseo/protocol/file-download";
import { transferDownload } from "../../../../app/src/features/file-previews/file-downloads/transfer.js";
import { DownloadSaves } from "../../../../desktop/src/features/file-previews/file-downloads/saves.js";
import { createTempDir, removeTempDir } from "../../test-utils/temp-dir.js";

const cleanups: (() => Promise<unknown>)[] = [];
afterEach(async () => {
  for (const cleanup of cleanups.splice(0).toReversed()) await cleanup();
  vi.useRealTimers();
});
async function fixture(size = DOWNLOAD_CHUNK_BYTES * 3 + 19) {
  const root = await createTempDir("amble-download-", { cleanup: "manual" });
  cleanups.push(() => removeTempDir(root));
  const bytes = Buffer.alloc(size);
  for (let i = 0; i < size; i++) bytes[i] = i % 251;
  await writeFile(path.join(root, "generated.zip"), bytes);
  const info = await getDownloadableFileInfo({ root, relativePath: "generated.zip" });
  let authorized = true;
  const store = new DownloadTokenStore({ ttlMs: 60_000 });
  store.setIssuerAuthority(() => authorized);
  const transfers = new DownloadTransfers(store, "device");
  cleanups.push(async () => transfers.dispose());
  const source = {};
  const controller = new AbortController();
  const issue = () => store.issueToken({ ...info, root, issuerPrincipalId: "device" }).token;
  const request = (command: Parameters<DownloadTransfers["request"]>[0]) =>
    transfers.request(command, source, controller.signal);
  const open = async () => {
    const result = await request({ action: "open", token: issue() });
    expect(result.status).toBe("opened");
    if (result.status !== "opened") throw new Error("open failed");
    return result.transferId;
  };
  return {
    root,
    bytes,
    info,
    store,
    transfers,
    source,
    controller,
    issue,
    request,
    open,
    revoke: () => {
      authorized = false;
      store.revokeForPrincipal("device");
    },
  };
}

test.each([0, DOWNLOAD_CHUNK_BYTES * 3 + 19])(
  "streams %i bytes to a verified durable desktop save",
  async (size) => {
    const f = await fixture(size);
    const destination = path.join(f.root, "received.zip");
    const saves = new DownloadSaves(async () => destination);
    cleanups.push(() => saves.close());
    const id = (await saves.prepare(1, "generated.zip"))!;
    const progress: number[] = [];
    await transferDownload({
      client: { supportsFileDownloads: () => true, fileDownload: f.request },
      token: f.issue(),
      signal: f.controller.signal,
      prepare: async () => ({
        write: (b, o) => saves.write(1, id, o, b),
        finish: (n, h) => saves.finish(1, id, n, h),
        abort: () => saves.cancel(1, id),
      }),
      progress: (n) => progress.push(n),
    });
    expect(await readFile(destination)).toEqual(f.bytes);
    expect(
      createHash("sha256")
        .update(await readFile(destination))
        .digest("hex"),
    ).toBe(createHash("sha256").update(f.bytes).digest("hex"));
    expect(saves.status(1, id)).toMatchObject({ status: "complete", bytes: size });
    expect(progress.at(-1)).toBe(size);
    expect((await readdir(f.root)).some((n) => n.endsWith(".partial"))).toBe(false);
  },
);

test("single-use tokens cannot be replayed, used by another principal, or redeemed after expiry", async () => {
  const f = await fixture();
  const token = f.issue();
  expect((await f.request({ action: "open", token })).status).toBe("opened");
  expect(await f.request({ action: "open", token })).toEqual({
    status: "error",
    code: "DOWNLOAD_DENIED",
  });
  const foreign = new DownloadTransfers(f.store, "different-device");
  expect(
    await foreign.request({ action: "open", token: f.issue() }, {}, new AbortController().signal),
  ).toEqual({ status: "error", code: "DOWNLOAD_DENIED" });
  vi.useFakeTimers();
  const expired = f.issue();
  vi.advanceTimersByTime(60_001);
  expect(await f.request({ action: "open", token: expired })).toEqual({
    status: "error",
    code: "DOWNLOAD_DENIED",
  });
});

test.each(["revocation", "disconnect", "close", "idle"])(
  "%s retires a transfer and denies further reads",
  async (kind) => {
    const f = await fixture();
    if (kind === "idle") vi.useFakeTimers();
    const transferId = await f.open();
    expect((await f.request({ action: "read", transferId, offset: 0 })).status).toBe("chunk");
    if (kind === "revocation") f.revoke();
    if (kind === "disconnect") f.controller.abort();
    if (kind === "close") await f.request({ action: "close", transferId });
    if (kind === "idle") vi.advanceTimersByTime(60_001);
    expect(await f.request({ action: "read", transferId, offset: DOWNLOAD_CHUNK_BYTES })).toEqual({
      status: "error",
      code: "DOWNLOAD_DENIED",
    });
  },
);

test("another socket cannot read or cancel a transfer", async () => {
  const f = await fixture();
  const transferId = await f.open();
  for (const command of [
    { action: "read" as const, transferId, offset: 0 },
    { action: "close" as const, transferId },
  ])
    expect(await f.transfers.request(command, {}, f.controller.signal)).toEqual({
      status: "error",
      code: "DOWNLOAD_DENIED",
    });
  expect((await f.request({ action: "read", transferId, offset: 0 })).status).toBe("chunk");
});

test("file changes and out-of-order reads cannot produce completion", async () => {
  const f = await fixture();
  const transferId = await f.open();
  await writeFile(path.join(f.root, "generated.zip"), "changed");
  expect(await f.request({ action: "read", transferId, offset: 0 })).toEqual({
    status: "error",
    code: "DOWNLOAD_CHANGED",
  });
  const g = await fixture();
  expect(await g.request({ action: "read", transferId: await g.open(), offset: 12 })).toEqual({
    status: "error",
    code: "DOWNLOAD_DENIED",
  });
});

test("the workspace gateway denies traversal and a swapped file before transfer", async () => {
  const f = await fixture();
  await expect(
    getDownloadableFileInfo({ root: f.root, relativePath: "../outside.zip" }),
  ).rejects.toThrow();
  const token = f.issue();
  await writeFile(path.join(f.root, "generated.zip"), "replacement");
  expect(await f.request({ action: "open", token })).toEqual({
    status: "error",
    code: "DOWNLOAD_CHANGED",
  });
});

test("the transfer limit rejects extra opens without evicting an active save", async () => {
  const f = await fixture();
  const first = await f.open();
  await f.open();
  await f.open();
  await f.open();
  expect(await f.request({ action: "open", token: f.issue() })).toEqual({
    status: "error",
    code: "DOWNLOAD_LIMIT",
  });
  expect((await f.request({ action: "read", transferId: first, offset: 0 })).status).toBe("chunk");
});

test("encrypted relay channels carry an 8 MiB download with no direct endpoint", async () => {
  const f = await fixture(8 * 1024 * 1024 + 71);
  const key = generateKeyPair();
  const clientTransport: Transport = {
    send: () => {},
    close: () => {},
    onmessage: null,
    onclose: null,
    onerror: null,
  };
  const hostTransport: Transport = { ...clientTransport };
  let wireBytes = 0;
  clientTransport.send = (data) => {
    queueMicrotask(() => hostTransport.onmessage?.({ data, isBinary: typeof data !== "string" }));
  };
  hostTransport.send = (data) => {
    wireBytes += typeof data === "string" ? data.length : data.byteLength;
    queueMicrotask(() => clientTransport.onmessage?.({ data, isBinary: typeof data !== "string" }));
  };
  let receive: (result: unknown) => void = () => {};
  const hostPromise = createDaemonChannel(hostTransport, key, {
    onmessage: async (data) => {
      const command = FileDownloadCommandSchema.parse(JSON.parse(data as string));
      const result = await f.request(command);
      await (await hostPromise).send(JSON.stringify(result));
    },
  });
  const client = await createClientChannel(clientTransport, exportPublicKey(key.publicKey), {
    onmessage: (data) => receive(JSON.parse(data as string)),
  });
  const host = await hostPromise;
  cleanups.push(async () => {
    client.close();
    host.close();
  });
  await vi.waitFor(() => expect(client.isOpen()).toBe(true));
  const destination = path.join(f.root, "relay-received.zip");
  const saves = new DownloadSaves(async () => destination);
  cleanups.push(() => saves.close());
  const id = (await saves.prepare(1, "relay-received.zip"))!;
  await transferDownload({
    client: {
      supportsFileDownloads: () => true,
      fileDownload: (command) =>
        new Promise((resolve, reject) => {
          receive = resolve;
          void client.send(JSON.stringify(command)).catch(reject);
        }),
    },
    token: f.issue(),
    signal: f.controller.signal,
    prepare: async () => ({
      write: (b, o) => saves.write(1, id, o, b),
      finish: (n, h) => saves.finish(1, id, n, h),
      abort: () => saves.cancel(1, id),
    }),
    progress: () => {},
  });
  expect((await readFile(destination)).equals(f.bytes)).toBe(true);
  expect(
    createHash("sha256")
      .update(await readFile(destination))
      .digest("hex"),
  ).toBe(createHash("sha256").update(f.bytes).digest("hex"));
  expect(wireBytes).toBeGreaterThan(f.bytes.length);
}, 30_000);
