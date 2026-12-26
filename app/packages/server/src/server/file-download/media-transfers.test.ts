import { afterEach, expect, test } from "vitest";
import { writeFile } from "node:fs/promises";
import path from "node:path";
import { DownloadTransfers } from "./transfers.js";
import { DownloadTokenStore } from "./token-store.js";
import { getDownloadableFileInfo } from "../file-explorer/service.js";
import { createTempDir, removeTempDir } from "../../test-utils/temp-dir.js";

const dispose: (() => Promise<unknown> | void)[] = [];
afterEach(async () => {
  for (const close of dispose.splice(0).toReversed()) await close();
});
async function fixture(extension = "mp4") {
  const root = await createTempDir("amble-file-media-", { cleanup: "manual" });
  dispose.push(() => removeTempDir(root));
  const bytes = Buffer.alloc(400_000);
  for (let i = 0; i < bytes.length; i++) bytes[i] = i % 251;
  const file = path.join(root, `clip.${extension}`);
  await writeFile(file, bytes);
  const info = await getDownloadableFileInfo({ root, relativePath: `clip.${extension}` });
  const tokens = new DownloadTokenStore({ ttlMs: 60_000 });
  tokens.setIssuerAuthority(() => true);
  const transfers = new DownloadTransfers(tokens, "device");
  dispose.push(() => transfers.dispose());
  const source = {};
  const abort = new AbortController();
  const token = () => tokens.issueToken({ ...info, root, issuerPrincipalId: "device" }).token;
  const request = (command: Parameters<DownloadTransfers["request"]>[0], socket = source) =>
    transfers.request(command, socket, abort.signal);
  const opened = await request({ action: "open", token: token(), media: true });
  return { opened, request, bytes, file, tokens, token, abort };
}
test.each(["mp4", "m4v", "mov", "webm", "ogv"])(
  "%s supports seeking backwards, tail reads and paused keepalive without whole-file download",
  async (extension) => {
    const f = await fixture(extension);
    expect(f.opened.status).toBe("opened");
    if (f.opened.status !== "opened") throw new Error("missing source");
    const id = f.opened.transferId;
    for (const [offset, length] of [
      [399_900, 100],
      [0, 20],
      [120_000, 30],
      [0, 0],
    ]) {
      const result = await f.request({ action: "read", transferId: id, offset, length });
      expect(result.status).toBe("chunk");
      if (result.status === "chunk") {
        expect(Buffer.from(result.data, "base64")).toEqual(
          f.bytes.subarray(offset, offset + length),
        );
        expect(result.sha256).toBeUndefined();
      }
    }
    expect(await f.request({ action: "close", transferId: id })).toEqual({ status: "closed" });
    expect((await f.request({ action: "read", transferId: id, offset: 0, length: 1 })).status).toBe(
      "error",
    );
  },
);
test("media cannot reuse a token, cross a socket or read after revocation", async () => {
  const f = await fixture();
  if (f.opened.status !== "opened") throw new Error("missing source");
  const command = {
    action: "read",
    transferId: f.opened.transferId,
    offset: 0,
    length: 1,
  } as const;
  expect(await f.request(command, {})).toEqual({ status: "error", code: "DOWNLOAD_DENIED" });
  expect((await f.request(command)).status).toBe("chunk");
  f.tokens.revokeForPrincipal("device");
  expect(await f.request(command)).toEqual({ status: "error", code: "DOWNLOAD_DENIED" });
  const token = f.token();
  expect((await f.request({ action: "open", token, media: true })).status).toBe("opened");
  expect(await f.request({ action: "open", token, media: true })).toEqual({
    status: "error",
    code: "DOWNLOAD_DENIED",
  });
});
test("media rejects non-video capabilities, a changed file and invalid offsets", async () => {
  expect((await fixture("txt")).opened).toEqual({ status: "error", code: "DOWNLOAD_DENIED" });
  const f = await fixture();
  if (f.opened.status !== "opened") throw new Error("missing source");
  await writeFile(f.file, Buffer.alloc(10));
  expect(
    await f.request({ action: "read", transferId: f.opened.transferId, offset: 0, length: 1 }),
  ).toEqual({ status: "error", code: "DOWNLOAD_CHANGED" });
  const other = await fixture();
  if (other.opened.status !== "opened") throw new Error("missing source");
  expect(
    await other.request({
      action: "read",
      transferId: other.opened.transferId,
      offset: 400_001,
      length: 1,
    }),
  ).toEqual({ status: "error", code: "DOWNLOAD_DENIED" });
});
