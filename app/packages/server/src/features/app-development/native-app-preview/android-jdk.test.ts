import { createHash } from "node:crypto";
import { mkdir, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { expect, test } from "vitest";
import {
  createAndroidJdkManager,
  TEMURIN17_ASSETS,
  ANDROID_REVIEWED_JDK_PINS,
  type ReviewedAndroidJdkPin,
} from "./android-jdk.js";
import { ANDROID_JDK_LICENSE_TEXT } from "./android-jdk-license.js";
import { createTempDir, removeTempDir } from "../../../test-utils/temp-dir.js";

const host = { platform: "win32" as const, architecture: "x64" as const };
const asset = TEMURIN17_ASSETS[0];
const licenseText = ANDROID_JDK_LICENSE_TEXT;
const pin: ReviewedAndroidJdkPin = {
  host,
  version: "17.0.20.1+1",
  sourceUrl: `https://github.com/adoptium/temurin17-binaries/releases/download/jdk-17.0.20.1%2B1/${asset.filename}`,
  sizeBytes: asset.sizeBytes,
  sha256: asset.sha256,
  homeRelativePath: "jdk-17.0.20.1+1",
  licenseText,
  licenseTextDigest: createHash("sha256").update(licenseText).digest("hex"),
  sourceAndNoticesUrl:
    "https://github.com/adoptium/temurin17-binaries/releases/tag/jdk-17.0.20.1%2B1",
};
const acceptance = {
  artifactId: "android-temurin-jdk17-win32-x64",
  version: pin.version,
  sourceUrl: pin.sourceUrl,
  sha256: pin.sha256,
  licenseTextDigest: pin.licenseTextDigest,
  accepted: true,
};

test("displayed JDK terms match the captured official GPL with Classpath text", () => {
  expect(createHash("sha256").update(licenseText, "utf8").digest("hex")).toBe(
    "4a7651f3656b2323618ae450b7bb2bdd5ffb38a4fd706c1f01371f3004497a14",
  );
});

test("a manager without a reviewed JDK pin remains blocked", async () => {
  const manager = createAndroidJdkManager({
    artifactRoot: path.join(os.tmpdir(), "amble-jdk-catalog-test"),
    host,
  });
  expect(await manager.inspect()).toEqual({
    state: "acquisition-blocked",
    reason: "review-required",
  });
  await expect(manager.install(acceptance, new AbortController().signal)).rejects.toMatchObject({
    code: "ANDROID_JDK_PIN_REQUIRED",
  });
  const unsupported = createAndroidJdkManager({
    artifactRoot: path.join(os.tmpdir(), "amble-jdk-catalog-test"),
    host: { platform: "win32", architecture: "arm64" },
  });
  expect(await unsupported.inspect()).toEqual({ state: "unsupported", reason: "host-unsupported" });
});

test("reviewed production JDK pins offer the exact host archive and retain host exclusions", async () => {
  expect(ANDROID_REVIEWED_JDK_PINS).toHaveLength(3);
  for (const reviewed of ANDROID_REVIEWED_JDK_PINS) {
    const manager = createAndroidJdkManager({
      artifactRoot: path.join(
        os.tmpdir(),
        `amble-jdk-${reviewed.host.platform}-${reviewed.host.architecture}`,
      ),
      host: reviewed.host,
      pin: reviewed,
    });
    expect(await manager.inspect()).toMatchObject({
      state: "missing",
      offer: {
        sourceUrl: reviewed.sourceUrl,
        sha256: reviewed.sha256,
        bytes: reviewed.sizeBytes,
        licenseText: ANDROID_JDK_LICENSE_TEXT,
      },
    });
    expect(reviewed.homeRelativePath).toBe(
      reviewed.host.platform === "win32" ? "jdk-17.0.20.1+1" : "jdk-17.0.20.1+1/Contents/Home",
    );
  }
});

test("reviewed fixture uses exact consent, fixed artifact prepare, verification, and reuse", async () => {
  const temp = await createTempDir("amble-jdk-test-", { cleanup: "manual" });
  const prepared = path.join(
    temp,
    "cache",
    `${acceptance.artifactId}-${acceptance.version}-${acceptance.sha256}`,
  );
  const home = path.join(prepared, "payload", pin.homeRelativePath);
  await mkdir(path.join(home, "bin"), { recursive: true });
  await writeFile(path.join(home, "bin", "java.exe"), "fixture");
  await writeFile(path.join(home, "bin", "javac.exe"), "fixture");
  let installed = false;
  let prepares = 0;
  const manager = createAndroidJdkManager({
    artifactRoot: path.join(temp, "cache"),
    host,
    pin,
    inspect: async () =>
      installed
        ? { state: "verified", executable: path.join(home, "bin", "java.exe") }
        : { state: "missing" },
    prepare: async ({ artifact, onProgress }) => {
      prepares++;
      expect(artifact).toMatchObject({
        sha256: asset.sha256,
        sizeBytes: asset.sizeBytes,
        format: "zip",
      });
      onProgress?.(asset.sizeBytes, asset.sizeBytes);
      installed = true;
      return {
        root: prepared,
        executable: path.join(home, "bin", "java.exe"),
        reused: false,
        discard: async () => undefined,
      };
    },
  });
  try {
    expect((await manager.inspect()).offer).toMatchObject({ licenseText, bytes: asset.sizeBytes });
    await expect(
      manager.install({ ...acceptance, sha256: "0".repeat(64) }, new AbortController().signal),
    ).rejects.toMatchObject({ code: "ANDROID_JDK_LICENSE_REQUIRED" });
    expect(await manager.install(acceptance, new AbortController().signal)).toBe(home);
    expect(prepares).toBe(1);
    expect(await manager.install(acceptance, new AbortController().signal)).toBe(home);
    expect(prepares).toBe(2);
    const cancelled = new AbortController();
    let discarded = false;
    const cancelling = createAndroidJdkManager({
      artifactRoot: path.join(temp, "cancel-cache"),
      host,
      pin,
      prepare: async () => {
        cancelled.abort();
        return {
          root: path.join(temp, "cancel-cache", "candidate"),
          executable: "",
          reused: false,
          discard: async () => {
            discarded = true;
          },
        };
      },
    });
    await expect(cancelling.install(acceptance, cancelled.signal)).rejects.toMatchObject({
      code: "ANDROID_JDK_CANCELLED",
    });
    expect(discarded).toBe(true);
  } finally {
    await removeTempDir(temp);
  }
});

test("publisher digest, byte count, and architecture cannot be changed by an injected pin", () => {
  for (const changed of [
    { ...pin, sha256: "0".repeat(64) },
    { ...pin, sizeBytes: pin.sizeBytes + 1 },
    { ...pin, sourceUrl: pin.sourceUrl.replace("x64_windows", "x64_mac") },
    { ...pin, host: { platform: "darwin" as const, architecture: "x64" as const } },
  ])
    expect(() =>
      createAndroidJdkManager({
        artifactRoot: path.join(os.tmpdir(), "amble-jdk-catalog-test"),
        host,
        pin: changed,
      }),
    ).toThrowError(/ANDROID_JDK_PIN_REQUIRED/u);
});
