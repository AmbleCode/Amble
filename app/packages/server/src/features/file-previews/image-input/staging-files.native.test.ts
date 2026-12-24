import sharp from "sharp";
import { afterEach, describe, expect, test, vi } from "vitest";
import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import { spawn, spawnSync, type ChildProcess } from "node:child_process";
import { once } from "node:events";
import { randomUUID } from "node:crypto";
import { deflateSync } from "node:zlib";
import { InputImageStaging } from "./input-staging.js";
import { WindowsImageStagingFiles } from "./staging-files.js";
import { pngCrc } from "./preflight.js";

const enabled =
  process.platform === "win32" &&
  process.arch === "x64" &&
  process.env.AMBLE_TEST_IMAGE_STAGING_NATIVE === "1";
const helper = path.resolve(
  "dist/server/features/file-previews/image-input/native/windows/ImageInputFiles.exe",
);
const directories = new Set<string>();
const owners = new Set<InputImageStaging>();
const children = new Set<ChildProcess>();

afterEach(async () => {
  vi.restoreAllMocks();
  for (const child of children) {
    if (child.exitCode === null) {
      const exited = once(child, "exit");
      child.stdin?.end();
      await exited;
    }
  }
  children.clear();
  for (const owner of owners) owner.dispose();
  owners.clear();
  for (const directory of directories) {
    const relative = path.relative(os.tmpdir(), directory);
    if (!relative || relative.startsWith("..") || path.isAbsolute(relative))
      throw new Error("Fixture cleanup target escaped temporary workspace");
    fs.rmSync(directory, { recursive: true, force: true });
  }
  directories.clear();
});

function fixtureRoot() {
  const temporary = fs.mkdtempSync(path.join(os.tmpdir(), "amble-image-staging-test-"));
  directories.add(temporary);
  return path.join(temporary, "inputs");
}

function png(red: number) {
  const chunk = (type: string, data: Buffer) => {
    const chunkBytes = Buffer.concat([Buffer.alloc(4), Buffer.from(type), data, Buffer.alloc(4)]);
    chunkBytes.writeUInt32BE(data.length);
    chunkBytes.writeUInt32BE(pngCrc(chunkBytes.subarray(4, -4)), chunkBytes.length - 4);
    return chunkBytes;
  };
  const header = Buffer.alloc(13);
  header.writeUInt32BE(1);
  header.writeUInt32BE(1, 4);
  header[8] = 8;
  header[9] = 6;
  return {
    type: "image" as const,
    mimeType: "image/png",
    data: Buffer.concat([
      Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
      chunk("IHDR", header),
      chunk("IDAT", deflateSync(Buffer.from([0, red, 0, 0, 255]))),
      chunk("IEND", Buffer.alloc(0)),
    ]).toString("base64"),
  };
}

async function staging(rootDirectory = fixtureRoot()) {
  const owner = new InputImageStaging({ rootDirectory });
  owners.add(owner);
  await owner.initialize();
  return { owner, rootDirectory };
}

function powershell(script: string, fixture: string): unknown {
  const result = spawnSync(
    path.join(process.env.SystemRoot!, "System32/WindowsPowerShell/v1.0/powershell.exe"),
    ["-NoProfile", "-NonInteractive", "-Command", script],
    {
      windowsHide: true,
      encoding: "utf8",
      timeout: 10_000,
      maxBuffer: 16384,
      env: { SystemRoot: process.env.SystemRoot, AMBLE_TEST_ACL_PATH: fixture },
    },
  );
  if (result.status !== 0) throw new Error("Fixture ACL probe failed");
  return JSON.parse(result.stdout);
}

describe.skipIf(!enabled)("real Windows private image staging", () => {
  test("publishes exact bytes in private directories and deletes only the completed request", async () => {
    const { owner, rootDirectory } = await staging();
    const first = owner.open([png(1)]);
    const sibling = owner.open([png(1)]);
    const imagePath = first.materialize(png(1)).path;
    const siblingPath = sibling.materialize(png(1)).path;
    expect(fs.readFileSync(imagePath)).toEqual(Buffer.from(png(1).data, "base64"));
    expect(path.basename(imagePath)).toMatch(/^[a-f0-9]{64}\.png$/);
    expect(siblingPath).not.toBe(imagePath);
    const acl = powershell(
      [
        "$user=[System.Security.Principal.WindowsIdentity]::GetCurrent().User.Value",
        "$paths=@($env:AMBLE_TEST_ACL_PATH,(Split-Path -Parent $env:AMBLE_TEST_ACL_PATH),(Split-Path -Parent (Split-Path -Parent $env:AMBLE_TEST_ACL_PATH)))",
        "$results=@(foreach($path in $paths){$a=Get-Acl -LiteralPath $path; [pscustomobject]@{protected=$a.AreAccessRulesProtected; otherReaders=@($a.Access | Where-Object { $_.IdentityReference.Translate([System.Security.Principal.SecurityIdentifier]).Value -notin @($user,'S-1-5-18') }).Count}})",
        "ConvertTo-Json -Compress -InputObject $results",
      ].join(";"),
      imagePath,
    ) as Array<{ protected: boolean; otherReaders: number }>;
    expect(acl.map((value) => value.otherReaders)).toEqual([0, 0, 0]);
    expect(acl.slice(1).every((value) => value.protected)).toBe(true);
    expect(fs.readdirSync(path.dirname(imagePath))).toHaveLength(1);
    first.admit();
    first.dispose();
    expect(fs.existsSync(imagePath)).toBe(false);
    expect(fs.readFileSync(siblingPath)).toEqual(Buffer.from(png(1).data, "base64"));
    sibling.dispose();
    owner.dispose();
    expect(fs.readdirSync(rootDirectory)).toEqual([]);
  });

  test("the native helper accepts staged GIF and WebP names", async () => {
    const { owner, rootDirectory } = await staging();
    const pixel = () => sharp({ create: { width: 3, height: 2, channels: 3, background: "red" } });
    const images = [
      {
        type: "image" as const,
        mimeType: "image/gif",
        data: (await pixel().gif().toBuffer()).toString("base64"),
      },
      {
        type: "image" as const,
        mimeType: "image/webp",
        data: (await pixel().webp().toBuffer()).toString("base64"),
      },
    ];
    const lease = owner.open(images);
    const names = images.map((image) => path.basename(lease.materialize(image).path));
    expect(names[0]).toMatch(/^[a-f0-9]{64}\.gif$/);
    expect(names[1]).toMatch(/^[a-f0-9]{64}\.webp$/);
    // Disposal re-verifies every entry through the helper, which refuses unknown names.
    lease.admit();
    lease.dispose();
    owner.dispose();
    expect(fs.readdirSync(rootDirectory)).toEqual([]);
  });

  test("a partial write failure exposes no final path and request cleanup removes every part", async () => {
    const { owner, rootDirectory } = await staging();
    const lease = owner.open([png(1), png(2)]);
    const first = lease.materialize(png(1)).path;
    vi.spyOn(fs, "renameSync").mockImplementationOnce(() => {
      throw new Error("private disk error");
    });
    expect(() => lease.materialize(png(2))).toThrow("IMAGE_ATTACHMENT_STAGING_UNAVAILABLE");
    expect(fs.readdirSync(path.dirname(first))).toEqual(
      expect.arrayContaining([expect.stringMatching(/\.part$/)]),
    );
    lease.dispose();
    expect(fs.existsSync(first)).toBe(false);
    owner.dispose();
    expect(fs.readdirSync(rootDirectory)).toEqual([]);
  });

  test("delivery loss after admission preserves files; session revocation then removes them", async () => {
    const { owner } = await staging();
    const delivery = new AbortController();
    const ownership = new AbortController();
    const lease = owner.open([png(1)], {
      signal: delivery.signal,
      ownershipSignal: ownership.signal,
    });
    const imagePath = lease.materialize(png(1)).path;
    lease.admit();
    delivery.abort();
    expect(fs.existsSync(imagePath)).toBe(true);
    ownership.abort();
    expect(fs.existsSync(imagePath)).toBe(false);
    expect(() => lease.materialize(png(1))).toThrow("IMAGE_ATTACHMENT_VALIDATION_CANCELED");
  });

  test("a changed file or a linked input denies reuse without touching the outside target", async () => {
    const { owner, rootDirectory } = await staging();
    const lease = owner.open([png(1)]);
    const imagePath = lease.materialize(png(1)).path;
    fs.writeFileSync(imagePath, Buffer.from("changed"));
    expect(() => lease.materialize(png(1))).toThrow("IMAGE_ATTACHMENT_STAGING_UNAVAILABLE");
    fs.unlinkSync(imagePath);
    const outside = path.join(path.dirname(rootDirectory), "outside.png");
    fs.writeFileSync(outside, "outside fixture");
    fs.symlinkSync(outside, imagePath, "file");
    expect(() => lease.materialize(png(1))).toThrow("IMAGE_ATTACHMENT_STAGING_UNAVAILABLE");
    expect(() => lease.dispose()).toThrow("IMAGE_ATTACHMENT_CLEANUP_FAILED");
    expect(fs.readFileSync(outside, "utf8")).toBe("outside fixture");
    fs.unlinkSync(imagePath);
    lease.dispose();
  });

  test("startup rejects a linked root and never adopts an unprotected existing directory", async () => {
    const root = fixtureRoot();
    fs.mkdirSync(root);
    const unsafe = new WindowsImageStagingFiles({ rootDirectory: root });
    await expect(unsafe.initialize()).rejects.toThrow("IMAGE_ATTACHMENT_STAGING_UNAVAILABLE");
    const link = path.join(path.dirname(root), "link");
    fs.symlinkSync(root, link, "junction");
    const linked = new WindowsImageStagingFiles({ rootDirectory: link });
    await expect(linked.initialize()).rejects.toThrow("IMAGE_ATTACHMENT_STAGING_UNAVAILABLE");
    expect(fs.readdirSync(root)).toEqual([]);
    fs.unlinkSync(link);
  });

  test("startup recovers a dead exact-process owner and preserves a live sibling owner", async () => {
    const rootDirectory = fixtureRoot();
    const childOwner = `owner-${randomUUID().replaceAll("-", "")}`;
    const childRequest = `request-${randomUUID().replaceAll("-", "")}`;
    const childScript = `
      const fs = require('node:fs');
      const path = require('node:path');
      const {spawnSync} = require('node:child_process');
      const [helper, root, owner, request] = process.argv.slice(1);
      for (const operation of ['initialize', 'create-request']) {
        const result = spawnSync(helper, [operation, root, owner, String(process.pid), ...(operation === 'create-request' ? [request] : [])], {windowsHide:true});
        if (result.status !== 0) process.exit(2);
      }
      fs.writeFileSync(path.join(root, owner, request, 'a'.repeat(64)+'.png.part'), 'interrupted fixture');
      process.stdout.write('READY\\n');
      process.stdin.resume();
      process.stdin.on('end', () => process.exit(0));
    `;
    const child = spawn(
      process.execPath,
      ["-e", childScript, helper, rootDirectory, childOwner, childRequest],
      {
        windowsHide: true,
        stdio: ["pipe", "pipe", "pipe"],
        env: { SystemRoot: process.env.SystemRoot },
      },
    );
    children.add(child);
    const ready = await once(child.stdout!, "data");
    expect(String(ready[0])).toBe("READY\n");
    const first = await staging(rootDirectory);
    expect(fs.existsSync(path.join(rootDirectory, childOwner, childRequest))).toBe(true);
    const live = first.owner.open([png(1)]);
    const livePath = live.materialize(png(1)).path;
    const exited = once(child, "exit");
    child.stdin!.end();
    await exited;
    const second = await staging(rootDirectory);
    expect(fs.existsSync(path.join(rootDirectory, childOwner))).toBe(false);
    expect(fs.readFileSync(livePath)).toEqual(Buffer.from(png(1).data, "base64"));
    second.owner.dispose();
    first.owner.dispose();
  }, 15_000);

  test("a malformed ownership record blocks recovery and preserves its files", async () => {
    const { owner, rootDirectory } = await staging();
    const lease = owner.open([png(1)]);
    const imagePath = lease.materialize(png(1)).path;
    const record = path.join(path.dirname(path.dirname(imagePath)), "owner.txt");
    const original = fs.readFileSync(record);
    fs.writeFileSync(record, "not an ownership record");
    const next = new WindowsImageStagingFiles({ rootDirectory });
    await expect(next.initialize()).rejects.toThrow("IMAGE_ATTACHMENT_STAGING_UNAVAILABLE");
    expect(fs.existsSync(imagePath)).toBe(true);
    fs.writeFileSync(record, original);
    owner.dispose();
  });
});
