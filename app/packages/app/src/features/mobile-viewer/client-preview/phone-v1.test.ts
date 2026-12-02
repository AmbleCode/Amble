import { readFileSync } from "node:fs";
import path from "node:path";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { phonePreviewV1Unavailable, PHONE_PROJECT_PREVIEW_V1_ENABLED } from "./phone-v1";

const ENV_KEY = "EXPO_PUBLIC_AMBLE_QA_PHONE_PREVIEW";
const originalEnv = process.env[ENV_KEY];

beforeEach(() => {
  vi.resetModules();
});

afterEach(() => {
  if (originalEnv === undefined) {
    delete process.env[ENV_KEY];
  } else {
    process.env[ENV_KEY] = originalEnv;
  }
  vi.resetModules();
});

test("phone project and shared-app preview are available without a build flag", async () => {
  delete process.env[ENV_KEY];
  const preview = await import("./phone-v1");
  expect(preview.PHONE_PROJECT_PREVIEW_V1_ENABLED).toBe(true);
  expect(preview.PHONE_SHARED_APP_V1_ENABLED).toBe(true);
  for (const platform of ["android", "ios"]) {
    expect(preview.phonePreviewV1Unavailable(platform, "project")).toBe(false);
    expect(preview.phonePreviewV1Unavailable(platform, "shared-app")).toBe(false);
  }
  for (const platform of ["web", "windows", "macos"]) {
    expect(phonePreviewV1Unavailable(platform, "project")).toBe(false);
    expect(phonePreviewV1Unavailable(platform, "shared-app")).toBe(false);
  }
});

test("the explicit release flag enables both phone preview gates", async () => {
  delete process.env[ENV_KEY];
  process.env[ENV_KEY] = "1";
  const qa = await import("./phone-v1");
  expect(qa.PHONE_PROJECT_PREVIEW_V1_ENABLED).toBe(true);
  expect(qa.PHONE_SHARED_APP_V1_ENABLED).toBe(true);
  for (const platform of ["android", "ios"]) {
    expect(qa.phonePreviewV1Unavailable(platform, "project")).toBe(false);
    expect(qa.phonePreviewV1Unavailable(platform, "shared-app")).toBe(false);
  }
});

test("an explicit rollback disables phone preview while preserving desktop availability", async () => {
  process.env[ENV_KEY] = "0";
  const preview = await import("./phone-v1");
  for (const platform of ["android", "ios"]) {
    expect(preview.phonePreviewV1Unavailable(platform, "project")).toBe(true);
    expect(preview.phonePreviewV1Unavailable(platform, "shared-app")).toBe(true);
  }
  expect(preview.phonePreviewV1Unavailable("web", "project")).toBe(false);
  expect(preview.phonePreviewV1Unavailable("web", "shared-app")).toBe(false);
});

test("the production profile ships phone preview enabled and states it explicitly", () => {
  const easJsonPath = path.join(__dirname, "../../../../eas.json");
  const eas = JSON.parse(readFileSync(easJsonPath, "utf8")) as {
    build: Record<string, { env?: Record<string, string>; extends?: string }>;
  };
  // The listing advertises interactive phone preview, so a production build that
  // silently shipped the gates off would misdescribe the submitted binary.
  expect(eas.build.production.env?.[ENV_KEY]).toBe("1");

  // Every release profile must state the value rather than inherit it, so a
  // store build can never end up with an unset or unexpected flag.
  const releaseProfiles = Object.entries(eas.build).filter(([name]) => name !== "development");
  expect(releaseProfiles.length).toBeGreaterThan(0);
  for (const [name, profile] of releaseProfiles) {
    const inheritsProduction = profile.extends === "production";
    expect(
      profile.env?.[ENV_KEY] ??
        (inheritsProduction ? eas.build.production.env?.[ENV_KEY] : undefined),
      `${name} must resolve the phone preview flag explicitly`,
    ).toBe("1");
  }

  expect(PHONE_PROJECT_PREVIEW_V1_ENABLED).toBe(process.env[ENV_KEY] !== "0");
});
