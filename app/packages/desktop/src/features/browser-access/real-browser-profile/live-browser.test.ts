// Opt-in smoke test against a real installed Chromium browser. It uses an empty throwaway
// profile directory, never the person's real profile.
//   AMBLE_REAL_BROWSER_SMOKE=1 npx vitest run src/features/browser-access/real-browser-profile/live-browser.test.ts
import { existsSync, mkdtempSync, rmSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { launchRealProfileBrowser } from "./launcher.js";
import { RealTabRegistry } from "./tab-registry.js";

const CANDIDATES = [
  "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe",
  "C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe",
  "C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe",
  "C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe",
  "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
  "/usr/bin/google-chrome",
  "/usr/bin/chromium",
];
const executable = CANDIDATES.find((candidate) => existsSync(candidate));
const enabled = process.env.AMBLE_REAL_BROWSER_SMOKE === "1" && executable !== undefined;

describe.skipIf(!enabled)("real browser smoke", () => {
  it("launches the real binary, drives a tab over DevTools and cleans up", async () => {
    const dir = mkdtempSync(path.join(os.tmpdir(), "amble-live-"));
    const handle = await launchRealProfileBrowser({
      executable: executable!,
      userDataDir: dir,
      timeoutMs: 45_000,
    });
    const registry = new RealTabRegistry();
    try {
      const browserId = await registry.open({
        serverId: "srv",
        workspaceId: "ws",
        url: "about:blank",
        httpUrl: handle.httpUrl,
      });
      const contents = registry.getTabContents(browserId)!;
      expect(await contents.executeJavaScript("1 + 2")).toBe(3);
      await contents.executeJavaScript("document.title = 'amble-live'");
      expect(await contents.executeJavaScript("document.title")).toBe("amble-live");
      const frame = await contents.captureFrame(new AbortController().signal);
      expect(frame.getSize().width).toBeGreaterThan(0);
      expect(await registry.resize(browserId, 800, 600)).toBe(true);
      expect(await registry.close(browserId)).toBe(true);
    } finally {
      await registry.closeAll();
      await handle.stop();
      rmSync(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 300 });
    }
  }, 90_000);
});
