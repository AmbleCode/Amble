import { mkdtempSync, writeFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { chromium } from "@playwright/test";
import { expect, test, vi } from "vitest";
vi.mock("electron", () => ({}));
vi.mock("electron-log/main", () => ({ default: {} }));
import { capturePageHtml } from "../electron-capture-window.js";

interface CaptureTestWindow extends Window {
  messages: unknown[][];
  listeners: Record<string, (event: null, packet: unknown) => void>;
}

const harness = `<script>
window.messages = []; window.listeners = {}; window.denyDisplay = false;
window.__ipc = { on: (name, fn) => window.listeners[name] = fn,
  send: (name, value) => window.messages.push([name, value]) };
const sourceCanvas = document.createElement("canvas");
sourceCanvas.width = 320; sourceCanvas.height = 200;
sourceCanvas.getContext("2d").fillStyle = "#00ff00";
sourceCanvas.getContext("2d").fillRect(0, 0, 320, 200);
window.normalStream = sourceCanvas.captureStream(30);
navigator.mediaDevices.getDisplayMedia = async () => {
  if (window.denyDisplay) throw new Error("secure-desktop"); return window.normalStream;
};
</script>`;

async function fixture(owner = true, initiallySecure = false) {
  const directory = mkdtempSync(join(tmpdir(), "amble-owner-capture-"));
  const html = capturePageHtml({}, [], false, false, false, false, owner).replace(
    'const { ipcRenderer } = require("electron");',
    "const ipcRenderer = window.__ipc;",
  );
  const file = join(directory, "capture.html");
  writeFileSync(
    file,
    html.replace("<script>", `${harness}<script>window.denyDisplay = ${initiallySecure};`),
  );
  const browser = await chromium.launch({ headless: true });
  const page = await browser.newPage({ viewport: { width: 480, height: 320 } });
  await page.goto(pathToFileURL(file).href);
  const secure = async (enabled: boolean) =>
    page.evaluate((value) => {
      const rgba = new Uint8Array(320 * 200 * 4);
      for (let i = 0; i < rgba.length; i += 4) {
        rgba[i] = 255;
        rgba[i + 3] = 255;
      }
      (window as CaptureTestWindow).listeners["amble:owner-desktop.frame"]?.(null, {
        secure: value,
        width: value ? 320 : 0,
        height: value ? 200 : 0,
        sequence: 1,
        ...(value ? { rgba } : {}),
      });
    }, enabled);
  return {
    page,
    secure,
    close: async () => {
      await browser.close();
      rmSync(directory, { recursive: true });
    },
  };
}

test("real Chromium sender switches normal → UAC → normal without another peer or offer", async () => {
  const f = await fixture();
  try {
    await f.page.waitForFunction(() =>
      (window as CaptureTestWindow).messages.some((m: unknown[]) => m[0] === "amble:capture.ready"),
    );
    const original = await f.page.evaluate("videoSender.track.id");
    await f.secure(true);
    await f.page.waitForFunction("videoSender.track === ownerStream.getVideoTracks()[0]");
    expect(await f.page.evaluate("videoSender.track.id")).not.toBe(original);
    await f.secure(false);
    await f.page.waitForFunction("videoSender.track === ownerNormalStream.getVideoTracks()[0]");
    expect(await f.page.evaluate("videoSender.track.id")).toBe(original);
    expect(
      await f.page.evaluate(
        "messages.filter(m => m[0] === 'amble:capture.signal' && m[1].kind === 'offer').length",
      ),
    ).toBe(1);
    expect(
      await f.page.evaluate("messages.filter(m => m[0] === 'amble:capture.ended').length"),
    ).toBe(0);
  } finally {
    await f.close();
  }
}, 20000);

test("real Chromium starts an owner peer from secure frames when ordinary capture is denied", async () => {
  const f = await fixture(true, true);
  try {
    await f.secure(true);
    await f.page.waitForFunction(() =>
      (window as CaptureTestWindow).messages.some((m: unknown[]) => m[0] === "amble:capture.ready"),
    );
    expect(
      await f.page.evaluate("pc.getSenders().filter(s => s.track?.kind === 'video').length"),
    ).toBe(1);
    expect(await f.page.evaluate("messages.some(m => m[0] === 'amble:owner-desktop.ack')")).toBe(
      true,
    );
    expect(await f.page.evaluate("messages.some(m => m[0] === 'amble:capture.failed')")).toBe(
      false,
    );
  } finally {
    await f.close();
  }
}, 20000);

test("ordinary developer/viewer capture pages have no secure frame receiver", async () => {
  const f = await fixture(false);
  try {
    await f.page.waitForFunction(() =>
      (window as CaptureTestWindow).messages.some((m: unknown[]) => m[0] === "amble:capture.ready"),
    );
    expect(await f.page.evaluate("listeners['amble:owner-desktop.frame'] === undefined")).toBe(
      true,
    );
    expect(await f.page.evaluate("ownerStream === null")).toBe(true);
  } finally {
    await f.close();
  }
}, 20000);
