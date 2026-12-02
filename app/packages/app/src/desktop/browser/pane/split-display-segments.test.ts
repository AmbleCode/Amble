import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { transform } from "esbuild";
import { chromium, type Browser } from "playwright";
import { mkdirSync, writeFileSync } from "node:fs";
import { renderToStaticMarkup } from "react-dom/server";
import { afterAll, beforeAll, expect, test } from "vitest";
import { foldLayoutForViewport } from "@/features/app-development/app-preview/device-sizes";
import { renderSplitDisplayFrame } from "./split-display-frame";

// Applies Amble's fold to a standalone Chromium page and runs the copyable starter's segment
// reader in it. This is the model, the DevTools override and the starter agreeing on real
// Chromium, not a nested test frame (which does not receive viewport segments).
const here = path.dirname(fileURLToPath(import.meta.url));
const starter = path.resolve(
  here,
  "../../../../../../skills/amble/references/split-display/segments.ts",
);

let browser: Browser;
let script: string;

beforeAll(async () => {
  const { code } = await transform(readFileSync(starter, "utf8"), {
    loader: "ts",
    format: "iife",
    globalName: "SplitDisplay",
  });
  script = code;
  browser = await chromium.launch();
}, 60_000);
afterAll(async () => {
  await browser?.close();
});

async function readIn(width: number, height: number, folded: boolean) {
  const page = await browser.newPage({ viewport: { width, height } });
  try {
    const session = await page.context().newCDPSession(page);
    await page.setContent("<body></body>");
    await page.addScriptTag({ content: script });
    const layout = foldLayoutForViewport({ mode: "fixed", width, height });
    if (folded && layout) {
      await session.send("Emulation.setDeviceMetricsOverride", {
        width,
        height,
        deviceScaleFactor: 0,
        mobile: false,
        displayFeature: layout.displayFeature,
      });
    }
    const described = await page.evaluate(() =>
      (
        window as unknown as {
          SplitDisplay: {
            describeSegments(s: unknown): unknown;
            readViewportSegments(w: Window): unknown;
          };
        }
      ).SplitDisplay.describeSegments(
        (
          window as unknown as { SplitDisplay: { readViewportSegments(w: Window): unknown } }
        ).SplitDisplay.readViewportSegments(window),
      ),
    );
    return { described, layout };
  } finally {
    await page.close();
  }
}

test("an ordinary display reports one screen", async () => {
  const { described } = await readIn(1114, 720, false);
  expect(described).toMatchObject({ split: false, arrangement: "single", hinge: 0 });
});

test.each([
  ["Surface Duo dual screen", 1114, 720, "side-by-side", 34],
  ["Surface Duo rotated", 720, 1114, "stacked", 34],
  ["iPhone Duo inner", 890, 626, "side-by-side", 0],
  ["iPhone Duo inner rotated", 626, 890, "stacked", 0],
] as const)(
  "%s: Chromium reports the screens Amble computed",
  async (_name, width, height, arrangement, hinge) => {
    const { described, layout } = await readIn(width, height, true);
    expect(described).toMatchObject({ split: true, arrangement, hinge });
    expect((described as { segments: unknown }).segments).toEqual(layout!.segments);
  },
);

// Evidence images: the production frame and hinge drawn over an app that lays itself out with
// the viewport-segment CSS the guide teaches, on a Chromium told about the fold.
const SHOTS = path.resolve(here, "../../../../../../output/split-display-20261102");
const DEMO_CSS = `
  body{margin:0;font:14px system-ui;background:#fff}
  .app{display:grid;width:100%;height:100%;box-sizing:border-box}
  .pane{padding:12px;box-sizing:border-box;overflow:hidden}
  .a{background:#e8f0fe}.b{background:#fce8e6}
  @media (horizontal-viewport-segments:2){.app{grid-template-columns:env(viewport-segment-width 0 0) env(viewport-segment-width 1 0);column-gap:calc(env(viewport-segment-left 1 0) - env(viewport-segment-right 0 0))}}
  @media (vertical-viewport-segments:2){.app{grid-template-rows:env(viewport-segment-height 0 0) env(viewport-segment-height 0 1);row-gap:calc(env(viewport-segment-top 0 1) - env(viewport-segment-bottom 0 0))}}
`;

test.each([
  ["surface-duo-dual", 1114, 720],
  ["surface-duo-rotated", 720, 1114],
  ["iphone-duo-inner", 890, 626],
  ["iphone-duo-inner-rotated", 626, 890],
] as const)("evidence image %s", async (name, width, height) => {
  mkdirSync(SHOTS, { recursive: true });
  const layout = foldLayoutForViewport({ mode: "fixed", width, height })!;
  const app = `<div class="app"><div class="pane a"><b>List</b><p>${width}×${height}</p></div><div class="pane b"><b>Detail</b></div></div>`;
  const frame = renderToStaticMarkup(
    renderSplitDisplayFrame(layout, { display: "flex", width, height }, () => {}) as never,
  );
  const page = await browser.newPage({ viewport: { width, height } });
  try {
    const session = await page.context().newCDPSession(page);
    await session.send("Emulation.setDeviceMetricsOverride", {
      width,
      height,
      deviceScaleFactor: 0,
      mobile: false,
      displayFeature: layout.displayFeature,
    });
    await page.setContent(`<style>${DEMO_CSS}</style><body>${frame}</body>`);
    await page.evaluate((html) => {
      document.querySelector('[data-testid="split-display-host"]')!.innerHTML = html;
    }, app);
    const hostBox = await page.locator('[data-testid="split-display-host"] .app').boundingBox();
    expect(hostBox).toMatchObject({ width, height });
    const panes = await page.locator(".pane").evaluateAll((nodes) =>
      nodes.map((node) => {
        const box = node.getBoundingClientRect();
        return { x: box.x, y: box.y, width: box.width, height: box.height };
      }),
    );
    expect(panes).toEqual(layout.segments);
    // Playwright's own screenshot resets the device override and would drop the fold.
    const { data } = await session.send("Page.captureScreenshot", { format: "png" });
    writeFileSync(path.join(SHOTS, `${name}.png`), Buffer.from(data, "base64"));
  } finally {
    await page.close();
  }
});
