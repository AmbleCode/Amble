import { createHash } from "node:crypto";
import { expect, test, vi } from "vitest";
import {
  installManagedTool,
  type ManagedToolDownload,
  type ManagedToolManifest,
  type ManagedToolOperations,
} from "./managed-tools.js";

const bytes = new TextEncoder().encode("pinned artifact");
const sha256 = createHash("sha256").update(bytes).digest("hex");
const licenseText = "Apache License 2.0";
const licenseTextDigest = createHash("sha256").update(licenseText).digest("hex");
const manifest = (): ManagedToolManifest => ({
  id: "android-helper",
  version: "1.2.3",
  sourceUrl: "https://downloads.example.test/helper-1.2.3.zip",
  sha256,
  bytes: bytes.byteLength,
  provenanceUrl: "https://provenance.example.test/helper-1.2.3.json",
  provenanceDescription: "Vendor release provenance",
  noticeLicense: "Apache-2.0",
  licenseText,
  licenseTextDigest,
  supportedHosts: [{ platform: process.platform, architecture: process.arch }],
});
const acceptance = () => ({
  artifactId: "android-helper",
  version: "1.2.3",
  sourceUrl: manifest().sourceUrl,
  sha256,
  licenseTextDigest,
  accepted: true,
});
const operations = (
  body: AsyncIterable<Uint8Array> = (async function* () {
    yield bytes;
  })(),
): ManagedToolOperations & {
  install: ReturnType<typeof vi.fn>;
  discard: ReturnType<typeof vi.fn>;
  close: ReturnType<typeof vi.fn>;
} => {
  const discard = vi.fn(async () => undefined);
  const close = vi.fn(async () => undefined);
  const temp = {
    write: vi.fn(async () => undefined),
    commit: vi.fn(async () => "staged-helper.zip"),
    discard,
  };
  return {
    download: vi.fn(
      async (): Promise<ManagedToolDownload> => ({
        status: 200,
        finalUrl: manifest().sourceUrl,
        body,
        close,
      }),
    ),
    createTempFile: vi.fn(async () => temp),
    install: vi.fn(async () => undefined),
    host: { platform: process.platform, architecture: process.arch },
    discard,
    close,
  } as never;
};

test("denies declined and stale acceptance before download", async () => {
  const ops = operations();
  await expect(
    installManagedTool(manifest(), undefined, ops, new AbortController().signal),
  ).rejects.toMatchObject({ code: "MANAGED_TOOL_LICENSE_REQUIRED" });
  await expect(
    installManagedTool(
      manifest(),
      { ...acceptance(), sha256: "b".repeat(64) },
      ops,
      new AbortController().signal,
    ),
  ).rejects.toMatchObject({ code: "MANAGED_TOOL_LICENSE_STALE" });
  expect(ops.download).not.toHaveBeenCalled();
  await expect(
    installManagedTool(
      { ...manifest(), licenseText: "different" },
      acceptance(),
      operations(),
      new AbortController().signal,
    ),
  ).rejects.toMatchObject({ code: "MANAGED_TOOL_INVALID_MANIFEST" });
});

test("denies unsupported host, mutable URL metadata and cross-origin redirect", async () => {
  const ops = operations();
  // Any chip but this machine's, so the test also holds on Apple silicon.
  ops.host = {
    platform: process.platform,
    architecture: process.arch === "arm64" ? "x64" : "arm64",
  };
  await expect(
    installManagedTool(
      {
        ...manifest(),
        supportedHosts: [{ platform: process.platform, architecture: process.arch }],
      },
      acceptance(),
      ops,
      new AbortController().signal,
    ),
  ).rejects.toMatchObject({ code: "MANAGED_TOOL_UNSUPPORTED_ARCHITECTURE" });
  await expect(
    installManagedTool(
      { ...manifest(), sourceUrl: "https://downloads.example.test/latest.zip" },
      acceptance(),
      operations(),
      new AbortController().signal,
    ),
  ).rejects.toMatchObject({ code: "MANAGED_TOOL_INVALID_MANIFEST" });
  const redirected = operations();
  redirected.download = vi.fn(async () => ({
    status: 200,
    finalUrl: "https://evil.example.test/helper.zip",
    body: (async function* () {
      yield bytes;
    })(),
    close: redirected.close,
  }));
  await expect(
    installManagedTool(manifest(), acceptance(), redirected, new AbortController().signal),
  ).rejects.toMatchObject({ code: "MANAGED_TOOL_UNTRUSTED_REDIRECT" });
  expect(redirected.close).toHaveBeenCalledTimes(1);
});

test("allows only the numeric official command-line-tools release filename", async () => {
  const official = manifest();
  official.sourceUrl =
    "https://dl.google.com/android/repository/commandlinetools-win-15859902_latest.zip";
  const ops = operations();
  ops.download = vi.fn(async () => ({
    status: 200,
    finalUrl: official.sourceUrl,
    body: (async function* () {
      yield bytes;
    })(),
    close: ops.close,
  }));
  await installManagedTool(
    official,
    { ...acceptance(), sourceUrl: official.sourceUrl },
    ops,
    new AbortController().signal,
  );
  expect(ops.install).toHaveBeenCalledTimes(1);
  for (const filename of [
    "commandlinetools-win-latest.zip",
    "commandlinetools-win-abc15859902_latest.zip",
    "commandlinetools-win-15859902_latest.zip?mirror=evil",
  ]) {
    await expect(
      installManagedTool(
        { ...manifest(), sourceUrl: `https://dl.google.com/android/repository/${filename}` },
        { ...acceptance(), sourceUrl: `https://dl.google.com/android/repository/${filename}` },
        operations(),
        new AbortController().signal,
      ),
    ).rejects.toMatchObject({ code: "MANAGED_TOOL_INVALID_MANIFEST" });
  }
});

test("rejects tampered and oversized streams and discards staged artifacts", async () => {
  const tampered = operations(
    (async function* () {
      yield new TextEncoder().encode("tampered");
    })(),
  );
  await expect(
    installManagedTool(manifest(), acceptance(), tampered, new AbortController().signal),
  ).rejects.toMatchObject({ code: "MANAGED_TOOL_HASH_MISMATCH" });
  expect(tampered.discard).toHaveBeenCalledTimes(1);
  const oversized = operations(
    (async function* () {
      yield new Uint8Array(bytes.byteLength + 1);
    })(),
  );
  await expect(
    installManagedTool(manifest(), acceptance(), oversized, new AbortController().signal),
  ).rejects.toMatchObject({ code: "MANAGED_TOOL_ARTIFACT_TOO_LARGE" });
  expect(oversized.discard).toHaveBeenCalledTimes(1);
});

test("cancels a stream and closes its body", async () => {
  const controller = new AbortController();
  const ops = operations(
    (async function* () {
      yield bytes.subarray(0, 4);
      controller.abort();
      yield bytes.subarray(4);
    })(),
  );
  await expect(
    installManagedTool(manifest(), acceptance(), ops, controller.signal),
  ).rejects.toMatchObject({ code: "MANAGED_TOOL_CANCELLED" });
  expect(ops.install).not.toHaveBeenCalled();
  expect(ops.close).toHaveBeenCalledTimes(1);
  expect(ops.discard).toHaveBeenCalledTimes(1);
});

test("keeps staged ownership through install and snapshots mutable inputs", async () => {
  const current = manifest();
  const ops = operations();
  const promise = installManagedTool(current, acceptance(), ops, new AbortController().signal);
  current.sha256 = "b".repeat(64);
  await promise;
  expect(ops.install).toHaveBeenCalledWith(
    "staged-helper.zip",
    expect.objectContaining({ sha256: sha256 }),
    expect.any(AbortSignal),
  );
  expect(ops.discard).toHaveBeenCalledTimes(1);
  expect(ops.close).toHaveBeenCalledTimes(1);
});

test("rejects unsafe deadlines and cancellation after install", async () => {
  const invalid = operations();
  await expect(
    installManagedTool(
      manifest(),
      acceptance(),
      { ...invalid, timeoutMs: Number.NaN },
      new AbortController().signal,
    ),
  ).rejects.toMatchObject({ code: "MANAGED_TOOL_INVALID_MANIFEST" });
  const controller = new AbortController();
  const late = operations();
  late.install = vi.fn(async () => controller.abort());
  await expect(
    installManagedTool(manifest(), acceptance(), late, controller.signal),
  ).rejects.toMatchObject({ code: "MANAGED_TOOL_CANCELLED" });
  expect(late.discard).toHaveBeenCalledTimes(1);
  expect(late.discard.mock.calls[0]![0].aborted).toBe(false);
});

test("reports cleanup failures and bounds stalled downloads", async () => {
  const cleanup = operations();
  cleanup.close.mockRejectedValue(new Error("close"));
  await expect(
    installManagedTool(manifest(), acceptance(), cleanup, new AbortController().signal),
  ).rejects.toMatchObject({ code: "MANAGED_TOOL_CLEANUP_FAILED" });
  const stalled = operations(
    (async function* () {
      await new Promise(() => undefined);
      yield new Uint8Array();
    })(),
  );
  await expect(
    installManagedTool(
      manifest(),
      acceptance(),
      { ...stalled, timeoutMs: 5 },
      new AbortController().signal,
    ),
  ).rejects.toMatchObject({ code: "MANAGED_TOOL_CANCELLED" });
  expect(stalled.close).toHaveBeenCalledTimes(1);
  expect(stalled.discard).toHaveBeenCalledTimes(1);
});
