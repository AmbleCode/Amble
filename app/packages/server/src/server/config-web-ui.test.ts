// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import { mkdir, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, test } from "vitest";

import { loadConfig } from "./config.js";
import { createTempDir, removeTempDir } from "../test-utils/temp-dir.js";

const roots: string[] = [];
async function createAmbleHome(config: unknown): Promise<string> {
  const root = await createTempDir("amble-config-web-ui-", { cleanup: "manual" });
  roots.push(root);
  const ambleHome = path.join(root, ".amble");
  await mkdir(ambleHome, { recursive: true });
  await writeFile(path.join(ambleHome, "config.json"), JSON.stringify(config, null, 2));
  return ambleHome;
}

function expectBundledWebUiDistDir(distDir: string | null): void {
  expect(distDir).not.toBeNull();
  expect(path.isAbsolute(distDir ?? "")).toBe(true);
  expect(distDir?.endsWith(path.join("packages", "server", "dist", "server", "web-ui"))).toBe(true);
}

describe("daemon web UI config", () => {
  afterEach(async () => {
    await Promise.all(roots.splice(0).map((root) => removeTempDir(root)));
  });

  test("web UI is disabled by default", async () => {
    const home = await createAmbleHome({ version: 1 });

    const config = loadConfig(home, { env: {} });

    expect(config.webUi.enabled).toBe(false);
    expectBundledWebUiDistDir(config.webUi.distDir);
  });

  test("enables web UI from persisted config", async () => {
    const home = await createAmbleHome({
      version: 1,
      features: { webUi: { enabled: true } },
    });

    const config = loadConfig(home, { env: {} });

    expect(config.webUi.enabled).toBe(true);
    expectBundledWebUiDistDir(config.webUi.distDir);
  });

  test("AMBLE_WEB_UI_ENABLED overrides persisted setting", async () => {
    const home = await createAmbleHome({
      version: 1,
      features: { webUi: { enabled: true } },
    });

    const config = loadConfig(home, { env: { AMBLE_WEB_UI_ENABLED: "false" } });

    expect(config.webUi.enabled).toBe(false);
  });

  test("AMBLE_WEB_UI_ENABLED=true enables web UI", async () => {
    const home = await createAmbleHome({ version: 1 });

    const config = loadConfig(home, { env: { AMBLE_WEB_UI_ENABLED: "true" } });

    expect(config.webUi.enabled).toBe(true);
  });

  test("CLI web UI enable override wins over env and persisted config", async () => {
    const home = await createAmbleHome({
      version: 1,
      features: { webUi: { enabled: false } },
    });

    const config = loadConfig(home, {
      env: { AMBLE_WEB_UI_ENABLED: "false" },
      cli: { webUiEnabled: true },
    });

    expect(config.webUi.enabled).toBe(true);
  });

  test("CLI web UI disable override wins over env and persisted config", async () => {
    const home = await createAmbleHome({
      version: 1,
      features: { webUi: { enabled: true } },
    });

    const config = loadConfig(home, {
      env: { AMBLE_WEB_UI_ENABLED: "true" },
      cli: { webUiEnabled: false },
    });

    expect(config.webUi.enabled).toBe(false);
  });

  test("resolves AMBLE_WEB_UI_DIST_DIR as absolute path", async () => {
    const home = await createAmbleHome({ version: 1 });
    const distDir = path.join(os.tmpdir(), "amble-web-ui-dist");

    const config = loadConfig(home, { env: { AMBLE_WEB_UI_DIST_DIR: distDir } });

    expect(config.webUi.distDir).toBe(path.resolve(distDir));
  });

  test("resolves relative persisted distDir against AMBLE_HOME", async () => {
    const home = await createAmbleHome({
      version: 1,
      features: { webUi: { distDir: "web-ui-dist" } },
    });

    const config = loadConfig(home, { env: {} });

    expect(config.webUi.distDir).toBe(path.join(home, "web-ui-dist"));
  });

  test("AMBLE_WEB_UI_DIST_DIR overrides persisted distDir", async () => {
    const home = await createAmbleHome({
      version: 1,
      features: { webUi: { distDir: "/persisted/dist" } },
    });
    const envDir = path.join(os.tmpdir(), "env-dist");

    const config = loadConfig(home, { env: { AMBLE_WEB_UI_DIST_DIR: envDir } });

    expect(config.webUi.distDir).toBe(path.resolve(envDir));
  });
});
