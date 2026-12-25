import { afterEach, describe, expect, test } from "vitest";
import { mkdirSync, realpathSync, symlinkSync, writeFileSync } from "node:fs";
import path from "node:path";
import {
  openCodeAccountEnv,
  openCodeCliIdentity,
  openCodeDataHome,
  openCodeHomeKey,
  selectedOpenCodeAccountEnv,
  createOpenCodeContinuationResolver,
  checkedOpenCodeSession,
  openCodeAccountFailure,
} from "./index.js";
import { createTempDirSync, removeTempDirSync } from "../../../../test-utils/temp-dir.js";

const fixtures: string[] = [];
afterEach(() => {
  for (const fixtureRoot of fixtures.splice(0)) removeTempDirSync(fixtureRoot);
});
function fixture() {
  const root = realpathSync(createTempDirSync("amble-opencode-accounts-", { cleanup: "manual" }));
  fixtures.push(root);
  const project = path.join(root, "project");
  mkdirSync(project);
  const home = path.join(root, "cli-account-11111111-1111-4111-8111-111111111111");
  const env = openCodeAccountEnv(home, "openai");
  mkdirSync(openCodeDataHome(env), { recursive: true });
  writeFileSync(path.join(openCodeDataHome(env), "opencode.db"), "fixture, not a live database");
  return { root, project, home, env, homeKey: openCodeHomeKey(openCodeDataHome(env)) };
}

describe("OpenCode native account boundary", () => {
  test("native failures retain only fixed quota/auth classifications and no native payload", () => {
    for (const error of [
      {
        name: "APIError",
        data: { statusCode: 429, message: "fixture-private-path fixture-secret" },
      },
      {
        name: "APIError",
        data: { statusCode: 401, message: "fixture-private-path fixture-secret" },
      },
      new Error("fixture-private-path fixture-secret"),
    ]) {
      const message = openCodeAccountFailure(error);
      expect(message).not.toMatch(/fixture-private-path|fixture-secret/);
      expect(message).toContain("OPENCODE_ACCOUNT_RUNTIME_FAILED");
    }
    expect(openCodeAccountFailure({ statusCode: 429 })).toContain("rate limit reached (429)");
    expect(openCodeAccountFailure("insufficient_quota private-secret")).toContain(
      "quota exceeded (429)",
    );
    expect(openCodeAccountFailure({ statusCode: 401 })).toContain("authentication failed (401)");
    expect(openCodeAccountFailure("Authentication required. private-secret")).toContain(
      "authentication failed (401)",
    );
  });
  test("pins selected login roots after session overlays without changing the daemon", () => {
    const { home, env } = fixture();
    const parent = { ...env, OPENAI_API_KEY: "fixture-ambient", CUSTOM_API_KEY: "fixture-custom" };
    const selected = selectedOpenCodeAccountEnv(parent, {
      XDG_DATA_HOME: "wrong",
      OPENCODE_AUTH_CONTENT: "fixture-only",
      OPENCODE_CONFIG_DIR: "wrong",
      AMBLE_OPENCODE_ACCOUNT_HOME: "wrong",
      CUSTOM_API_KEY: "fixture-overlay",
      PATH: "fixture-path",
    });
    expect(selected.XDG_DATA_HOME).toBe(path.join(home, "data"));
    expect(selected.OPENCODE_CONFIG_DIR).toBe(path.join(home, "config", "opencode"));
    expect(selected.OPENCODE_CONFIG_CONTENT).toBe('{"enabled_providers":["openai"]}');
    expect(selected.OPENAI_API_KEY).toBe("");
    expect(selected.OPENCODE_AUTH_CONTENT).toBe("");
    expect(selected.CUSTOM_API_KEY).toBe("");
    expect(selected.PATH).toBe("fixture-path");
    expect(parent.OPENAI_API_KEY).toBe("fixture-ambient");
  });
  test("requires a service and separates login identity from arbitrary API credentials", () => {
    const { env, homeKey } = fixture();
    expect(openCodeCliIdentity(env)).toEqual({
      cliAccountSource: "opencode",
      cliAccountKey: homeKey,
      cliAccountService: "openai",
    });
    expect(openCodeCliIdentity({ XDG_DATA_HOME: env.XDG_DATA_HOME })).toBeUndefined();
    expect(openCodeCliIdentity(env, "anthropic")).toBeUndefined();
    expect(openCodeCliIdentity({ ...env, OPENAI_API_KEY: "fixture" })).toBeUndefined();
    expect(openCodeCliIdentity({ ...env, CUSTOM_API_KEY: "fixture" })).toBeUndefined();
    expect(
      openCodeCliIdentity({ ...env, OPENAI_BASE_URL: "https://fixture.invalid" }),
    ).toBeUndefined();
    expect(openCodeCliIdentity({ ...env, OPENCODE_AUTH_CONTENT: "{}" })).toBeUndefined();
    expect(openCodeCliIdentity({ ...env, OPENCODE_CONFIG_CONTENT: "{}" })).toBeUndefined();
    const direct = selectedOpenCodeAccountEnv(env, {
      AMBLE_DIRECT_OPENCODE_PROVIDER: "openai",
      OPENAI_API_KEY: "fixture-direct",
      XDG_DATA_HOME: "wrong",
    });
    expect(direct.OPENAI_API_KEY).toBe("fixture-direct");
    expect(direct.XDG_DATA_HOME).toBe(env.XDG_DATA_HOME);
    expect(openCodeCliIdentity(direct)).toBeUndefined();
  });
  test("resolves only a known canonical database without reading or copying credentials/history", async () => {
    const { env, homeKey, project, root } = fixture();
    const resolve = createOpenCodeContinuationResolver(() => [{ env }], {
      managedAccountRoot: root,
    });
    const storage = await resolve({ homeKey, sessionId: "ses_native123", cwd: project });
    expect(storage.database).toBe(path.join(openCodeDataHome(env), "opencode.db"));
    expect(storage.env).toEqual(env);
    await expect(
      resolve({ homeKey: "a".repeat(64), sessionId: "ses_native123", cwd: project }),
    ).rejects.toThrow("OPENCODE_ACCOUNT_CONTINUATION_UNAVAILABLE");
    await expect(resolve({ homeKey, sessionId: "../ses_native123", cwd: project })).rejects.toThrow(
      "OPENCODE_ACCOUNT_CONTINUATION_UNAVAILABLE",
    );
    const removed = createOpenCodeContinuationResolver(() => [], { managedAccountRoot: root });
    expect((await removed({ homeKey, sessionId: "ses_native123", cwd: project })).database).toBe(
      storage.database,
    );
  });
  test("denies database traversal, memory storage and escaped managed data junctions", async () => {
    const { env, homeKey, project, root } = fixture();
    const outside = path.join(root, "outside.db");
    writeFileSync(outside, "fixture");
    for (const database of [outside, ":memory:", "../../outside.db"])
      await expect(
        createOpenCodeContinuationResolver(() => [{ env: { ...env, OPENCODE_DB: database } }])({
          homeKey,
          sessionId: "ses_native",
          cwd: project,
        }),
      ).rejects.toThrow("OPENCODE_ACCOUNT_CONTINUATION_UNAVAILABLE");
    const escapedHome = path.join(root, "escaped");
    mkdirSync(path.join(escapedHome, "data"), { recursive: true });
    const escapedEnv = openCodeAccountEnv(escapedHome, "openai");
    symlinkSync(openCodeDataHome(env), openCodeDataHome(escapedEnv), "junction");
    await expect(
      createOpenCodeContinuationResolver(() => [{ env: escapedEnv }])({
        homeKey: openCodeHomeKey(openCodeDataHome(escapedEnv)),
        sessionId: "ses_native",
        cwd: project,
      }),
    ).rejects.toThrow("OPENCODE_ACCOUNT_CONTINUATION_UNAVAILABLE");
  });
  test("checks the exact native session and canonical project before mutation", async () => {
    const { project, root } = fixture();
    const other = path.join(root, "other");
    mkdirSync(other);
    const alias = path.join(root, "project-alias");
    symlinkSync(project, alias, "junction");
    await expect(
      checkedOpenCodeSession({ id: "ses_native", directory: alias }, "ses_native", project),
    ).resolves.toBeUndefined();
    for (const session of [
      { id: "ses_wrong", directory: project },
      { id: "ses_native", directory: other },
      { id: "ses_native" },
    ])
      await expect(checkedOpenCodeSession(session, "ses_native", project)).rejects.toThrow(
        "OPENCODE_ACCOUNT_CONTINUATION_UNAVAILABLE",
      );
    await expect(
      checkedOpenCodeSession(
        { id: "ses_native", directory: "private-path" },
        "ses_native",
        project,
      ),
    ).rejects.not.toThrow("private-path");
  });
});
