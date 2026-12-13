import { expect, test, vi } from "vitest";
import { androidCommandLineToolsManifest } from "./android-tool-manifests.js";
import {
  createAndroidManagedSetup,
  createSystemAndroidManagedSetup,
  extractAndroidManagedArchive,
  validateAndroidManagedArchive,
  validateAndroidManagedExtraction,
} from "./android-managed-setup.js";
import {
  mkdtemp,
  mkdir,
  open,
  readFile,
  readdir,
  rm,
  symlink,
  writeFile,
  type FileHandle,
} from "node:fs/promises";
import os from "node:os";
import path from "node:path";

const manifest = androidCommandLineToolsManifest({ platform: "win32", architecture: "x64" })!;
function makeSetup(
  overrides: Partial<{
    acceptance: Record<string, unknown>;
    staged: string;
    managedRoot: string;
    installationRoot: string;
  }> = {},
) {
  const acceptance = {
    value: overrides.acceptance,
    read: vi.fn(async () => acceptance.value as never),
    write: vi.fn(async (value) => {
      acceptance.value = value;
    }),
  };
  const operations = {
    download: vi.fn(),
    createTempFile: vi.fn(),
    install: vi.fn(async () => undefined),
    host: { platform: "win32" as const, architecture: "x64" as const },
  };
  const filesystem = {
    realpath: vi.fn(async (candidate: string) => candidate),
    readFile: vi.fn(async () => ""),
    exists: vi.fn(async () => false),
  };
  // Artifact host metadata is injected; storage paths use this process's filesystem.
  const managedRoot = path.join(os.tmpdir(), "amble-managed-setup-fixture");
  const setup = createAndroidManagedSetup({
    managedRoot: overrides.managedRoot ?? managedRoot,
    installationRoot:
      overrides.installationRoot ?? path.join(managedRoot, "cmdline-tools", "15859902"),
    host: operations.host,
    acceptance,
    filesystem,
    operations,
  });
  return { setup, acceptance, operations, filesystem };
}

test.each([
  { managedRoot: "relative-managed-root" },
  { installationRoot: path.join(os.tmpdir(), "amble-outside-managed-setup-fixture") },
  { managedRoot: `${path.join(os.tmpdir(), "amble-managed-setup-fixture")}\0extra` },
])("rejects invalid fixture storage roots before constructing setup: %j", (roots) => {
  expect(() => makeSetup(roots)).toThrowError("ANDROID_SETUP_PATH_DENIED");
});

test("system setup exposes reviewed JDK and all selected SDK offers on supported hosts", async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), "amble-managed-production-offers-"));
  try {
    for (const host of [
      { platform: "win32" as const, architecture: "x64" as const },
      { platform: "darwin" as const, architecture: "x64" as const },
      { platform: "darwin" as const, architecture: "arm64" as const },
    ]) {
      const setup = createSystemAndroidManagedSetup({
        managedRoot: path.join(root, `${host.platform}-${host.architecture}`),
        host,
      });
      expect(await setup.inspectJdk?.()).toMatchObject({
        state: "missing",
        offer: {
          version: "17.0.20.1+1",
          sourceUrl: expect.stringContaining("github.com/adoptium/"),
        },
      });
      const packages = await setup.inspectSdkPackages?.();
      expect(packages).toHaveLength(10);
      expect(packages?.every((item) => item.state === "missing" && !!item.offer)).toBe(true);
    }
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test("requires explicit persisted acceptance before any download", async () => {
  const { setup, operations } = makeSetup();
  await expect(setup.inspect()).resolves.toMatchObject({
    status: "license-required",
    manifest: { id: manifest.id },
  });
  await expect(setup.install(new AbortController().signal)).rejects.toMatchObject({
    code: "ANDROID_SETUP_LICENSE_REQUIRED",
  });
  expect(operations.download).not.toHaveBeenCalled();
});

test("persists an exact acceptance bound to the pinned manifest", async () => {
  const { setup, acceptance } = makeSetup();
  await setup.recordAcceptance({
    artifactId: manifest.id,
    version: manifest.version,
    sourceUrl: manifest.sourceUrl,
    sha256: manifest.sha256,
    licenseTextDigest: manifest.licenseTextDigest,
    accepted: true,
  });
  expect(acceptance.write).toHaveBeenCalledWith({
    artifactId: manifest.id,
    version: manifest.version,
    sourceUrl: manifest.sourceUrl,
    sha256: manifest.sha256,
    licenseTextDigest: manifest.licenseTextDigest,
    accepted: true,
  });
});

test("rejects an unmanaged storage root before downloading", async () => {
  const { setup, acceptance, operations, filesystem } = makeSetup({
    acceptance: {
      artifactId: manifest.id,
      version: manifest.version,
      sourceUrl: manifest.sourceUrl,
      sha256: manifest.sha256,
      licenseTextDigest: manifest.licenseTextDigest,
      accepted: true,
    },
  });
  filesystem.realpath.mockResolvedValue(null);
  await expect(setup.install(new AbortController().signal)).rejects.toMatchObject({
    code: "ANDROID_SETUP_PATH_DENIED",
  });
  expect(operations.download).not.toHaveBeenCalled();
  expect(acceptance.read).toHaveBeenCalled();
});

test("rejects symlink entries in an extracted archive tree", async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), "amble-managed-tools-"));
  try {
    await mkdir(path.join(root, "cmdline-tools"), { recursive: true });
    await writeFile(path.join(root, "cmdline-tools", "source.properties"), "Pkg.Revision=15");
    await symlink(path.join(root, ".."), path.join(root, "cmdline-tools", "escape"));
    await expect(validateAndroidManagedExtraction(root)).rejects.toMatchObject({
      code: "ANDROID_SETUP_PATH_DENIED",
    });
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

function zipWithName(name: string, externalAttributes = 0, flags = 0): Buffer {
  const filename = Buffer.from(name);
  const data = Buffer.from("x");
  const local = Buffer.alloc(30 + filename.length + data.length);
  local.writeUInt32LE(0x04034b50, 0);
  local.writeUInt16LE(20, 4);
  local.writeUInt16LE(flags, 6);
  local.writeUInt16LE(0, 8);
  local.writeUInt32LE(0, 14);
  local.writeUInt32LE(1, 18);
  local.writeUInt32LE(1, 22);
  local.writeUInt16LE(filename.length, 26);
  filename.copy(local, 30);
  data.copy(local, 30 + filename.length);
  const central = Buffer.alloc(46 + filename.length);
  central.writeUInt32LE(0x02014b50, 0);
  central.writeUInt16LE(externalAttributes ? 0x0314 : 20, 4);
  central.writeUInt16LE(20, 6);
  central.writeUInt16LE(flags, 8);
  central.writeUInt16LE(0, 10);
  central.writeUInt32LE(1, 20);
  central.writeUInt32LE(1, 24);
  central.writeUInt16LE(filename.length, 28);
  central.writeUInt32LE(externalAttributes, 38);
  central.writeUInt32LE(0, 42);
  filename.copy(central, 46);
  local.writeUInt32LE(0x8cdc1683, 14);
  central.writeUInt32LE(0x8cdc1683, 16);
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0);
  eocd.writeUInt16LE(1, 8);
  eocd.writeUInt16LE(1, 10);
  eocd.writeUInt32LE(central.length, 12);
  eocd.writeUInt32LE(local.length, 16);
  return Buffer.concat([local, central, eocd]);
}

test("rejects traversal and symlink ZIP entries before extraction", async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), "amble-managed-zip-"));
  try {
    const traversal = path.join(root, "traversal.zip");
    await writeFile(traversal, zipWithName("../../escape.txt"));
    await expect(validateAndroidManagedArchive(traversal)).rejects.toMatchObject({
      code: "ANDROID_SETUP_PATH_DENIED",
    });
    const symlinkArchive = path.join(root, "symlink.zip");
    await writeFile(symlinkArchive, zipWithName("escape", 0xa0000000));
    await expect(validateAndroidManagedArchive(symlinkArchive)).rejects.toMatchObject({
      code: "ANDROID_SETUP_PATH_DENIED",
    });
    const descriptor = path.join(root, "descriptor.zip");
    await writeFile(descriptor, zipWithName("cmdline-tools/bin/sdkmanager", 0, 0x8));
    await expect(validateAndroidManagedArchive(descriptor)).resolves.toEqual([
      "cmdline-tools/bin/sdkmanager",
    ]);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test("rejects a consent directory symlink outside the managed root", async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), "amble-managed-consent-"));
  const outside = await mkdtemp(path.join(os.tmpdir(), "amble-managed-outside-"));
  try {
    await symlink(outside, path.join(root, "consent"), "junction");
    const setup = createSystemAndroidManagedSetup({
      managedRoot: root,
      host: { platform: "win32", architecture: "x64" },
      fetch: vi.fn(),
    });
    await expect(
      setup.recordAcceptance({
        artifactId: manifest.id,
        version: manifest.version,
        sourceUrl: manifest.sourceUrl,
        sha256: manifest.sha256,
        licenseTextDigest: manifest.licenseTextDigest,
        accepted: true,
      }),
    ).rejects.toMatchObject({ code: "ANDROID_SETUP_PATH_DENIED" });
  } finally {
    await rm(root, { recursive: true, force: true });
    await rm(outside, { recursive: true, force: true });
  }
});

test("extracts a valid bounded archive and rejects corrupt local headers and CRC before file creation", async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), "amble-zip-extraction-"));
  try {
    const zip = path.join(root, "archive.zip");
    const output = path.join(root, "output");
    await mkdir(output);
    await writeFile(zip, zipWithName("cmdline-tools/bin/sdkmanager", 0, 8));
    await extractAndroidManagedArchive(zip, output, new AbortController().signal);
    expect(await readFile(path.join(output, "cmdline-tools/bin/sdkmanager"), "utf8")).toBe("x");
    for (const change of ["header", "crc"]) {
      const destination = path.join(root, change);
      await mkdir(destination);
      const bytes = zipWithName("file.txt");
      if (change === "header") bytes.writeUInt32LE(0, 0);
      else bytes[30 + Buffer.byteLength("file.txt")] = 121;
      await writeFile(zip, bytes);
      await expect(
        extractAndroidManagedArchive(zip, destination, new AbortController().signal),
      ).rejects.toMatchObject({ code: "ANDROID_SETUP_UNAVAILABLE" });
      expect(await readdir(destination)).toEqual([]);
    }
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

// A file read may return fewer bytes than asked for before the end of the file.
test("reads a whole archive when each file read returns only a few bytes", async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), "amble-zip-short-"));
  try {
    const zip = path.join(root, "archive.zip");
    const output = path.join(root, "output");
    await mkdir(output);
    await writeFile(zip, zipWithName("cmdline-tools/bin/sdkmanager"));
    const probe = await open(zip, "r");
    const prototype = Object.getPrototypeOf(probe) as FileHandle;
    await probe.close();
    const read = prototype.read as (
      this: FileHandle,
      buffer: Buffer,
      offset: number,
      length: number,
      position: number,
    ) => Promise<{ bytesRead: number; buffer: Buffer }>;
    const spy = vi.spyOn(prototype, "read").mockImplementation(function (
      this: FileHandle,
      ...args: unknown[]
    ) {
      const [buffer, offset, length, position] = args as [Buffer, number, number, number];
      return read.call(this, buffer, offset, Math.min(length, 7), position);
    } as never);
    try {
      await extractAndroidManagedArchive(zip, output, new AbortController().signal);
    } finally {
      spy.mockRestore();
    }
    expect(await readFile(path.join(output, "cmdline-tools/bin/sdkmanager"), "utf8")).toBe("x");
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test("rejects existing extraction symlink parents before creating outside directories", async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), "amble-zip-parent-"));
  try {
    const outside = path.join(root, "outside");
    const output = path.join(root, "output");
    await mkdir(outside);
    await mkdir(output);
    await symlink(outside, path.join(output, "cmdline-tools"), "junction");
    const zip = path.join(root, "archive.zip");
    await writeFile(zip, zipWithName("cmdline-tools/bin/sdkmanager"));
    await expect(
      extractAndroidManagedArchive(zip, output, new AbortController().signal),
    ).rejects.toMatchObject({ code: "ANDROID_SETUP_PATH_DENIED" });
    expect(await readdir(outside)).toEqual([]);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test.each([
  "cmdline-tools/bin/file:stream",
  "cmdline-tools/CON",
  "cmdline-tools/../escape",
  "cmdline-tools/./same",
  "cmdline-tools/trailing.",
])("rejects ambiguous archive path %s", async (name) => {
  const root = await mkdtemp(path.join(os.tmpdir(), "amble-zip-name-"));
  try {
    const zip = path.join(root, "archive.zip");
    await writeFile(zip, zipWithName(name));
    await expect(validateAndroidManagedArchive(zip)).rejects.toMatchObject({
      code: "ANDROID_SETUP_PATH_DENIED",
    });
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test("a linked consent file is not read as license acceptance", async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), "amble-consent-file-"));
  try {
    const owned = path.join(root, "owned");
    await mkdir(path.join(owned, "consent"), { recursive: true });
    const outside = path.join(root, "untrusted.json");
    await writeFile(
      outside,
      JSON.stringify({
        artifactId: manifest.id,
        version: manifest.version,
        sourceUrl: manifest.sourceUrl,
        sha256: manifest.sha256,
        licenseTextDigest: manifest.licenseTextDigest,
        accepted: true,
      }),
    );
    await symlink(outside, path.join(owned, "consent", `${manifest.id}.json`));
    const download = vi.fn();
    const setup = createSystemAndroidManagedSetup({
      managedRoot: owned,
      host: { platform: "win32", architecture: "x64" },
      fetch: download,
    });
    await expect(setup.inspect()).rejects.toMatchObject({
      code: "ANDROID_SETUP_PATH_DENIED",
    });
    await expect(setup.install(new AbortController().signal)).rejects.toMatchObject({
      code: "ANDROID_SETUP_PATH_DENIED",
    });
    expect(download).not.toHaveBeenCalled();
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test("rejects malformed consent instead of treating it as missing acceptance", async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), "amble-malformed-consent-"));
  try {
    await mkdir(path.join(root, "consent"), { recursive: true });
    await writeFile(path.join(root, "consent", `${manifest.id}.json`), "{not-json");
    const download = vi.fn();
    const setup = createSystemAndroidManagedSetup({
      managedRoot: root,
      host: { platform: "win32", architecture: "x64" },
      fetch: download,
    });
    await expect(setup.inspect()).rejects.toMatchObject({
      code: "ANDROID_SETUP_UNAVAILABLE",
    });
    await expect(setup.install(new AbortController().signal)).rejects.toMatchObject({
      code: "ANDROID_SETUP_UNAVAILABLE",
    });
    expect(download).not.toHaveBeenCalled();
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test("system download rejects a hash/size mismatch and cleans its owned staging file", async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), "amble-download-rejection-"));
  try {
    const download = vi.fn(async () => new Response(new Uint8Array([1, 2, 3]), { status: 200 }));
    const setup = createSystemAndroidManagedSetup({
      managedRoot: root,
      host: { platform: "win32", architecture: "x64" },
      fetch: download,
    });
    await setup.recordAcceptance({
      artifactId: manifest.id,
      version: manifest.version,
      sourceUrl: manifest.sourceUrl,
      sha256: manifest.sha256,
      licenseTextDigest: manifest.licenseTextDigest,
      accepted: true,
    });
    await expect(setup.install(new AbortController().signal)).rejects.toMatchObject({
      code: "ANDROID_SETUP_UNAVAILABLE",
    });
    expect(download).toHaveBeenCalledWith(
      manifest.sourceUrl,
      expect.objectContaining({ redirect: "manual", signal: expect.any(AbortSignal) }),
    );
    expect(await readdir(path.join(root, ".staging"))).toEqual([]);
    expect((await setup.inspect()).status).toBe("available");
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});
