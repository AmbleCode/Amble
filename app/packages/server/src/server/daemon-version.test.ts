// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import { afterEach, describe, expect, it } from "vitest";
import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";
import {
  DaemonVersionResolutionError,
  resolveDaemonFoundationVersion,
  resolveDaemonVersion,
} from "./daemon-version.js";
import { createTempDirSync, removeTempDirSync } from "../test-utils/temp-dir.js";

const createdDirs: string[] = [];

function createTempDir(): string {
  const dir = createTempDirSync("paseo-daemon-version-", { cleanup: "manual" });
  createdDirs.push(dir);
  return dir;
}

afterEach(() => {
  for (const dir of createdDirs.splice(0, createdDirs.length)) {
    removeTempDirSync(dir);
  }
});

describe("resolveDaemonVersion", () => {
  it("resolves server version by walking up to @getpaseo/server package.json", () => {
    const root = createTempDir();
    writeFileSync(
      path.join(root, "package.json"),
      JSON.stringify({ name: "@getpaseo/server", version: "9.8.7" }),
      "utf8",
    );
    const nestedDir = path.join(root, "dist", "server");
    mkdirSync(nestedDir, { recursive: true });

    const moduleUrl = pathToFileURL(path.join(nestedDir, "index.js")).href;
    expect(resolveDaemonVersion(moduleUrl, {})).toBe("9.8.7");
    expect(resolveDaemonVersion(moduleUrl, { PASEO_DESKTOP_MANAGED: "1" })).toBe("9.8.7");
    expect(
      resolveDaemonVersion(moduleUrl, {
        PASEO_DESKTOP_MANAGED: "1",
        LYRE_APP_VERSION: "  ",
      }),
    ).toBe("9.8.7");
  });

  it("reports the owning Amble Desktop release when LYRE_APP_VERSION is set", () => {
    const root = createTempDir();
    writeFileSync(
      path.join(root, "package.json"),
      JSON.stringify({ name: "@getpaseo/server", version: "9.8.7" }),
      "utf8",
    );
    const nestedDir = path.join(root, "dist", "server");
    mkdirSync(nestedDir, { recursive: true });
    const moduleUrl = pathToFileURL(path.join(nestedDir, "index.js")).href;
    expect(resolveDaemonVersion(moduleUrl, { LYRE_APP_VERSION: "0.1.2" })).toBe("0.1.2");
    expect(resolveDaemonFoundationVersion(moduleUrl)).toBe("9.8.7");
  });

  it("reads the Amble release version from workspace amble-version.json before @getpaseo/server", () => {
    const root = createTempDir();
    mkdirSync(path.join(root, "packages", "server", "dist", "server"), { recursive: true });
    mkdirSync(path.join(root, "packages", "app"), { recursive: true });
    writeFileSync(
      path.join(root, "packages", "server", "package.json"),
      JSON.stringify({ name: "@getpaseo/server", version: "0.19.0-beta.1" }),
      "utf8",
    );
    writeFileSync(
      path.join(root, "packages", "app", "amble-version.json"),
      JSON.stringify({ version: "0.2.5", androidVersionCode: 205 }),
      "utf8",
    );

    const moduleUrl = pathToFileURL(
      path.join(root, "packages", "server", "dist", "server", "index.js"),
    ).href;
    expect(resolveDaemonVersion(moduleUrl, {})).toBe("0.2.5");
    expect(resolveDaemonFoundationVersion(moduleUrl)).toBe("0.19.0-beta.1");
  });

  it.each(["0.1.2", "0.2.0-beta.1"])(
    "reports the owning Amble Desktop release %s instead of the foundation package version",
    (version) => {
      const root = createTempDir();
      writeFileSync(
        path.join(root, "package.json"),
        JSON.stringify({ name: "@getpaseo/server", version: "0.8.0" }),
      );
      const moduleUrl = pathToFileURL(path.join(root, "index.js")).href;
      expect(
        resolveDaemonVersion(moduleUrl, {
          PASEO_DESKTOP_MANAGED: "1",
          LYRE_APP_VERSION: version,
        }),
      ).toBe(version);
    },
  );

  it("throws when @getpaseo/server package metadata cannot be resolved", () => {
    const root = createTempDir();
    writeFileSync(
      path.join(root, "package.json"),
      JSON.stringify({ name: "not-getpaseo-server", version: "1.2.3" }),
      "utf8",
    );
    const nestedDir = path.join(root, "dist", "server");
    mkdirSync(nestedDir, { recursive: true });

    const moduleUrl = pathToFileURL(path.join(nestedDir, "index.js")).href;
    expect(() => resolveDaemonVersion(moduleUrl, {})).toThrow(DaemonVersionResolutionError);
  });

  it("throws when @getpaseo/server version is missing", () => {
    const root = createTempDir();
    writeFileSync(
      path.join(root, "package.json"),
      JSON.stringify({ name: "@getpaseo/server" }),
      "utf8",
    );
    const nestedDir = path.join(root, "dist", "server");
    mkdirSync(nestedDir, { recursive: true });

    const moduleUrl = pathToFileURL(path.join(nestedDir, "index.js")).href;
    expect(() => resolveDaemonVersion(moduleUrl, {})).toThrow(DaemonVersionResolutionError);
  });
});
