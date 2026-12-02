// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { _electron as electron, expect } from "playwright/test";

const root = await mkdtemp(path.join(tmpdir(), "paseo-window-startup-"));
const showWhenReadyPath = fileURLToPath(
  new URL("../dist/window/show-when-ready.js", import.meta.url),
);
const rendererRecoveryPath = fileURLToPath(
  new URL("../dist/window/renderer-recovery.js", import.meta.url),
);
const startupPath = fileURLToPath(new URL("../dist/desktop-startup.js", import.meta.url));
const passthroughPath = fileURLToPath(
  new URL("../dist/daemon/cli/passthrough.js", import.meta.url),
);

async function launchDesktopWindow({ updated = false } = {}) {
  const main = path.join(root, "main.cjs");
  await writeFile(
    main,
    `const { app, BrowserWindow } = require("electron");
     const { showWindowWhenReady } = require(${JSON.stringify(showWhenReadyPath)});
     const { reloadWhenRendererExits } = require(${JSON.stringify(rendererRecoveryPath)});
     const { runDesktopStartup } = require(${JSON.stringify(startupPath)});
     const { parsePassthroughCliArgs } = require(${JSON.stringify(passthroughPath)});
     app.setPath("userData", ${JSON.stringify(path.join(root, "user-data"))});
     runDesktopStartup({
       hasPendingGuiLaunchRequest: false,
       runCliPassthroughIfRequested: async () => {
         // Remove this harness script to match an installed executable's argv.
         global.cliArgs = parsePassthroughCliArgs({
           argv: process.argv.filter((arg) => arg !== __filename),
           isDefaultApp: false,
           forceCli: false,
         });
         return global.cliArgs !== null;
       },
       inheritLoginShellEnv: () => {},
       bootstrapGui: async () => {
         await app.whenReady();
         const win = global.mainWindow = new BrowserWindow({ show: false, paintWhenInitiallyHidden: false });
         showWindowWhenReady(win, { showOnLoad: true });
         reloadWhenRendererExits(win);
         await win.loadURL("data:text/html,<h1>Desktop ready</h1>");
         global.visibleAfterLoad = win.isVisible();
       },
     });`,
  );
  const env = Object.fromEntries(
    Object.entries(process.env).filter(
      ([key]) => !["ELECTRON_RUN_AS_NODE", "LYRE_DESKTOP_CLI", "PASEO_DESKTOP_CLI"].includes(key),
    ),
  );
  const displayArgs = process.platform === "linux" ? ["--ozone-platform=x11", "--disable-gpu"] : [];
  return electron.launch({
    args: ["--no-sandbox", ...displayArgs, main, ...(updated ? ["--updated"] : [])],
    env,
  });
}

async function expectLoadedDesktopIsShown(desktop) {
  await expect.poll(() => desktop.evaluate(() => global.cliArgs)).toBeNull();
  await expect.poll(() => desktop.evaluate(() => global.visibleAfterLoad)).toBe(true);
  const page = await desktop.firstWindow();
  await expect(page.getByRole("heading", { name: "Desktop ready" })).toBeVisible();
}

function rendererPid(desktop) {
  return desktop.evaluate(() => global.mainWindow.webContents.getOSProcessId());
}

async function expectDesktopReloadsAfterRendererIsTerminated(desktop) {
  const terminated = await rendererPid(desktop);
  process.kill(terminated, "SIGTERM");
  await expect.poll(() => rendererPid(desktop), { timeout: 15_000 }).not.toBe(terminated);
  await expect
    .poll(
      () =>
        desktop.evaluate(() =>
          global.mainWindow.webContents.executeJavaScript("document.body.textContent"),
        ),
      { timeout: 15_000 },
    )
    .toBe("Desktop ready");
}

let desktop;
try {
  desktop = await launchDesktopWindow();
  await expectLoadedDesktopIsShown(desktop);
  console.log("Loaded desktop is visible without hidden compositor frames");
  await expectDesktopReloadsAfterRendererIsTerminated(desktop);
  console.log("Desktop reloads its window after the renderer is terminated");
  await desktop.close();
  desktop = undefined;
  desktop = await launchDesktopWindow({ updated: true });
  await expectLoadedDesktopIsShown(desktop);
  console.log("Amble updater relaunch opens a visible window instead of CLI passthrough");
} finally {
  await desktop?.close();
  await rm(root, { recursive: true, force: true });
}
