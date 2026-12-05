import { expect, test, vi } from "vitest";
import { createNativeSetupControl } from "./managed-setup-control.js";
import type { AndroidManagedSetup } from "./android-managed-setup.js";

const acceptance = {
  artifactId: "android-tools",
  version: "123",
  sourceUrl: "https://example.com/123.zip",
  sha256: "a".repeat(64),
  licenseTextDigest: "b".repeat(64),
  accepted: true,
};
function fixture() {
  const lease = new AbortController();
  let allowed = true;
  const setup: AndroidManagedSetup = {
    inspect: vi.fn(async () => ({
      manifest: {
        id: acceptance.artifactId,
        ...acceptance,
        bytes: 123,
        licenseText: "Vendor terms",
        provenanceUrl: acceptance.sourceUrl,
        provenanceDescription: "Fixture",
        noticeLicense: "Fixture",
        supportedHosts: [],
      },
      acceptance: undefined,
      status: "license-required",
    })),
    inspectSdkPackages: vi.fn(async () => [
      {
        id: "platforms;android-36",
        revision: "2",
        licenseId: "android-sdk-license",
        bytes: 65878410,
        state: "acquisition-blocked" as const,
        reason: "sha256-unavailable" as const,
      },
    ]),
    recordAcceptance: vi.fn(async () => {}),
    install: vi.fn(async () => {}),
    installSdkPackage: vi.fn(async () => {}),
    inspectJdk: vi.fn(async () => ({
      state: "acquisition-blocked" as const,
      reason: "review-required" as const,
    })),
    installJdk: vi.fn(async () => "/owned/jdk"),
    installationRoot: () => "/owned/tools",
  };
  const control = createNativeSetupControl({
    setup,
    signal: lease.signal,
    authorized: () => allowed,
  });
  return {
    lease,
    setup,
    control,
    revoke: () => {
      allowed = false;
      lease.abort();
    },
  };
}
test("inspection and declined license never download tools", async () => {
  const f = fixture();
  expect(await f.control.request({ kind: "setup-inspect" })).toMatchObject({
    ok: true,
    setup: {
      status: "license-required",
      licenseText: "Vendor terms",
      packages: [
        { id: "platforms;android-36", state: "acquisition-blocked", reason: "sha256-unavailable" },
      ],
    },
  });
  await f.control.request({
    kind: "setup-install",
    acceptance: { ...acceptance, accepted: false },
  });
  expect(f.setup.install).not.toHaveBeenCalled();
  await f.control.dispose();
});
test("reviewed JDK uses the authorized setup action and rejects stale consent", async () => {
  const f = fixture();
  const offer = {
    artifactId: "android-temurin-jdk17-win32-x64",
    version: "17.0.20.1+1",
    sourceUrl:
      "https://github.com/adoptium/temurin17-binaries/releases/download/jdk-17.0.20.1%2B1/OpenJDK17U-jdk_x64_windows_hotspot_17.0.20.1_1.zip",
    sha256: "c".repeat(64),
    bytes: 190817615,
    licenseTextDigest: "b".repeat(64),
    licenseText: "GPLv2 with Classpath Exception",
    sourceAndNoticesUrl:
      "https://github.com/adoptium/temurin17-binaries/releases/tag/jdk-17.0.20.1%2B1",
  };
  vi.mocked(f.setup.inspectJdk!).mockResolvedValue({ state: "missing", offer });
  const jdkAcceptance = {
    artifactId: offer.artifactId,
    version: offer.version,
    sourceUrl: offer.sourceUrl,
    sha256: offer.sha256,
    licenseTextDigest: offer.licenseTextDigest,
    accepted: true,
  };
  expect(
    await f.control.request({
      kind: "setup-install",
      acceptance: { ...jdkAcceptance, sha256: "d".repeat(64) },
    }),
  ).toEqual({ ok: false, code: "NATIVE_PREVIEW_UNAVAILABLE" });
  expect(f.setup.installJdk).not.toHaveBeenCalled();
  expect(
    await f.control.request({ kind: "setup-install", acceptance: jdkAcceptance }),
  ).toMatchObject({
    ok: true,
    setup: { status: "downloading", activePackageId: "android-temurin-jdk17" },
  });
  await vi.waitFor(() => expect(f.setup.installJdk).toHaveBeenCalledOnce());
  expect(f.setup.install).not.toHaveBeenCalled();
  expect(f.setup.recordAcceptance).not.toHaveBeenCalled();
  await f.control.dispose();
});
test("explicit recheck refreshes SDK package status without starting a download", async () => {
  const f = fixture();
  const initial = await f.control.request({ kind: "setup-inspect" });
  expect(initial).toMatchObject({
    ok: true,
    setup: { packages: [{ state: "acquisition-blocked" }] },
  });
  vi.mocked(f.setup.inspectSdkPackages!).mockResolvedValueOnce([
    {
      id: "platforms;android-36",
      revision: "2",
      licenseId: "android-sdk-license",
      bytes: 65878410,
      state: "installed",
    },
  ]);
  expect(await f.control.request({ kind: "setup-inspect" })).toMatchObject({
    ok: true,
    setup: { packages: [{ state: "installed" }] },
  });
  expect(f.setup.install).not.toHaveBeenCalled();
  await f.control.dispose();
});
test("a reviewed SDK package uses the existing authorized setup-install action", async () => {
  const f = fixture();
  const offer = {
    artifactId: "android-sdk-platforms-android-36",
    version: "2",
    sourceUrl: "https://dl.google.com/android/repository/platform-36_r02.zip",
    sha256: "c".repeat(64),
    licenseTextDigest: "b".repeat(64),
    licenseText: "Vendor terms",
  };
  vi.mocked(f.setup.inspectSdkPackages!).mockResolvedValue([
    {
      id: "platforms;android-36",
      revision: "2",
      licenseId: "android-sdk-license",
      bytes: 65878410,
      state: "missing",
      offer,
    },
  ]);
  const packageAcceptance = {
    artifactId: offer.artifactId,
    version: offer.version,
    sourceUrl: offer.sourceUrl,
    sha256: offer.sha256,
    licenseTextDigest: offer.licenseTextDigest,
    accepted: true,
  };
  expect(
    await f.control.request({
      kind: "setup-install",
      acceptance: { ...packageAcceptance, sha256: "d".repeat(64) },
    }),
  ).toEqual({ ok: false, code: "NATIVE_PREVIEW_UNAVAILABLE" });
  expect(f.setup.installSdkPackage).not.toHaveBeenCalled();
  expect(
    await f.control.request({ kind: "setup-install", acceptance: packageAcceptance }),
  ).toMatchObject({
    ok: true,
    setup: { status: "downloading", activePackageId: "platforms;android-36" },
  });
  await vi.waitFor(() => expect(f.setup.installSdkPackage).toHaveBeenCalledOnce());
  expect(f.setup.install).not.toHaveBeenCalled();
  expect(f.setup.recordAcceptance).not.toHaveBeenCalled();
  await f.control.dispose();
});
test("revocation denies setup before reading terms or storing consent", async () => {
  const f = fixture();
  f.revoke();
  expect(await f.control.request({ kind: "setup-install", acceptance })).toEqual({
    ok: false,
    code: "NATIVE_TARGET_DENIED",
  });
  expect(f.setup.inspect).not.toHaveBeenCalled();
  expect(f.setup.recordAcceptance).not.toHaveBeenCalled();
  await f.control.dispose();
});
test("cancel waits for cleanup and blocks an overlapping download", async () => {
  const f = fixture();
  let started!: () => void;
  const ready = new Promise<void>((resolve) => {
    started = resolve;
  });
  vi.mocked(f.setup.install).mockImplementation(
    (signal) =>
      new Promise<void>((resolve) => {
        started();
        signal.addEventListener("abort", () => resolve(), { once: true });
      }),
  );
  expect(await f.control.request({ kind: "setup-install", acceptance })).toMatchObject({
    ok: true,
    setup: { status: "downloading" },
  });
  await ready;
  expect(await f.control.request({ kind: "setup-install", acceptance })).toEqual({
    ok: false,
    code: "NATIVE_PREVIEW_BUSY",
  });
  await f.control.request({ kind: "setup-cancel" });
  expect(f.setup.install).toHaveBeenCalledOnce();
  await f.control.dispose();
});
test("cancel during consent persistence prevents a late installation", async () => {
  const f = fixture();
  let release!: () => void;
  vi.mocked(f.setup.recordAcceptance).mockImplementation(
    () =>
      new Promise<void>((resolve) => {
        release = resolve;
      }),
  );
  const starting = f.control.request({ kind: "setup-install", acceptance });
  await vi.waitFor(() => expect(f.setup.recordAcceptance).toHaveBeenCalledOnce());
  const cancel = f.control.request({ kind: "setup-cancel" });
  release();
  expect(await starting).toEqual({ ok: false, code: "NATIVE_TARGET_DENIED" });
  await cancel;
  expect(f.setup.install).not.toHaveBeenCalled();
  await f.control.dispose();
});
test("installer errors expose fixed diagnostics, never paths or source", async () => {
  const f = fixture();
  vi.mocked(f.setup.install).mockRejectedValue(new Error("secret /Users/private token"));
  await f.control.request({ kind: "setup-install", acceptance });
  await vi.waitFor(async () =>
    expect(await f.control.request({ kind: "setup-inspect" })).toMatchObject({
      ok: true,
      setup: { status: "failed", code: "ANDROID_SETUP_UNAVAILABLE" },
    }),
  );
  expect(JSON.stringify(await f.control.request({ kind: "setup-inspect" }))).not.toContain(
    "secret",
  );
  await f.control.dispose();
});
test("disk exhaustion is reported with a fixed setup diagnostic", async () => {
  const f = fixture();
  vi.mocked(f.setup.install).mockRejectedValue(new Error("ANDROID_SDK_DISK_FULL"));
  await f.control.request({ kind: "setup-install", acceptance });
  await vi.waitFor(async () =>
    expect(await f.control.request({ kind: "setup-status" })).toMatchObject({
      ok: true,
      setup: { status: "failed", code: "ANDROID_SETUP_DISK_FULL" },
    }),
  );
  await f.control.dispose();
});
