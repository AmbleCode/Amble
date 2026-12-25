import { constants } from "node:fs";
import { mkdir, open, rename, symlink, writeFile } from "node:fs/promises";
import path from "node:path";
import { Writable } from "node:stream";
import { afterEach, expect, test } from "vitest";
import {
  getDownloadableFileInfo,
  openDownloadFile,
  downloadFileRevision,
} from "../../../server/file-explorer/service.js";
import { DownloadTokenStore } from "../../../server/file-download/token-store.js";
import { createFileDownloadHandler } from "./index.js";
import { formatAttachmentContentDisposition } from "../../../server/file-download/content-disposition.js";
import { createTempDir, removeTempDir } from "../../../test-utils/temp-dir.js";

const flags =
  process.platform === "win32" ? constants.O_RDONLY : constants.O_RDONLY | constants.O_NOFOLLOW;
const roots: string[] = [];
const handlerErrors: unknown[] = [];
afterEach(async () => {
  for (const root of roots.splice(0)) await removeTempDir(root);
  const errors = handlerErrors.splice(0);
  // Gateway denials can be logged, but a missing extraction dependency must not
  // masquerade as the handler's opaque 404 and make a denial regression pass.
  for (const error of errors) {
    expect(error).not.toBeInstanceOf(ReferenceError);
    expect(error).not.toBeInstanceOf(TypeError);
    expect(error).not.toBeInstanceOf(SyntaxError);
  }
});

class Response extends Writable {
  statusCode = 200;
  headersSent = false;
  headers: Record<string, unknown> = {};
  chunks: Buffer[] = [];
  onChunk?: () => void;
  _write(chunk: Buffer, _encoding: string, done: () => void) {
    this.headersSent = true;
    this.chunks.push(Buffer.from(chunk));
    done();
    this.onChunk?.();
  }
  status(code: number) {
    this.statusCode = code;
    return this;
  }
  json(value: unknown) {
    this.end(JSON.stringify(value));
    return this;
  }
  setHeader(name: string, value: unknown) {
    this.headers[name] = value;
  }
  body() {
    return Buffer.concat(this.chunks).toString("utf8");
  }
}

function handler(store: DownloadTokenStore, scopedOpen = openDownloadFile) {
  const handle = createFileDownloadHandler({
    downloadTokenStore: store,
    open,
    openFlags: flags,
    openDownloadFile: scopedOpen,
    downloadFileRevision,
    formatAttachmentContentDisposition,
    logger: {
      error({ err }) {
        handlerErrors.push(err);
      },
    },
  });
  return (
    req: { query: { token: string } },
    res: Response,
    reservation: { closed: boolean; responseClosed: Promise<void> },
  ) => handle(req, res as unknown as Parameters<typeof handle>[1], reservation);
}
async function redeem(store: DownloadTokenStore, token: string, scopedOpen = openDownloadFile) {
  const response = new Response();
  await handler(store, scopedOpen)({ query: { token } }, response, {
    closed: false,
    responseClosed: new Promise(() => {}),
  });
  return response;
}
function expectFileDenied(response: Response) {
  expect(response.statusCode).toBe(404);
  expect(response.body()).toBe(JSON.stringify({ error: "File not found" }));
  expect(response.headers["Content-Length"]).toBeUndefined();
  expect(response.headers["Content-Disposition"]).toBeUndefined();
  expect(response.headers["Content-Type"]).toBeUndefined();
}
async function fixture() {
  const root = await createTempDir("paseo-http-download-audit-", { cleanup: "manual" });
  roots.push(root);
  const approved = path.join(root, "approved");
  await mkdir(path.join(approved, "sub"), { recursive: true });
  await writeFile(path.join(approved, "sub", "file.txt"), "APPROVED-FIXTURE-BYTES");
  const info = await getDownloadableFileInfo({ root: approved, relativePath: "sub/file.txt" });
  const store = new DownloadTokenStore({ ttlMs: 60_000 });
  return { root, approved, info, store };
}

test("HTTP redemption denies ancestor junction replacement without reading outside-root bytes", async () => {
  const { root, approved, info, store } = await fixture();
  const token = store.issueToken({ ...info, root: approved });
  const outside = path.join(root, "outside");
  await mkdir(outside);
  await writeFile(path.join(outside, "file.txt"), "OUTSIDE-FIXTURE-BYTES");
  await rename(path.join(approved, "sub"), path.join(approved, "original-sub"));
  await symlink(
    outside,
    path.join(approved, "sub"),
    process.platform === "win32" ? "junction" : "dir",
  );
  const response = await redeem(store, token.token);
  expectFileDenied(response);
  expect((await redeem(store, token.token)).statusCode).toBe(403);
});

test("HTTP redemption binds the original revision even for a same-size replacement", async () => {
  const { approved, info, store } = await fixture();
  const token = store.issueToken({ ...info, root: approved });
  const target = path.join(approved, "sub", "file.txt");
  await rename(target, `${target}.old`);
  await writeFile(target, "REPLACED-FIXTURE-BYTES");
  expectFileDenied(await redeem(store, token.token));
  expect(handlerErrors).toEqual([]);
});

test("HTTP redemption rejects a scoped token whose advertised size differs", async () => {
  const { approved, info, store } = await fixture();
  const token = store.issueToken({ ...info, root: approved, size: info.size + 1 });
  expectFileDenied(await redeem(store, token.token));
  expect(handlerErrors).toEqual([]);
});

test("HTTP redemption denies an in-place same-size edit during the scoped open", async () => {
  const { approved, info, store } = await fixture();
  const token = store.issueToken({ ...info, root: approved });
  const response = await redeem(store, token.token, async (params) => {
    const opened = await openDownloadFile(params);
    await writeFile(path.join(approved, "sub", "file.txt"), "REPLACED-FIXTURE-BYTES");
    return opened;
  });
  expectFileDenied(response);
  expect(handlerErrors).toEqual([]);
});

test("HTTP scoped metadata cannot silently fall back to legacy redemption", async () => {
  const { approved, info, store } = await fixture();
  const token = store.issueToken({ ...info, root: approved, revision: undefined });
  expectFileDenied(await redeem(store, token.token));
  expect(handlerErrors).toEqual([]);
});

test("scoped HTTP downloads and legacy unscoped internal tokens remain one-use", async () => {
  const { approved, info, store } = await fixture();
  for (const input of [
    { ...info, root: approved },
    { ...info, revision: undefined },
  ]) {
    const token = store.issueToken(input);
    const response = await redeem(store, token.token);
    expect(response.statusCode).toBe(200);
    expect(response.body()).toBe("APPROVED-FIXTURE-BYTES");
    expect(response.headers["Content-Length"]).toBe(String(info.size));
    expect(response.headers["Content-Type"]).toBe(info.mimeType);
    expect(response.headers["Content-Disposition"]).toBe(
      formatAttachmentContentDisposition(info.fileName),
    );
    expect(handlerErrors).toEqual([]);
    expect((await redeem(store, token.token)).statusCode).toBe(403);
  }
});

test("live issuer loss at scoped open denies before bytes leave the host", async () => {
  const { approved, info, store } = await fixture();
  let authorized = true;
  store.setIssuerAuthority(() => authorized);
  const token = store.issueToken({ ...info, root: approved, issuerPrincipalId: "device-a" });
  const response = await redeem(store, token.token, async (params) => {
    const opened = await openDownloadFile(params);
    authorized = false;
    return opened;
  });
  expect(response.statusCode).toBe(403);
  expect(response.body()).toBe(JSON.stringify({ error: "Invalid or expired token" }));
  expect(response.headers["Content-Length"]).toBeUndefined();
});

test("issuer revocation during scoped open is latched even if live authority still allows", async () => {
  const { approved, info, store } = await fixture();
  store.setIssuerAuthority(() => true);
  const token = store.issueToken({ ...info, root: approved, issuerPrincipalId: "device-a" });
  const response = await redeem(store, token.token, async (params) => {
    const opened = await openDownloadFile(params);
    store.revokeForPrincipal("device-a");
    return opened;
  });
  expect(response.statusCode).toBe(403);
  expect(response.body()).toBe(JSON.stringify({ error: "Invalid or expired token" }));
});

test("scoped issuer revocation stops an active stream and preserves another issuer", async () => {
  const { approved, store } = await fixture();
  await writeFile(path.join(approved, "sub", "file.txt"), Buffer.alloc(512 * 1024, "a"));
  const info = await getDownloadableFileInfo({ root: approved, relativePath: "sub/file.txt" });
  store.setIssuerAuthority(() => true);
  const token = store.issueToken({ ...info, root: approved, issuerPrincipalId: "device-a" });
  const other = store.issueToken({ ...info, root: approved, issuerPrincipalId: "device-b" });
  const response = new Response();
  response.onChunk = () => store.revokeForPrincipal("device-a");
  await handler(store)({ query: { token: token.token } }, response, {
    closed: false,
    responseClosed: new Promise(() => {}),
  });
  expect(response.destroyed).toBe(true);
  expect(response.statusCode).toBe(200);
  expect(Buffer.concat(response.chunks).length).toBeGreaterThan(0);
  expect(Buffer.concat(response.chunks).length).toBeLessThan(info.size);
  const second = await redeem(store, other.token);
  expect(second.statusCode).toBe(200);
  expect(Buffer.concat(second.chunks)).toHaveLength(info.size);
  expect(handlerErrors).toEqual([]);
});
