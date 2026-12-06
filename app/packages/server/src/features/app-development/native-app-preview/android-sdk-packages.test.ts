import { createHash } from "node:crypto";
import { mkdtemp, mkdir, readFile, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { expect, test } from "vitest";
import { androidSdkPackagesForHost } from "./android-sdk-catalog.js";
import { ANDROID_SDK_LICENSE_TEXT } from "./android-tool-manifests.js";
import { ANDROID_ARM_DBT_LICENSE_TEXT } from "./android-arm-license.js";
import {
  createAndroidSdkPackageManager,
  AndroidSdkPackageError,
  ANDROID_REVIEWED_SDK_PINS,
  type ReviewedAndroidSdkPin,
} from "./android-sdk-packages.js";

const host = { platform: "win32" as const, architecture: "x64" as const };
const selected = androidSdkPackagesForHost(host).find(
  (item) => item.metadata.id === "platforms;android-36",
)!;
const pin: ReviewedAndroidSdkPin = {
  packageId: selected.metadata.id,
  revision: selected.metadata.revision,
  sourceUrl: selected.archive!.url,
  sizeBytes: selected.archive!.sizeBytes,
  sha256: selected.archive!.sha256!,
  archiveRoot: "platform-36",
  markerRelativePath: "platform-36/source.properties",
  licenseId: "android-sdk-license",
  licenseText: ANDROID_SDK_LICENSE_TEXT,
  licenseTextDigest: createHash("sha256").update(ANDROID_SDK_LICENSE_TEXT).digest("hex"),
  supportedHosts: [host],
};
const acceptance = {
  artifactId: "android-sdk-platforms-android-36",
  version: pin.revision,
  sourceUrl: pin.sourceUrl,
  sha256: pin.sha256,
  licenseTextDigest: pin.licenseTextDigest,
  accepted: true,
};

test("full archive hash evidence alone does not enable unreviewed acquisition", async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), "amble-android-sdk-test-"));
  try {
    const manager = createAndroidSdkPackageManager({
      sdkRoot: path.join(root, "sdk"),
      artifactRoot: path.join(root, "cache"),
      host,
    });
    const status = await manager.inspect();
    expect(status.find((item) => item.id === "platforms;android-36")).toMatchObject({
      revision: "2",
      state: "acquisition-blocked",
      reason: "artifact-review-required",
      bytes: 65878410,
    });
    expect(selected.archive).toMatchObject({
      officialSha1: "2c1a80dd4d9f7d0e6dd336ec603d9b5c55a6f576",
      sha256: "37607369a28c5b640b3a7998868d45898ebcb777565a0e85f9acf36f29631d2e",
    });
    await expect(
      manager.install("platforms;android-36", acceptance, new AbortController().signal),
    ).rejects.toMatchObject({ code: "ANDROID_SDK_PIN_REQUIRED" });
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test("reviewed host pins offer every selected SDK package without crossing CPU or license scopes", async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), "amble-android-sdk-test-"));
  try {
    for (const candidate of [
      host,
      { platform: "darwin" as const, architecture: "x64" as const },
      { platform: "darwin" as const, architecture: "arm64" as const },
    ]) {
      const manager = createAndroidSdkPackageManager({
        sdkRoot: path.join(root, `sdk-${candidate.platform}-${candidate.architecture}`),
        artifactRoot: path.join(root, "cache"),
        host: candidate,
        pins: ANDROID_REVIEWED_SDK_PINS,
      });
      const status = await manager.inspect();
      expect(status).toHaveLength(5);
      for (const item of status) {
        expect(item.state).toBe("missing");
        const reviewPin = ANDROID_REVIEWED_SDK_PINS.find(
          (entry) =>
            entry.packageId === item.id &&
            entry.supportedHosts.some(
              (supportedHost) =>
                supportedHost.platform === candidate.platform &&
                supportedHost.architecture === candidate.architecture,
            ),
        );
        expect(item.offer).toMatchObject({
          sha256: reviewPin?.sha256,
          sourceUrl: reviewPin?.sourceUrl,
        });
      }
      const image = status.find((item) => item.id.startsWith("system-images;"))!;
      expect(image.licenseId).toBe(
        candidate.architecture === "arm64" ? "android-sdk-arm-dbt-license" : "android-sdk-license",
      );
    }
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test("fixture-pinned package uses shared prepare seam, verifies contents and reuses install", async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), "amble-android-sdk-test-"));
  const payload = path.join(root, "prepared", "payload", "platform-36");
  await mkdir(payload, { recursive: true });
  await writeFile(
    path.join(payload, "source.properties"),
    "Pkg.Revision=2\nAndroidVersion.ApiLevel=36\n",
  );
  await writeFile(path.join(payload, "android.jar"), "fixture");
  let preparations = 0;
  const progress: Array<[number, number]> = [];
  const manager = createAndroidSdkPackageManager({
    sdkRoot: path.join(root, "sdk"),
    artifactRoot: path.join(root, "cache"),
    host,
    pins: [pin],
    prepare: async ({ artifact, onProgress }) => {
      preparations++;
      expect(artifact).toMatchObject({
        url: pin.sourceUrl,
        sha256: pin.sha256,
        sizeBytes: pin.sizeBytes,
      });
      onProgress?.(100, artifact.sizeBytes);
      return {
        root: path.join(root, "prepared"),
        executable: path.join(payload, "source.properties"),
        reused: false,
        discard: async () => undefined,
      };
    },
  });
  try {
    expect((await manager.inspect()).find((item) => item.id === pin.packageId)).toMatchObject({
      state: "missing",
      offer: {
        artifactId: acceptance.artifactId,
        sha256: pin.sha256,
        licenseText: ANDROID_SDK_LICENSE_TEXT,
      },
    });
    await manager.install(pin.packageId, acceptance, new AbortController().signal, (bytes, total) =>
      progress.push([bytes, total]),
    );
    expect(progress).toEqual([[100, pin.sizeBytes]]);
    expect((await manager.inspect()).find((item) => item.id === pin.packageId)?.state).toBe(
      "installed",
    );
    expect(
      await readFile(path.join(root, "sdk", "platforms", "android-36", "android.jar"), "utf8"),
    ).toBe("fixture");
    await manager.install(pin.packageId, acceptance, new AbortController().signal);
    expect(preparations).toBe(1);
    await writeFile(
      path.join(root, "sdk", "platforms", "android-36", "source.properties"),
      "Pkg.Revision=1\n",
    );
    expect((await manager.inspect()).find((item) => item.id === pin.packageId)).toMatchObject({
      state: "acquisition-blocked",
      reason: "existing-install-conflict",
    });
    await expect(
      manager.install(pin.packageId, acceptance, new AbortController().signal),
    ).rejects.toBeInstanceOf(AndroidSdkPackageError);
    expect(preparations).toBe(1);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test("different image licenses and unsupported emulator hosts stay distinct", () => {
  expect(createHash("sha256").update(ANDROID_ARM_DBT_LICENSE_TEXT).digest("hex")).toBe(
    "10e7a8f585f8e15d76d74b6f74718384058fd58c683dc6d4c126154c3d411d7c",
  );
  const macArm = androidSdkPackagesForHost({ platform: "darwin", architecture: "arm64" });
  expect(macArm.find((item) => item.metadata.id === "emulator")?.archive?.url).toContain(
    "emulator-darwin_aarch64-",
  );
  expect(macArm.find((item) => item.metadata.id.endsWith(";arm64-v8a"))?.metadata.licenseId).toBe(
    "android-sdk-arm-dbt-license",
  );
  const winArm = androidSdkPackagesForHost({ platform: "win32", architecture: "arm64" });
  expect(winArm.find((item) => item.metadata.id === "emulator")?.archive).toBeNull();
});

test("package acquisition rejects stale consent and cancellation before touching the prepare seam", async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), "amble-android-sdk-test-"));
  let preparations = 0;
  const manager = createAndroidSdkPackageManager({
    sdkRoot: path.join(root, "sdk"),
    artifactRoot: path.join(root, "cache"),
    host,
    pins: [pin],
    prepare: async () => {
      preparations++;
      throw new Error("prepare must not run");
    },
  });
  try {
    await expect(
      manager.install(
        pin.packageId,
        { ...acceptance, licenseTextDigest: "b".repeat(64) },
        new AbortController().signal,
      ),
    ).rejects.toMatchObject({ code: "ANDROID_SDK_LICENSE_REQUIRED" });
    const cancelled = new AbortController();
    cancelled.abort();
    await expect(
      manager.install(pin.packageId, acceptance, cancelled.signal),
    ).rejects.toMatchObject({ code: "ANDROID_SDK_CANCELLED" });
    expect(preparations).toBe(0);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test("a disk-full prepare failure has a recoverable fixed diagnostic", async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), "amble-android-sdk-test-"));
  const manager = createAndroidSdkPackageManager({
    sdkRoot: path.join(root, "sdk"),
    artifactRoot: path.join(root, "cache"),
    host,
    pins: [pin],
    prepare: async () => {
      throw Object.assign(new Error("private disk path"), { code: "ENOSPC" });
    },
  });
  try {
    await expect(
      manager.install(pin.packageId, acceptance, new AbortController().signal),
    ).rejects.toMatchObject({ code: "ANDROID_SDK_DISK_FULL" });
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});
