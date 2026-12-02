import React, { act } from "react";
import { createRoot } from "react-dom/client";
import { expect, test, vi } from "vitest";
import { page } from "vitest/browser";
import { NativeManagedSetup, type NativeSetupRequest } from "./native-managed-setup";
import { NativeSetupGuidance } from "./native-setup";

const setup = {
  artifactId: "android-command-line-tools",
  version: "15859902",
  sourceUrl: "https://dl.google.com/android/repository/commandlinetools-win-15859902_latest.zip",
  sha256: "a".repeat(64),
  licenseTextDigest: "b".repeat(64),
  licenseText: "Fixture vendor terms: explicit acceptance required.",
  bytes: 100,
  status: "license-required" as const,
  packages: [
    {
      id: "platforms;android-36",
      revision: "2",
      licenseId: "android-sdk-license" as const,
      bytes: 65878410,
      state: "acquisition-blocked" as const,
      reason: "artifact-review-required" as const,
    },
    {
      id: "system-images;android-36;google_apis;arm64-v8a",
      revision: "7",
      licenseId: "android-sdk-arm-dbt-license" as const,
      bytes: 1872691175,
      state: "acquisition-blocked" as const,
      reason: "license-review-required" as const,
    },
  ],
};
test("shows full terms before acceptance and declining performs no installation", async () => {
  const request = vi.fn<NativeSetupRequest>(async () => ({ ok: true, setup }));
  const container = document.createElement("div");
  document.body.append(container);
  const root = createRoot(container);
  try {
    await act(async () => root.render(<NativeManagedSetup request={request} />));
    expect(request).not.toHaveBeenCalled();
    await page.getByRole("button", { name: "Review Android command-line tools license" }).click();
    await expect.element(page.getByText(setup.licenseText)).toBeVisible();
    await expect
      .element(
        page.getByText(
          "Download unavailable until archive layout and processor support are reviewed.",
        ),
      )
      .toBeVisible();
    await expect
      .element(page.getByText("This image has separate Google terms.", { exact: false }))
      .toBeVisible();
    await page.getByRole("button", { name: "Decline Google SDK license" }).click();
    expect(request.mock.calls.map(([action]) => action.kind)).toEqual(["setup-inspect"]);
    await expect
      .element(page.getByText("License declined. No tools were downloaded."))
      .toBeVisible();
  } finally {
    await act(async () => root.unmount());
    container.remove();
  }
});
test("acceptance sends the exact reviewed artifact and terms digest", async () => {
  const request = vi.fn<NativeSetupRequest>(async (action) => ({
    ok: true,
    setup: { ...setup, status: action.kind === "setup-install" ? "installed" : "license-required" },
  }));
  const container = document.createElement("div");
  document.body.append(container);
  const root = createRoot(container);
  try {
    await act(async () => root.render(<NativeManagedSetup request={request} />));
    await page.getByRole("button", { name: "Review Android command-line tools license" }).click();
    await page
      .getByRole("button", { name: "Accept Google SDK license and install command-line tools" })
      .click();
    expect(request).toHaveBeenCalledWith({
      kind: "setup-install",
      acceptance: {
        artifactId: setup.artifactId,
        version: setup.version,
        sourceUrl: setup.sourceUrl,
        sha256: setup.sha256,
        licenseTextDigest: setup.licenseTextDigest,
        accepted: true,
      },
    });
    await expect
      .element(page.getByText("Command-line tools installed.", { exact: false }))
      .toBeVisible();
  } finally {
    await act(async () => root.unmount());
    container.remove();
  }
});
test("unmount cancels an accepted installation before its start response arrives", async () => {
  let finishInstall!: (value: Awaited<ReturnType<NativeSetupRequest>>) => void;
  const pending = new Promise<Awaited<ReturnType<NativeSetupRequest>>>((resolve) => {
    finishInstall = resolve;
  });
  const request = vi.fn<NativeSetupRequest>(async (action) =>
    action.kind === "setup-install" ? pending : { ok: true, setup },
  );
  const container = document.createElement("div");
  document.body.append(container);
  const root = createRoot(container);
  let unmounted = false;
  try {
    await act(async () => root.render(<NativeManagedSetup request={request} />));
    await page.getByRole("button", { name: "Review Android command-line tools license" }).click();
    await page
      .getByRole("button", { name: "Accept Google SDK license and install command-line tools" })
      .click();
    await act(async () => root.unmount());
    unmounted = true;
    expect(request.mock.calls.map(([action]) => action.kind)).toEqual([
      "setup-inspect",
      "setup-install",
      "setup-cancel",
    ]);
    await act(async () => finishInstall({ ok: true, setup: { ...setup, status: "downloading" } }));
    expect(container.childElementCount).toBe(0);
  } finally {
    if (!unmounted) await act(async () => root.unmount());
    container.remove();
  }
});
test("host denial produces setup guidance without rendering raw errors", async () => {
  const request = vi.fn<NativeSetupRequest>(async () => ({
    ok: false,
    code: "NATIVE_TARGET_DENIED",
  }));
  const container = document.createElement("div");
  document.body.append(container);
  const root = createRoot(container);
  try {
    await act(async () => root.render(<NativeManagedSetup request={request} />));
    await page.getByRole("button", { name: "Review Android command-line tools license" }).click();
    await expect
      .element(page.getByText("Only the host owner can manage Android tools", { exact: false }))
      .toBeVisible();
    expect(request).toHaveBeenCalledOnce();
  } finally {
    await act(async () => root.unmount());
    container.remove();
  }
});

test("Android guidance describes reviewed SDK and JDK downloads without a manual SDK install step", async () => {
  const container = document.createElement("div");
  document.body.append(container);
  const root = createRoot(container);
  try {
    await act(async () =>
      root.render(
        <NativeSetupGuidance
          platform="android"
          requirements={[
            {
              id: "android-sdk",
              platform: "android",
              label: "Android SDK",
              status: "missing",
              detail: "SDK missing",
            },
          ]}
        />,
      ),
    );
    await page.getByRole("button", { name: "Review native preview setup" }).click();
    await expect
      .element(page.getByText("reviewed Android SDK packages have managed", { exact: false }))
      .toBeVisible();
    await expect
      .element(
        page.getByText("Temurin 17 has an owner-approved managed download", { exact: false }),
      )
      .toBeVisible();
    expect(container.textContent).not.toContain("SDK Manager");
  } finally {
    await act(async () => root.unmount());
    container.remove();
  }
});

test("a fixture-reviewed package requires its own terms before the existing install action", async () => {
  const offer = {
    artifactId: "android-sdk-platforms-android-36",
    version: "2",
    sourceUrl: "https://dl.google.com/android/repository/platform-36_r02.zip",
    sha256: "c".repeat(64),
    licenseTextDigest: "d".repeat(64),
    licenseText: "Fixture SDK platform terms",
  };
  const reviewed = {
    ...setup,
    status: "installed" as const,
    packages: [
      {
        id: "platforms;android-36",
        revision: "2",
        licenseId: "android-sdk-license" as const,
        bytes: 65878410,
        state: "missing" as const,
        offer,
      },
    ],
  };
  const request = vi.fn<NativeSetupRequest>(async () => ({ ok: true, setup: reviewed }));
  const container = document.createElement("div");
  document.body.append(container);
  const root = createRoot(container);
  try {
    await act(async () => root.render(<NativeManagedSetup request={request} />));
    await page.getByRole("button", { name: "Review Android command-line tools license" }).click();
    expect(request).toHaveBeenCalledTimes(1);
    await page
      .getByRole("button", { name: "Review platforms;android-36 license and download" })
      .click();
    await expect.element(page.getByText(offer.licenseText)).toBeVisible();
    expect(request).toHaveBeenCalledTimes(1);
    await page
      .getByRole("button", { name: "Accept platforms;android-36 terms and install" })
      .click();
    expect(request).toHaveBeenLastCalledWith({
      kind: "setup-install",
      acceptance: {
        artifactId: offer.artifactId,
        version: offer.version,
        sourceUrl: offer.sourceUrl,
        sha256: offer.sha256,
        licenseTextDigest: offer.licenseTextDigest,
        accepted: true,
      },
    });
  } finally {
    await act(async () => root.unmount());
    container.remove();
  }
});

test("reviewed Temurin offer displays size and GPL terms before exact consent", async () => {
  const offer = {
    artifactId: "android-temurin-jdk17-win32-x64",
    version: "17.0.20.1+1",
    sourceUrl:
      "https://github.com/adoptium/temurin17-binaries/releases/download/jdk-17.0.20.1%2B1/OpenJDK17U-jdk_x64_windows_hotspot_17.0.20.1_1.zip",
    sha256: "e".repeat(64),
    bytes: 190817615,
    licenseText: "Fixture GPLv2 with Classpath Exception terms",
    licenseTextDigest: "f".repeat(64),
    sourceAndNoticesUrl:
      "https://github.com/adoptium/temurin17-binaries/releases/tag/jdk-17.0.20.1%2B1",
  };
  const reviewed = {
    ...setup,
    status: "installed" as const,
    jdk: { state: "missing" as const, offer },
  };
  const request = vi.fn<NativeSetupRequest>(async () => ({ ok: true, setup: reviewed }));
  const container = document.createElement("div");
  document.body.append(container);
  const root = createRoot(container);
  try {
    await act(async () => root.render(<NativeManagedSetup request={request} />));
    await page.getByRole("button", { name: "Review Android command-line tools license" }).click();
    await page.getByRole("button", { name: "Review Temurin 17 terms and download" }).click();
    await expect.element(page.getByText(offer.licenseText)).toBeVisible();
    await expect
      .element(page.getByText("Direct Adoptium download", { exact: false }))
      .toBeVisible();
    expect(request).toHaveBeenCalledTimes(1);
    await page.getByRole("button", { name: "Accept Temurin JDK terms and install" }).click();
    expect(request).toHaveBeenLastCalledWith({
      kind: "setup-install",
      acceptance: {
        artifactId: offer.artifactId,
        version: offer.version,
        sourceUrl: offer.sourceUrl,
        sha256: offer.sha256,
        licenseTextDigest: offer.licenseTextDigest,
        accepted: true,
      },
    });
  } finally {
    await act(async () => root.unmount());
    container.remove();
  }
});
