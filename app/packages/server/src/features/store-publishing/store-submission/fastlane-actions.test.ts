import { expect, test } from "vitest";
import {
  FastlaneActionIdSchema,
  FastlaneParameterNameSchema,
  StoreActionGroupSchema,
} from "@getpaseo/protocol/store-submission";
import {
  assertDeclaredParameters,
  buildFastlaneActionCommand,
  getFastlaneAction,
  listFastlaneActionCatalog,
  listFastlaneActions,
  summarizeActionValue,
  validateFastlaneActionRequest,
  type FastlaneActionContext,
} from "./fastlane-actions.js";

const context: FastlaneActionContext = {
  appIdentifier: "net.example.app",
  artifactPath: "/proj/android/app/build/outputs/bundle/release/app-release.aab",
  credentialsPaths: {
    "play-service-account": "/proj/.lyre/store/play-service-account.json",
    "asc-api-key": "/proj/.lyre/store/asc-api-key.json",
    "match-password": "/proj/.lyre/store/match-password",
  },
  secretValues: { "match-password": "super-secret" },
  signingRepo: { url: "git@example.com:certs.git", branch: "main" },
};

test("every protocol action id has exactly one registry entry", () => {
  const registry = listFastlaneActions()
    .map((action) => action.id)
    .sort();
  expect(registry).toEqual([...FastlaneActionIdSchema.options].sort());
});

test("refuses an action id that is not in the registry", () => {
  expect(() => getFastlaneAction("sh")).toThrowError(/not one Amble runs/);
  expect(() => getFastlaneAction("ios.match_nuke")).toThrowError(/not one Amble runs/);
});

test("android supply builds a fixed track upload and escalates risk for production", () => {
  const action = getFastlaneAction("android.supply");
  const command = buildFastlaneActionCommand(
    action,
    { track: "internal", releaseStatus: "draft" },
    context,
  );
  expect(command.command).toBe("fastlane");
  expect(command.args).toEqual([
    "supply",
    "--aab",
    context.artifactPath,
    "--package_name",
    "net.example.app",
    "--track",
    "internal",
    "--release_status",
    "draft",
    "--skip_upload_metadata",
    "true",
    "--skip_upload_images",
    "true",
    "--skip_upload_screenshots",
    "true",
    "--skip_upload_changelogs",
    "true",
  ]);
  expect(command.env.SUPPLY_JSON_KEY).toBe(context.credentialsPaths["play-service-account"]);
  expect(action.risk({ track: "internal", releaseStatus: "draft" })).toBe("reversible");
  expect(action.risk({ track: "production", releaseStatus: "completed" })).toBe("irreversible");
});

test("supply requires a track and a release status", () => {
  const action = getFastlaneAction("android.supply");
  expect(() => buildFastlaneActionCommand(action, {}, context)).toThrowError(/track/);
  expect(() => buildFastlaneActionCommand(action, { track: "internal" }, context)).toThrowError(
    /releaseStatus/,
  );
});

test("rejects a parameter the action does not declare", () => {
  const action = getFastlaneAction("ios.precheck");
  expect(() => assertDeclaredParameters(action, { track: "internal" })).toThrowError(
    /does not accept/,
  );
});

test("ios deliver adds submit-for-review only when asked, and marks it irreversible", () => {
  const action = getFastlaneAction("ios.deliver");
  const uploadOnly = buildFastlaneActionCommand(action, {}, context);
  expect(uploadOnly.args).not.toContain("--submit_for_review");
  expect(action.risk({})).toBe("reversible");

  const submit = buildFastlaneActionCommand(action, { submitForReview: true }, context);
  expect(submit.args).toContain("--submit_for_review");
  expect(action.risk({ submitForReview: true })).toBe("irreversible");
});

test("match uses the signing repo and passes the password through the environment", () => {
  const command = getFastlaneAction("ios.match").buildCommand({}, context);
  expect(command.args).toContain("--git_url");
  expect(command.args).toContain("git@example.com:certs.git");
  expect(command.args).toContain("--git_branch");
  expect(command.args).toContain("main");
  // fastlane's MATCH_PASSWORD is the passphrase, not the file path (P43-SEC-03).
  expect(command.env.MATCH_PASSWORD).toBe("super-secret");
  expect(command.args.join(" ")).not.toContain("super-secret");
});

test("match fails closed without the password value, not just the path", () => {
  const noSecret: FastlaneActionContext = { ...context, secretValues: {} };
  expect(() => getFastlaneAction("ios.match").buildCommand({}, noSecret)).toThrowError(
    /match-password/,
  );
});

test("a request is validated before any host probe", () => {
  const action = getFastlaneAction("android.supply");
  expect(() => validateFastlaneActionRequest(action, { track: "internal" })).toThrowError(
    /releaseStatus/,
  );
  expect(() =>
    validateFastlaneActionRequest(action, { track: "internal", releaseStatus: "draft" }),
  ).not.toThrow();
});

test("a missing credential fails closed with a diagnostic", () => {
  const noCredentials: FastlaneActionContext = { ...context, credentialsPaths: {} };
  expect(() =>
    getFastlaneAction("android.supply").buildCommand(
      { track: "internal", releaseStatus: "draft" },
      noCredentials,
    ),
  ).toThrowError(/play-service-account/);
});

test("a missing artifact fails closed for an upload action", () => {
  const noArtifact: FastlaneActionContext = { ...context, artifactPath: null };
  expect(() => getFastlaneAction("ios.pilot").buildCommand({}, noArtifact)).toThrowError(
    /signed build/,
  );
});

test("a missing signing repository fails closed for match", () => {
  const noRepo: FastlaneActionContext = { ...context, signingRepo: null };
  expect(() => getFastlaneAction("ios.match").buildCommand({}, noRepo)).toThrowError(
    /signing repository/,
  );
});

test("the catalog lists every registry action exactly once", () => {
  const ids = listFastlaneActionCatalog()
    .map((entry) => entry.id)
    .sort();
  expect(ids).toEqual([...FastlaneActionIdSchema.options].sort());
  expect(new Set(ids).size).toBe(ids.length);
});

test("every catalog entry is well formed", () => {
  for (const entry of listFastlaneActionCatalog()) {
    expect(StoreActionGroupSchema.options).toContain(entry.group);
    expect(entry.targets).toContain("mobile");
    expect(entry.label.length).toBeGreaterThan(0);
    for (const required of entry.requiredParameters) {
      expect(entry.parameters).toContain(required);
      expect(FastlaneParameterNameSchema.options).toContain(required);
    }
  }
});

test("every catalog entry advertises a platform a client can filter on", () => {
  const catalog = listFastlaneActionCatalog();
  for (const entry of catalog) {
    expect(["ios", "android", "any"]).toContain(entry.platform);
  }
  expect(catalog.find((entry) => entry.id === "screenshots.frame")?.platform).toBe("any");
  expect(catalog.find((entry) => entry.id === "android.supply")?.platform).toBe("android");
  expect(catalog.find((entry) => entry.id === "ios.deliver")?.platform).toBe("ios");
});

test("the catalog advertises exactly the parameters the runner requires", () => {
  const withRequired = listFastlaneActionCatalog().filter(
    (entry) => entry.requiredParameters.length > 0,
  );
  expect(withRequired.map((entry) => entry.id)).toEqual(["android.supply"]);
  expect(withRequired[0]?.requiredParameters).toEqual(["track", "releaseStatus"]);
  const action = getFastlaneAction("android.supply");
  expect(() => buildFastlaneActionCommand(action, {}, context)).toThrowError(/track/);
  expect(() => buildFastlaneActionCommand(action, { track: "internal" }, context)).toThrowError(
    /releaseStatus/,
  );
});

test("no registry action is a shell or source-control escape", () => {
  const banned = ["sh", "ssh", "scp", "download", "reset_git_repo", "push_to_git_remote"];
  for (const action of listFastlaneActions()) {
    expect(banned).not.toContain(action.id);
    expect(action.buildCommand).toBeTypeOf("function");
  }
});

test("a reporting action echoes the answer it read", () => {
  expect(summarizeActionValue("android.track_version_codes", "Reading...\n[41, 42]\n\n")).toBe(
    "[41, 42]",
  );
  expect(summarizeActionValue("ios.latest_testflight_build_number", "Uploaded build\n118\n")).toBe(
    "118",
  );
  expect(summarizeActionValue("android.validate_credentials", "Your key is valid\n")).toBe(
    "Your key is valid",
  );
});

test("an action that changes the store never echoes its output", () => {
  expect(summarizeActionValue("android.supply", "118\n")).toBeUndefined();
  expect(summarizeActionValue("ios.deliver", "118\n")).toBeUndefined();
  expect(summarizeActionValue("ios.precheck", "All checks passed\n")).toBeUndefined();
});

test("a reported value is dropped rather than shortened or trusted", () => {
  // Nothing to report.
  expect(summarizeActionValue("android.track_version_codes", "\n  \n")).toBeUndefined();
  // Too long to be a value: a truncated build number would be a wrong one.
  expect(
    summarizeActionValue("android.track_version_codes", `${"9".repeat(201)}\n`),
  ).toBeUndefined();
  // Key material is never reported, whatever the action.
  expect(
    summarizeActionValue(
      "android.track_version_codes",
      "-----BEGIN PRIVATE KEY-----\nMIIEvQIBADAN\n",
    ),
  ).toBeUndefined();
  expect(
    summarizeActionValue(
      "android.track_version_codes",
      "AIzaSyA1234567890abcdefghijklmnopqrstuv\n",
    ),
  ).toBeUndefined();
  expect(
    summarizeActionValue(
      "android.track_version_codes",
      "eyJhbGciOiJIUzI1NiJ9eyJzdWIiOiIxIn0abcdefghij\n",
    ),
  ).toBeUndefined();
});

test("built-in reporting actions use fastlane run with typed key:value arguments", () => {
  expect(getFastlaneAction("android.validate_credentials").buildCommand({}, context).args).toEqual([
    "run",
    "validate_play_store_json_key",
    `json_key:${context.credentialsPaths["play-service-account"]}`,
  ]);
  expect(
    getFastlaneAction("ios.latest_testflight_build_number").buildCommand({}, context).args,
  ).toEqual([
    "run",
    "latest_testflight_build_number",
    "app_identifier:net.example.app",
    `api_key_path:${context.credentialsPaths["asc-api-key"]}`,
  ]);
  expect(
    getFastlaneAction("android.track_version_codes").buildCommand({ track: "beta" }, context).args,
  ).toContain("track:beta");
});

test("reporting ignores the timing table and parses the actual fastlane result", () => {
  const footer = "\n+------+---------+\n| Step | Time (s) |\nfastlane.tools finished successfully";
  expect(
    summarizeActionValue(
      "ios.latest_testflight_build_number",
      `\u001b[32m[04:00:00]: Result: 118\u001b[0m${footer}`,
    ),
  ).toBe("118");
  expect(
    summarizeActionValue("android.track_version_codes", `[04:00:00]: Result: [41, 42]${footer}`),
  ).toBe("[41, 42]");
  expect(
    summarizeActionValue("android.validate_credentials", `[04:00:00]: Result: true${footer}`),
  ).toBe("Your key is valid");
  expect(
    summarizeActionValue(
      "ios.latest_testflight_build_number",
      `[04:00:00]: account@example.com${footer}`,
    ),
  ).toBeUndefined();
});

test("release notes use staged metadata and never unsupported changelog flags", () => {
  const staged = { ...context, metadataPath: "/private/notes" };
  const supply = getFastlaneAction("android.supply").buildCommand(
    { track: "internal", releaseStatus: "draft", changelog: "Notes", locales: ["fr-FR"] },
    staged,
  );
  expect(supply.args).toContain("--metadata_path");
  expect(supply.args).not.toContain("--changelog");
  const deliver = getFastlaneAction("ios.deliver").buildCommand({ changelog: "Notes" }, staged);
  expect(deliver.args).toContain("--metadata_path");
  expect(deliver.args).not.toContain("--release_notes");
  expect(deliver.args).not.toContain("--languages");
});

test("TestFlight groups use a comma list and external review is explicit", () => {
  const pilot = getFastlaneAction("ios.pilot").buildCommand(
    { changelog: "Test the home screen", groups: ["QA", "Beta"] },
    context,
  );
  expect(pilot.args).toContain("QA,Beta");
  expect(pilot.args).toContain("--distribute_external");
  expect(pilot.args).not.toContain("--testers");
  expect(getFastlaneAction("ios.pilot").risk({ groups: ["QA"] })).toBe("irreversible");
  expect(() =>
    buildFastlaneActionCommand(getFastlaneAction("ios.pilot"), { groups: ["QA"] }, context),
  ).toThrow(/changelog/);
  expect(() =>
    buildFastlaneActionCommand(
      getFastlaneAction("ios.pilot"),
      { testers: ["one@example.com"] },
      context,
    ),
  ).toThrow(/does not accept/);
  expect(
    getFastlaneAction("android.supply").risk({ track: "production", releaseStatus: "inProgress" }),
  ).toBe("irreversible");
});

test("catalog risk is the worst-case risk so older clients retain confirmation guards", () => {
  const rank = { "read-only": 0, reversible: 1, irreversible: 2 };
  const variants = [
    {},
    { groups: ["QA"], changelog: "Test the home screen" },
    { submitForReview: true },
    { track: "production" as const, releaseStatus: "completed" as const },
    { track: "production" as const, releaseStatus: "inProgress" as const },
  ];
  for (const entry of listFastlaneActionCatalog())
    for (const parameters of variants)
      expect(rank[entry.risk]).toBeGreaterThanOrEqual(
        rank[getFastlaneAction(entry.id).risk(parameters)],
      );
  expect(listFastlaneActionCatalog().find((entry) => entry.id === "ios.pilot")?.risk).toBe(
    "irreversible",
  );
});
