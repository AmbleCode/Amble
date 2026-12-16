import { execFileSync, spawnSync } from "node:child_process";
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it, onTestFinished } from "vitest";
import { readBuildClients } from "./build-clients.js";

const scripts = fileURLToPath(new URL("../../../scripts/", import.meta.url));

/** A throwaway copy of the scripts, so nothing is written into the real `dist`. */
function sandbox() {
  const root = mkdtempSync(join(tmpdir(), "amble-build-clients-"));
  onTestFinished(() => rmSync(root, { recursive: true, force: true }));
  mkdirSync(join(root, "scripts"));
  for (const name of [
    "write-build-clients.mjs",
    "check-build-clients.mjs",
    "build-client-variables.mjs",
  ])
    copyFileSync(join(scripts, name), join(root, "scripts", name));
  return {
    file: join(root, "dist/server/features/connections/build-clients.json"),
    resources: join(root, "resources"),
    write: (env: Record<string, string>) =>
      execFileSync(process.execPath, [join(root, "scripts/write-build-clients.mjs")], {
        env,
        encoding: "utf8",
      }),
    check: (env: Record<string, string>) =>
      spawnSync(
        process.execPath,
        [join(root, "scripts/check-build-clients.mjs"), join(root, "resources")],
        { env, encoding: "utf8" },
      ),
  };
}

const env = {
  AMBLE_GITHUB_APP_CLIENT_ID: "example-client",
  AMBLE_GITHUB_APP_SLUG: "example-slug",
  AMBLE_GOOGLE_OAUTH_CLIENT_ID: "example-google",
  AMBLE_GOOGLE_OAUTH_CLIENT_SECRET: "example-google-secret",
  AMBLE_MICROSOFT_OAUTH_CLIENT_ID: "example-microsoft",
};

describe("connection client IDs of a build", () => {
  it("are absent from a build without the release variables", () => {
    const build = sandbox();
    build.write({});
    expect(existsSync(build.file)).toBe(false);
    expect(readBuildClients(build.file)).toEqual({});
  });

  it("are written from the release variables, without printing them", () => {
    const build = sandbox();
    const output = build.write(env);
    expect(output).not.toContain("example-");
    expect(readBuildClients(build.file)).toEqual({
      githubAppClientId: "example-client",
      githubAppSlug: "example-slug",
      googleClientId: "example-google",
      googleClientSecret: "example-google-secret",
      microsoftClientId: "example-microsoft",
    });
  });

  it("do not survive into a later build without the variables", () => {
    const build = sandbox();
    build.write(env);
    build.write({});
    expect(existsSync(build.file)).toBe(false);
  });

  it("ignore an unreadable file or a value of the wrong type", () => {
    const build = sandbox();
    build.write(env);
    writeFileSync(build.file, "not json");
    expect(readBuildClients(build.file)).toEqual({});
    writeFileSync(build.file, JSON.stringify({ githubAppClientId: 7, githubAppSlug: "kept" }));
    expect(readBuildClients(build.file).githubAppClientId).toBeUndefined();
  });

  it("pass the release check only when the packaged app contains them", () => {
    const build = sandbox();
    mkdirSync(build.resources);
    writeFileSync(join(build.resources, "app.asar"), "nothing here");
    expect(build.check(env).status).toBe(1);
    build.write(env);
    copyFileSync(build.file, join(build.resources, "app.asar"));
    expect(build.check(env).status).toBe(0);
    expect(build.check({}).status).toBe(1);
  });
});
