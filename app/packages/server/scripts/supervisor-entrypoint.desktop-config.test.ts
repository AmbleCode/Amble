import { spawn } from "node:child_process";
import { once } from "node:events";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { expect, test } from "vitest";
import { desktopDaemonListen } from "../src/server/desktop-daemon-listen.js";

test("the supervisor creates a new desktop home's config with the owner pipe", async () => {
  const root = await mkdtemp(path.join(tmpdir(), "amble-supervisor-config-"));
  const home = path.join(root, "home");
  const preloadPath = path.join(root, "stop-worker.mjs");
  // The worker exits at once, so only the supervisor can have written the config.
  await writeFile(
    preloadPath,
    `if (/daemon-worker\\.(ts|js)$/.test(process.argv[1] ?? "")) process.exit(0);`,
  );
  const env = Object.fromEntries(
    Object.entries(process.env).filter(([key]) => !/^(PASEO|LYRE|AMBLE)_/.test(key)),
  );
  const child = spawn(
    process.execPath,
    ["--import", "tsx", fileURLToPath(new URL("./supervisor-entrypoint.ts", import.meta.url))],
    {
      cwd: fileURLToPath(new URL("../../../", import.meta.url)),
      env: {
        ...env,
        HOME: root,
        USERPROFILE: root,
        PASEO_HOME: home,
        AMBLE_HOME: home,
        PASEO_DESKTOP_MANAGED: "1",
        NODE_OPTIONS: `--import=${pathToFileURL(preloadPath).href}`,
      },
      stdio: "ignore",
    },
  );
  const exited = once(child, "exit");
  try {
    await expect
      .poll(async () => readFile(path.join(home, "config.json"), "utf8").catch(() => null), {
        timeout: 20_000,
      })
      .toContain(JSON.stringify(desktopDaemonListen(home)));
  } finally {
    child.kill();
    await exited;
    await rm(root, { recursive: true, force: true, maxRetries: 10 });
  }
}, 30_000);
