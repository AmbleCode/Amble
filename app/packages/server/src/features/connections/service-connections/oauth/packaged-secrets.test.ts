import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { describe, expect, it, onTestFinished } from "vitest";
import { PACKAGED_OAUTH_CLIENT_SECRETS } from "./packaged-secrets.js";

interface StampModule {
  stampOAuthClientSecrets(options: {
    packageRoot: string;
    env: Record<string, string>;
    log: (line: string) => void;
  }): boolean;
}

describe("packaged OAuth client secrets", () => {
  const script = path.resolve(__dirname, "../../../../../scripts/stamp-oauth-client-secrets.mjs");
  const load = () => import(pathToFileURL(script).href) as Promise<StampModule>;
  function build() {
    const packageRoot = mkdtempSync(path.join(tmpdir(), "amble-oauth-stamp-"));
    onTestFinished(() => rmSync(packageRoot, { recursive: true, force: true }));
    const directory = path.join(
      packageRoot,
      "dist/server/features/connections/service-connections/oauth",
    );
    mkdirSync(directory, { recursive: true });
    const target = path.join(directory, "packaged-secrets.js");
    writeFileSync(target, "export const PACKAGED_OAUTH_CLIENT_SECRETS = {};\n");
    return { packageRoot, target };
  }

  it("is empty in source", () => {
    expect(PACKAGED_OAUTH_CLIENT_SECRETS).toEqual({});
  });
  it("leaves the compiled module alone without the variable", async () => {
    const { packageRoot, target } = build();
    const { stampOAuthClientSecrets } = await load();
    expect(stampOAuthClientSecrets({ packageRoot, env: {}, log: () => {} })).toBe(false);
    expect(readFileSync(target, "utf8")).toBe("export const PACKAGED_OAUTH_CLIENT_SECRETS = {};\n");
  });
  it("writes the value into the compiled module and never logs it", async () => {
    const { packageRoot, target } = build();
    const { stampOAuthClientSecrets } = await load();
    const lines: string[] = [];
    const value = ["synthetic", "value"].join("-");
    expect(
      stampOAuthClientSecrets({
        packageRoot,
        env: { AMBLE_GOOGLE_OAUTH_CLIENT_SECRET: value },
        log: (line) => lines.push(line),
      }),
    ).toBe(true);
    expect(readFileSync(target, "utf8")).toBe(
      `export const PACKAGED_OAUTH_CLIENT_SECRETS = {"google":"${value}"};\n`,
    );
    expect(lines.join("\n")).not.toContain(value);
  });
  it("refuses a malformed value without echoing it", async () => {
    const { packageRoot } = build();
    const { stampOAuthClientSecrets } = await load();
    expect(() =>
      stampOAuthClientSecrets({
        packageRoot,
        env: { AMBLE_GOOGLE_OAUTH_CLIENT_SECRET: "two words" },
        log: () => {},
      }),
    ).toThrow(/^AMBLE_GOOGLE_OAUTH_CLIENT_SECRET is not a single printable value\.$/);
  });
});
