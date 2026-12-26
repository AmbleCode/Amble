import { readdir, symlink, writeFile, mkdir } from "node:fs/promises";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { FileBotsPetsStore } from "./file-store.js";
import { BotsPetsError, BotsPetsService } from "./service.js";
import { decodeBase64, readSheetSize } from "./sheet.js";
import { createTempDir, removeTempDir } from "../../../../test-utils/temp-dir.js";

const OWNER = { actor: "owner", current: () => true };

/** A header-only PNG: enough for the size check, which reads the header and never decodes. */
function png(width: number, height: number, padding = 64): Buffer {
  const head = Buffer.alloc(33);
  Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]).copy(head, 0);
  head.writeUInt32BE(13, 8);
  head.write("IHDR", 12, "latin1");
  head.writeUInt32BE(width, 16);
  head.writeUInt32BE(height, 20);
  return Buffer.concat([head, Buffer.alloc(padding, 7)]);
}

/** A lossless-WebP header (VP8L) for the given size. */
function webp(width: number, height: number): Buffer {
  const out = Buffer.alloc(40);
  out.write("RIFF", 0, "latin1");
  out.writeUInt32LE(32, 4);
  out.write("WEBPVP8L", 8, "latin1");
  out.writeUInt32LE(20, 16);
  out[20] = 0x2f;
  out.writeUInt32LE((width - 1) | ((height - 1) << 14), 21);
  return out;
}

function putRequest(id: string, sheet: Buffer, overrides: Record<string, unknown> = {}) {
  return {
    action: "put",
    id,
    name: "Mine",
    mime: "image/png",
    width: 1536,
    height: 1872,
    createdAt: 1,
    data: sheet.toString("base64"),
    ...overrides,
  };
}

let root: string;
let service: BotsPetsService;
beforeEach(async () => {
  root = await createTempDir("pets-", { cleanup: "manual" });
  service = new BotsPetsService(new FileBotsPetsStore(path.join(root, "pets")));
});
afterEach(async () => {
  await removeTempDir(root);
});

describe("sheet header reading", () => {
  it("reads PNG and WebP sizes and rejects other bytes", () => {
    expect(readSheetSize(png(1536, 1872), "image/png")).toEqual({ width: 1536, height: 1872 });
    expect(readSheetSize(webp(1536, 1872), "image/webp")).toEqual({ width: 1536, height: 1872 });
    expect(readSheetSize(Buffer.from("not an image at all, just text........"), "image/png")).toBe(
      null,
    );
    expect(readSheetSize(png(1536, 1872), "image/webp")).toBe(null);
  });
  it("accepts canonical base64 only", () => {
    expect(decodeBase64("AAAA")?.length).toBe(3);
    expect(decodeBase64("AAA")).toBe(null);
    expect(decodeBase64("AA AA")).toBe(null);
    expect(decodeBase64("data:image/png;base64,AAAA")).toBe(null);
  });
});

describe("authority", () => {
  it.each([
    ["no access", null],
    ["a viewer", { actor: "viewer", current: () => true }],
    ["a revoked owner", { actor: "owner", current: () => false }],
  ])("denies %s before looking at the payload", async (_label, access) => {
    await expect(service.execute(access, { not: "a request" })).rejects.toMatchObject({
      code: "BOT_PETS_DENIED",
    });
    expect(await readdir(root)).toEqual([]);
  });
  it("denies an aborted request", async () => {
    const controller = new AbortController();
    controller.abort();
    await expect(
      service.execute(OWNER, { action: "list" }, controller.signal),
    ).rejects.toMatchObject({
      code: "BOT_PETS_DENIED",
    });
  });
  it("stops publishing when authority is lost mid-request", async () => {
    let live = true;
    const access = { actor: "owner", current: () => live };
    const store = new FileBotsPetsStore(path.join(root, "pets"));
    const racing = new BotsPetsService({
      list: () => store.list(),
      read: (id) => store.read(id),
      remove: (id) => store.remove(id),
      write: async (pet, bytes, assertCurrent) => {
        live = false;
        await store.write(pet, bytes, assertCurrent);
      },
    });
    await expect(racing.execute(access, putRequest("a1", png(1536, 1872)))).rejects.toMatchObject({
      code: "BOT_PETS_DENIED",
    });
    expect(await store.list()).toEqual([]);
  });
});

describe("change notice", () => {
  it("fires after a save and a removal, not after a refused request, and stops when unsubscribed", async () => {
    const changed = vi.fn();
    const stop = service.onChange(changed);
    await service.execute(OWNER, putRequest("jett", png(1536, 1872)));
    expect(changed).toHaveBeenCalledTimes(1);
    await expect(
      service.execute(OWNER, putRequest("bad", png(10, 10), { width: 10, height: 10 })),
    ).rejects.toBeInstanceOf(BotsPetsError);
    await expect(
      service.execute({ actor: "viewer", current: () => true }, { action: "remove", id: "jett" }),
    ).rejects.toBeInstanceOf(BotsPetsError);
    expect(changed).toHaveBeenCalledTimes(1);
    await service.execute(OWNER, { action: "remove", id: "jett" });
    expect(changed).toHaveBeenCalledTimes(2);
    stop();
    await service.execute(OWNER, putRequest("jett", png(1536, 1872)));
    expect(changed).toHaveBeenCalledTimes(2);
  });
});

describe("the library", () => {
  it("stores, lists, returns and removes a sheet", async () => {
    const sheet = png(1536, 1872);
    const saved = await service.execute(OWNER, putRequest("pet-1", sheet));
    expect(saved).toMatchObject({ type: "saved", pet: { id: "pet-1", bytes: sheet.length } });
    const list = await service.execute(OWNER, { action: "list" });
    expect(list).toMatchObject({ type: "list", pets: [{ id: "pet-1", name: "Mine" }] });
    const got = await service.execute(OWNER, { action: "get", id: "pet-1" });
    expect(got.type === "pet" && Buffer.from(got.data, "base64").equals(sheet)).toBe(true);
    expect(await service.execute(OWNER, { action: "remove", id: "pet-1" })).toEqual({
      type: "removed",
      id: "pet-1",
    });
    await expect(service.execute(OWNER, { action: "get", id: "pet-1" })).rejects.toMatchObject({
      code: "BOT_PETS_NOT_FOUND",
    });
  });
  it("accepts a WebP sheet and the second supported grid", async () => {
    await service.execute(
      OWNER,
      putRequest("w", webp(1728, 1664), { mime: "image/webp", width: 1728, height: 1664 }),
    );
    expect(await service.execute(OWNER, { action: "list" })).toMatchObject({
      pets: [{ mime: "image/webp" }],
    });
  });
  it("changes the revision when a sheet is replaced and drops the old file", async () => {
    const first = await service.execute(OWNER, putRequest("p", png(1536, 1872, 10)));
    const second = await service.execute(OWNER, putRequest("p", png(1536, 1872, 20)));
    expect(first.type === "saved" && second.type === "saved" && first.pet.revision).not.toBe(
      second.type === "saved" && second.pet.revision,
    );
    expect(await readdir(path.join(root, "pets", "p"))).toEqual(["pet.json", "sheet.png"]);
  });
  it.each([
    ["bytes that are not a PNG", putRequest("p", Buffer.from("x".repeat(80)))],
    [
      "a declared size that does not match the header",
      putRequest("p", png(1536, 1872), { width: 1600 }),
    ],
    [
      "an image that is not laid out as a sheet",
      putRequest("p", png(500, 500), { width: 500, height: 500 }),
    ],
    ["a WebP claimed for a PNG", putRequest("p", png(1536, 1872), { mime: "image/webp" })],
    ["malformed base64", putRequest("p", png(1536, 1872), { data: "not base64!" })],
    ["an id that climbs out of the library", putRequest("../escape", png(1536, 1872))],
    ["an id with a separator", putRequest("a/b", png(1536, 1872))],
    ["an unknown field", putRequest("p", png(1536, 1872), { path: "/etc/passwd" })],
  ])("refuses %s without writing", async (_label, request) => {
    await expect(service.execute(OWNER, request)).rejects.toMatchObject({
      code: "BOT_PETS_INVALID",
    });
    expect(await readdir(root)).toEqual([]);
  });
  it("refuses a sheet over the size limit", async () => {
    const big = png(1536, 1872, 4 * 1024 * 1024);
    await expect(service.execute(OWNER, putRequest("p", big))).rejects.toMatchObject({
      code: expect.stringMatching(/BOT_PETS_(LIMIT|INVALID)/),
    });
    expect(await readdir(root)).toEqual([]);
  });
  it("caps the number of pets but still lets an existing one be replaced", async () => {
    for (let i = 0; i < 40; i += 1)
      await service.execute(OWNER, putRequest(`p${i}`, png(1536, 1872)));
    await expect(
      service.execute(OWNER, putRequest("extra", png(1536, 1872))),
    ).rejects.toMatchObject({
      code: "BOT_PETS_LIMIT",
    });
    await expect(
      service.execute(OWNER, putRequest("p3", png(1536, 1872, 9))),
    ).resolves.toMatchObject({
      type: "saved",
    });
  });
  it("never serves a sheet that no longer matches its recorded revision", async () => {
    const sheet = png(1536, 1872);
    await service.execute(OWNER, putRequest("p", sheet));
    const tampered = Buffer.from(sheet);
    tampered[tampered.length - 1] = 9;
    await writeFile(path.join(root, "pets", "p", "sheet.png"), tampered);
    await expect(service.execute(OWNER, { action: "get", id: "p" })).rejects.toMatchObject({
      code: "BOT_PETS_UNAVAILABLE",
    });
  });
  it("skips a pet whose record is damaged and does not follow links", async () => {
    await service.execute(OWNER, putRequest("good", png(1536, 1872)));
    await mkdir(path.join(root, "pets", "broken"));
    await writeFile(path.join(root, "pets", "broken", "pet.json"), "{not json");
    const outside = path.join(root, "outside");
    await mkdir(outside);
    await symlink(outside, path.join(root, "pets", "linked")).catch(() => undefined);
    const list = await service.execute(OWNER, { action: "list" });
    expect(list.type === "list" && list.pets.map((pet) => pet.id)).toEqual(["good"]);
    await expect(service.execute(OWNER, { action: "get", id: "linked" })).rejects.toBeInstanceOf(
      BotsPetsError,
    );
  });
});
