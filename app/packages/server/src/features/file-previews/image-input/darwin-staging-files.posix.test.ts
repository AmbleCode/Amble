import { afterAll, afterEach, beforeAll, describe, expect, test } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { spawnSync } from "node:child_process";
import { DarwinImageStagingFiles } from "./darwin-staging-files.js";
import { InputImageStaging } from "./input-staging.js";

const image = {
  type: "image" as const,
  mimeType: "image/png",
  data: "iVBORw0KGgoAAAANSUhEUgAAAAIAAAACCAYAAABytg0kAAAAGUlEQVR4nAXBAQEAAAjDIKI9ms0niOTQKg9AGAe6dfu8vgAAAABJRU5ErkJggg==",
};

describe.skipIf(process.platform !== "darwin")("real Mac private attachment storage", () => {
  let temporary: string;
  let helper: string;
  const owners = new Set<InputImageStaging>();

  beforeAll(() => {
    temporary = fs.mkdtempSync(path.join(fs.realpathSync(os.tmpdir()), "amble-image-files-"));
    helper = path.join(temporary, "ImageInputFiles");
    const source = fileURLToPath(new URL("./native/macos/ImageInputFiles.c", import.meta.url));
    const built = spawnSync(
      "/usr/bin/xcrun",
      ["clang", "-Wall", "-Wextra", "-Werror", "-O2", source, "-o", helper],
      {
        timeout: 30_000,
        encoding: "utf8",
      },
    );
    expect({ status: built.status, stderr: built.stderr }).toEqual({ status: 0, stderr: "" });
  });

  afterEach(() => {
    for (const owner of owners) owner.dispose();
    owners.clear();
  });

  afterAll(() => {
    if (!temporary || !path.basename(temporary).startsWith("amble-image-files-"))
      throw new Error("Invalid owned fixture directory");
    fs.rmSync(temporary, { recursive: true });
  });

  async function staging() {
    const parent = fs.mkdtempSync(path.join(temporary, "case-"));
    const root = path.join(parent, "inputs");
    const files = new DarwinImageStagingFiles({ rootDirectory: root, helper });
    const owner = new InputImageStaging({ files });
    await owner.initialize();
    owners.add(owner);
    return { owner, files, root, parent };
  }

  test("publishes exact private bytes and isolates identical images in sibling turns", async () => {
    const { owner, root } = await staging();
    const first = owner.open([image]);
    const sibling = owner.open([image]);
    const firstPath = first.materialize(image).path;
    const siblingPath = sibling.materialize(image).path;
    expect(firstPath).not.toBe(siblingPath);
    expect(fs.readFileSync(firstPath)).toEqual(Buffer.from(image.data, "base64"));
    expect(first.materialize(image).path).toBe(firstPath);
    expect(fs.statSync(firstPath).mode & 0o777).toBe(0o600);
    expect(fs.statSync(path.dirname(firstPath)).mode & 0o777).toBe(0o700);
    expect(fs.readdirSync(path.dirname(firstPath))).toEqual([path.basename(firstPath)]);
    first.admit();
    first.dispose();
    expect(fs.existsSync(firstPath)).toBe(false);
    expect(fs.readFileSync(siblingPath)).toEqual(Buffer.from(image.data, "base64"));
    sibling.dispose();
    owner.dispose();
    expect(fs.readdirSync(root)).toEqual([]);
  });

  test("admitted input survives delivery loss but is removed on owner revocation", async () => {
    const { owner } = await staging();
    const delivery = new AbortController();
    const ownership = new AbortController();
    const lease = owner.open([image], {
      signal: delivery.signal,
      ownershipSignal: ownership.signal,
    });
    const input = lease.materialize(image).path;
    lease.admit();
    delivery.abort();
    expect(fs.existsSync(input)).toBe(true);
    ownership.abort();
    expect(fs.existsSync(input)).toBe(false);
    expect(() => lease.materialize(image)).toThrow("IMAGE_ATTACHMENT_VALIDATION_CANCELED");
  });

  test("rejects changed bytes, hard links, and symbolic links without deleting outside files", async () => {
    const { owner, parent } = await staging();
    const lease = owner.open([image]);
    const input = lease.materialize(image).path;
    const original = fs.readFileSync(input);
    fs.writeFileSync(input, "changed");
    expect(() => lease.materialize(image)).toThrow("IMAGE_ATTACHMENT_STAGING_UNAVAILABLE");
    fs.writeFileSync(input, original);
    const outside = path.join(parent, "outside.png");
    fs.linkSync(input, outside);
    expect(() => lease.materialize(image)).toThrow("IMAGE_ATTACHMENT_STAGING_UNAVAILABLE");
    expect(() => lease.dispose()).toThrow("IMAGE_ATTACHMENT_CLEANUP_FAILED");
    expect(fs.readFileSync(outside)).toEqual(original);
    fs.unlinkSync(input);
    fs.symlinkSync(outside, input);
    expect(() => lease.dispose()).toThrow("IMAGE_ATTACHMENT_CLEANUP_FAILED");
    expect(fs.readFileSync(outside)).toEqual(original);
    fs.unlinkSync(input);
    lease.dispose();
  });

  test("never adopts a linked or nonprivate root", async () => {
    const parent = fs.mkdtempSync(path.join(temporary, "unsafe-"));
    const root = path.join(parent, "inputs");
    fs.mkdirSync(root, { mode: 0o755 });
    const unsafe = new DarwinImageStagingFiles({ rootDirectory: root, helper });
    await expect(unsafe.initialize()).rejects.toThrow("IMAGE_ATTACHMENT_STAGING_UNAVAILABLE");
    const link = path.join(parent, "link");
    fs.symlinkSync(root, link);
    await expect(
      new DarwinImageStagingFiles({ rootDirectory: link, helper }).initialize(),
    ).rejects.toThrow("IMAGE_ATTACHMENT_STAGING_UNAVAILABLE");
    expect(fs.readdirSync(root)).toEqual([]);
  });

  test("rejects an added ACL even when mode bits are still private", async () => {
    const { owner } = await staging();
    const lease = owner.open([image]);
    const input = lease.materialize(image).path;
    const grant = spawnSync("/bin/chmod", ["+a", "everyone allow read", input], {
      encoding: "utf8",
    });
    expect(grant.status).toBe(0);
    expect(fs.statSync(input).mode & 0o777).toBe(0o600);
    expect(() => lease.materialize(image)).toThrow("IMAGE_ATTACHMENT_STAGING_UNAVAILABLE");
    expect(() => lease.dispose()).toThrow("IMAGE_ATTACHMENT_CLEANUP_FAILED");
    const restore = spawnSync("/bin/chmod", ["-N", input], { encoding: "utf8" });
    expect(restore.status).toBe(0);
    lease.dispose();
  });

  test("recovers an exited owner while preserving a live sibling", async () => {
    const { owner, root } = await staging();
    const live = owner.open([image]).materialize(image).path;
    const orphan = "owner-" + "a".repeat(32);
    const request = "request-" + "b".repeat(32);
    const filename = "c".repeat(64) + ".png";
    const script = `
      const {spawnSync} = require('node:child_process');
      const [helper, root, owner, request, filename] = process.argv.slice(1);
      for (const [operation, tail, input] of [
        ['initialize', [], undefined], ['create-request', [request], undefined],
        ['publish', [request, filename], Buffer.from('synthetic incomplete turn')]
      ]) {
        const result = spawnSync(helper, [operation, root, owner, String(process.pid), ...tail], {input});
        if (result.status !== 0) process.exit(2);
      }
    `;
    const child = spawnSync(
      process.execPath,
      ["-e", script, helper, root, orphan, request, filename],
      {
        timeout: 10_000,
        env: {},
      },
    );
    expect(child.status).toBe(0);
    expect(fs.existsSync(path.join(root, orphan, request, filename))).toBe(true);
    const recovered = new DarwinImageStagingFiles({ rootDirectory: root, helper });
    await recovered.initialize();
    expect(fs.existsSync(path.join(root, orphan))).toBe(false);
    expect(fs.readFileSync(live)).toEqual(Buffer.from(image.data, "base64"));
    recovered.dispose();
  });

  test("a helper lost after initialization never exposes its filesystem error", async () => {
    const { owner } = await staging();
    fs.renameSync(helper, helper + ".held");
    try {
      const lease = owner.open([image]);
      expect(() => lease.materialize(image)).toThrow("IMAGE_ATTACHMENT_STAGING_UNAVAILABLE");
      try {
        lease.materialize(image);
      } catch (error) {
        expect(String(error)).not.toContain(temporary);
        expect(String(error)).not.toContain("ENOENT");
      }
      lease.dispose();
    } finally {
      fs.renameSync(helper + ".held", helper);
    }
  });

  test("denies a malformed published owner record and recovers unpublished partial records", async () => {
    const { root } = await staging();
    const published = fs.readdirSync(root)[0]!;
    const record = path.join(root, published, "owner.txt");
    const original = fs.readFileSync(record);
    fs.writeFileSync(record, Buffer.concat([original, Buffer.from("\nextra")]));
    const recovered = new DarwinImageStagingFiles({ rootDirectory: root, helper });
    await expect(recovered.initialize()).rejects.toThrow("IMAGE_ATTACHMENT_STAGING_UNAVAILABLE");
    expect(fs.readFileSync(record)).toEqual(Buffer.concat([original, Buffer.from("\nextra")]));
    fs.writeFileSync(record, original);
    const pending = path.join(root, "preparing-" + "d".repeat(32));
    fs.mkdirSync(pending, { mode: 0o700 });
    fs.writeFileSync(path.join(pending, "owner.txt"), "partial", { mode: 0o600 });
    await recovered.initialize();
    expect(fs.existsSync(pending)).toBe(false);
    recovered.dispose();
  });

  test("never overwrites an already published file and removes incomplete writes with its request", async () => {
    const { owner, root } = await staging();
    const lease = owner.open([image]);
    const input = lease.materialize(image).path;
    const request = path.basename(path.dirname(input));
    const ownerName = path.basename(path.dirname(path.dirname(input)));
    const collision = spawnSync(
      helper,
      ["publish", root, ownerName, String(process.pid), request, path.basename(input)],
      {
        input: Buffer.from("must not replace original"),
        timeout: 10_000,
        env: {},
      },
    );
    expect(collision.status).toBe(2);
    expect(fs.readFileSync(input)).toEqual(Buffer.from(image.data, "base64"));
    expect(fs.existsSync(input + ".part")).toBe(true);
    lease.dispose();
    expect(fs.existsSync(path.dirname(input))).toBe(false);
  });

  test("treats a reused PID with a different start time as an abandoned owner", async () => {
    const parent = fs.mkdtempSync(path.join(temporary, "reused-"));
    const root = path.join(parent, "inputs");
    const first = new DarwinImageStagingFiles({ rootDirectory: root, helper });
    await first.initialize();
    const name = fs.readdirSync(root)[0]!;
    const record = path.join(root, name, "owner.txt");
    const fields = fs.readFileSync(record, "utf8").split("\n");
    fields[2] = "1";
    fs.writeFileSync(record, fields.join("\n"));
    const recovered = new DarwinImageStagingFiles({ rootDirectory: root, helper });
    await recovered.initialize();
    expect(fs.existsSync(path.join(root, name))).toBe(false);
    recovered.dispose();
    expect(fs.readdirSync(root)).toEqual([]);
  });
});
