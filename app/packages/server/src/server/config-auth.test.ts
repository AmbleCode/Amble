// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { afterEach, describe, expect, test } from "vitest";

import { loadConfig } from "./config.js";
import { isBearerTokenValidAsync } from "./auth.js";
import { createTempDir, removeTempDir } from "../test-utils/temp-dir.js";

const roots: string[] = [];
const CONFIG_PASSWORD_HASH = "$2b$12$OLxyuuP9uLK30Uzc4wQX0O6liuU/Q1t5P2b0Ebf36mULvpVK3DRZW";

async function createAmbleHome(config: unknown): Promise<string> {
  const root = await createTempDir("amble-config-auth-", { cleanup: "manual" });
  roots.push(root);
  const ambleHome = path.join(root, ".amble");
  await mkdir(ambleHome, { recursive: true });
  await writeFile(path.join(ambleHome, "config.json"), JSON.stringify(config, null, 2));
  return ambleHome;
}

describe("daemon auth config", () => {
  afterEach(async () => {
    await Promise.all(roots.splice(0).map((root) => removeTempDir(root)));
  });

  test("loads optional auth password hash from config.json", async () => {
    const ambleHome = await createAmbleHome({
      version: 1,
      daemon: {
        auth: { password: CONFIG_PASSWORD_HASH },
      },
    });

    const config = loadConfig(ambleHome, { env: {} });

    expect(config.auth?.password).toBe(CONFIG_PASSWORD_HASH);
    expect(
      await isBearerTokenValidAsync({ password: config.auth?.password, token: "correct-password" }),
    ).toBe(true);
  });

  test("lets AMBLE_PASSWORD override config.json auth password hash", async () => {
    const ambleHome = await createAmbleHome({
      version: 1,
      daemon: {
        auth: { password: CONFIG_PASSWORD_HASH },
      },
    });

    const config = loadConfig(ambleHome, {
      env: { AMBLE_PASSWORD: "from-env" },
    });

    expect(config.auth?.password).not.toBe(CONFIG_PASSWORD_HASH);
    expect(config.auth?.password).toMatch(/^\$2[aby]\$12\$/);
    expect(
      await isBearerTokenValidAsync({ password: config.auth?.password, token: "from-env" }),
    ).toBe(true);
  });

  test.each([undefined, ""])("treats %j as unset and keeps the persisted hash", async (value) => {
    const ambleHome = await createAmbleHome({
      version: 1,
      daemon: { auth: { password: CONFIG_PASSWORD_HASH } },
    });
    const config = loadConfig(ambleHome, { env: { AMBLE_PASSWORD: value } });
    expect(config.auth).toEqual({ password: CONFIG_PASSWORD_HASH, managedByEnv: false });
  });

  test("leaves auth disabled when AMBLE_PASSWORD is empty and nothing is persisted", async () => {
    const ambleHome = await createAmbleHome({ version: 1 });
    expect(loadConfig(ambleHome, { env: { AMBLE_PASSWORD: "" } }).auth).toBeUndefined();
  });

  test.each([" ", "   ", "\t\n"])(
    "rejects whitespace-only AMBLE_PASSWORD %j instead of running without a password",
    async (value) => {
      const ambleHome = await createAmbleHome({ version: 1 });
      expect(() => loadConfig(ambleHome, { env: { AMBLE_PASSWORD: value } })).toThrow(
        expect.objectContaining({ variable: "AMBLE_PASSWORD", reason: "whitespace_only" }),
      );
    },
  );

  test("accepts a password of exactly 72 UTF-8 bytes", async () => {
    const ambleHome = await createAmbleHome({ version: 1 });
    const config = loadConfig(ambleHome, { env: { AMBLE_PASSWORD: "a".repeat(72) } });
    expect(config.auth?.managedByEnv).toBe(true);
  });

  test("accepts a AMBLE_PASSWORD over 72 UTF-8 bytes", async () => {
    const ambleHome = await createAmbleHome({ version: 1 });
    // Long generated secrets (for example `openssl rand -hex 64`) have always been accepted.
    const config = loadConfig(ambleHome, { env: { AMBLE_PASSWORD: "a".repeat(128) } });
    expect(config.auth?.managedByEnv).toBe(true);
    expect(config.auth?.password).toEqual(expect.any(String));
  });
});
