import { expect, test } from "vitest";
import { planStoreSubmission } from "./plan.js";
import type { StoreSubmissionFacts } from "./types.js";

const ready: StoreSubmissionFacts = {
  platform: "android",
  appIdentifier: "net.example.app",
  artifactPath: "/builds/app.aab",
  artifactExists: true,
  fastlaneInstalled: true,
  credentialsPath: "/secrets/play-service-account.json",
  hostPlatform: "win32",
};

test("plans a Google Play upload with the internal track as the safe default", () => {
  const plan = planStoreSubmission(ready);
  expect(plan.status).toBe("ready");
  if (plan.status !== "ready") return;
  expect(plan.command.env).toEqual({ SUPPLY_JSON_KEY: "/secrets/play-service-account.json" });
  expect(plan.command.args).toContain("supply");
  expect(plan.command.args).toContain("--aab");
  expect(plan.command.args).toContain("internal");
  expect(plan.command.args).toContain("draft");
  expect(plan.command.args).toEqual(
    expect.arrayContaining([
      "--skip_upload_metadata",
      "true",
      "--skip_upload_images",
      "true",
      "--skip_upload_screenshots",
      "true",
      "--skip_upload_changelogs",
      "true",
    ]),
  );
});

test("forwards an explicit Google Play track and release status", () => {
  const plan = planStoreSubmission({ ...ready, track: "production", releaseStatus: "completed" });
  expect(plan.status).toBe("ready");
  if (plan.status !== "ready") return;
  expect(plan.command.args).toContain("production");
  expect(plan.command.args).toContain("completed");
});

test("plans an App Store Connect upload on Apple hardware", () => {
  const plan = planStoreSubmission({
    ...ready,
    platform: "ios",
    artifactPath: "/builds/app.ipa",
    credentialsPath: "/secrets/asc-key.json",
    hostPlatform: "darwin",
  });
  expect(plan.status).toBe("ready");
  if (plan.status !== "ready") return;
  expect(plan.command.args).toContain("deliver");
  expect(plan.command.args).toContain("--ipa");
  expect(plan.command.args).toContain("--api_key_path");
});

test("names the missing identifier instead of failing", () => {
  const plan = planStoreSubmission({ ...ready, appIdentifier: null });
  expect(plan).toMatchObject({
    status: "manual",
    reason: expect.stringContaining("identifier"),
  });
});

test("points at a Mac when a non-Mac host tries to upload iOS", () => {
  const plan = planStoreSubmission({
    ...ready,
    platform: "ios",
    artifactPath: "/builds/app.ipa",
    credentialsPath: "/secrets/asc-key.json",
    hostPlatform: "win32",
  });
  expect(plan.status).toBe("manual");
  if (plan.status !== "manual") return;
  expect(plan.nextStep).toContain("Mac");
});

test("reports a missing build before a missing tool", () => {
  const plan = planStoreSubmission({
    ...ready,
    artifactPath: null,
    artifactExists: false,
    fastlaneInstalled: false,
  });
  expect(plan.status).toBe("manual");
  if (plan.status !== "manual") return;
  expect(plan.reason).toContain("no signed build");
});

test("reports missing credentials last, naming the store", () => {
  const plan = planStoreSubmission({ ...ready, credentialsPath: null });
  expect(plan.status).toBe("manual");
  if (plan.status !== "manual") return;
  expect(plan.reason).toContain("Google Play");
});
