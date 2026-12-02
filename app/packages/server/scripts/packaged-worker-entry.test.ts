import { expect, test } from "vitest";
import path from "node:path";
import { packagedReplayWorkerEntry } from "./packaged-worker-entry.js";
test("fixed packaged supervisor selects only its desktop-owned worker entry", () => {
  const archive = path.resolve("fixture", "resources", "app.asar");
  const script = path.join(
    archive,
    "node_modules",
    "@getpaseo",
    "server",
    "dist",
    "scripts",
    "supervisor-entrypoint.js",
  );
  expect(packagedReplayWorkerEntry(script)).toBe(
    path.join(
      archive,
      "dist",
      "features",
      "workspaces",
      "git-replay-runtime",
      "daemon-worker-entry.js",
    ),
  );
});
test("standalone and unpackaged source assemblies retain their existing worker owner", () => {
  expect(
    packagedReplayWorkerEntry(
      path.resolve("app", "packages", "server", "scripts", "supervisor-entrypoint.ts"),
    ),
  ).toBeNull();
  expect(
    packagedReplayWorkerEntry(
      path.resolve(
        "node_modules",
        "@getpaseo",
        "server",
        "dist",
        "scripts",
        "supervisor-entrypoint.js",
      ),
    ),
  ).toBeNull();
});
test("unknown script locations, controls and relative paths never become packaged worker authority", () => {
  const archive = path.resolve("fixture", "resources", "app.asar");
  expect(() => packagedReplayWorkerEntry("relative-script.js")).toThrow("PATH_DENIED");
  expect(() =>
    packagedReplayWorkerEntry(
      path.join(archive, "node_modules", "@getpaseo", "server", "unexpected.js"),
    ),
  ).toThrow("PATH_DENIED");
  for (const control of ["\0", "\r", "\n"]) {
    expect(() => packagedReplayWorkerEntry(path.resolve(`line${control}script.js`))).toThrow(
      "PATH_DENIED",
    );
  }
});
