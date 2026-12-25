import { act, createElement, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, expect, test, vi } from "vitest";
import { page } from "vitest/browser";
import { ORB_PALETTES } from "./bot-look";
import { LookOrb } from "./look-orb";
import { resetOrbLeaseForTest } from "./orb-lease";

const motion = vi.hoisted(() => ({ mode: "moving" as "moving" | "resting" | "held" }));
vi.mock("@/components/indicator-motion", () => ({
  useIndicatorMotion: () => motion.mode,
}));

const OUT = import.meta.env.VITE_AMBLE_PANE_SHOTS as string | undefined;
let root: Root | undefined;
let container: HTMLDivElement | undefined;

async function mount(node: ReactNode, background = "#f4f4f5") {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  container = document.createElement("div");
  container.style.cssText = `background:${background};padding:24px;display:flex;gap:24px;align-items:center`;
  document.body.append(container);
  root = createRoot(container);
  await act(async () => root!.render(node));
  return container;
}

afterEach(async () => {
  if (root) await act(async () => root!.unmount());
  container?.remove();
  root = undefined;
  motion.mode = "moving";
  resetOrbLeaseForTest();
});

const canvasOf = (host: HTMLElement) =>
  host.querySelector<HTMLCanvasElement>('[data-testid="bot-orb-canvas"]')!;

// A canvas the shader drew on has colour in it; an empty one is all transparent.
function paintedPixels(canvas: HTMLCanvasElement): number {
  const context = canvas.getContext("2d")!;
  const { data } = context.getImageData(0, 0, canvas.width, canvas.height);
  let painted = 0;
  for (let index = 3; index < data.length; index += 4) if (data[index]! > 8) painted += 1;
  return painted;
}

test("the web draws the shader into a canvas, not CanvasKit", async () => {
  const host = await mount(<LookOrb colors={ORB_PALETTES[0]!} size={132} />);
  expect(paintedPixels(canvasOf(host))).toBeGreaterThan(500);
});

test("a moving orb changes frame to frame, a still or reduced-motion one does not", async () => {
  const moving = await mount(<LookOrb colors={ORB_PALETTES[2]!} size={132} />);
  const before = canvasOf(moving).toDataURL();
  await vi.waitFor(() => expect(canvasOf(moving).toDataURL()).not.toBe(before));
  await act(async () => root!.unmount());
  moving.remove();

  motion.mode = "resting";
  const resting = await mount(<LookOrb colors={ORB_PALETTES[2]!} size={132} />);
  const frame = canvasOf(resting).toDataURL();
  await new Promise((resolve) => setTimeout(resolve, 350));
  expect(canvasOf(resting).toDataURL()).toBe(frame);
  expect(paintedPixels(canvasOf(resting))).toBeGreaterThan(500);
});

test("small orbs and orbs asked to hold still draw one frame", async () => {
  const host = await mount(
    createElement(
      "div",
      null,
      createElement(LookOrb, { colors: ORB_PALETTES[3]!, size: 28 }),
      createElement(LookOrb, { colors: ORB_PALETTES[4]!, size: 96, still: true }),
    ),
  );
  const canvases = [...host.querySelectorAll<HTMLCanvasElement>('[data-testid="bot-orb-canvas"]')];
  const frames = canvases.map((canvas) => canvas.toDataURL());
  await new Promise((resolve) => setTimeout(resolve, 350));
  expect(canvases.map((canvas) => canvas.toDataURL())).toEqual(frames);
});

test("only the largest of several orbs moves", async () => {
  const host = await mount(
    createElement(
      "div",
      { style: { display: "flex", gap: 16 } },
      createElement(LookOrb, { colors: ORB_PALETTES[0]!, size: 48 }),
      createElement(LookOrb, { colors: ORB_PALETTES[1]!, size: 132 }),
    ),
  );
  const [small, large] = [
    ...host.querySelectorAll<HTMLCanvasElement>('[data-testid="bot-orb-canvas"]'),
  ];
  const smallFrame = small!.toDataURL();
  const largeFrame = large!.toDataURL();
  await vi.waitFor(() => expect(large!.toDataURL()).not.toBe(largeFrame));
  expect(small!.toDataURL()).toBe(smallFrame);
});

test("a working Bot shows a state ring and the orb is hidden from assistive technology", async () => {
  const host = await mount(<LookOrb colors={ORB_PALETTES[5]!} size={64} state="run" />);
  expect(host.querySelector('[data-testid="bot-orb-ring"]')).not.toBeNull();
  expect(host.querySelector('[data-testid="bot-orb"]')?.getAttribute("aria-hidden")).toBe("true");
});

test("every preset draws", async () => {
  const host = await mount(
    createElement(
      "div",
      { style: { display: "flex", gap: 12, flexWrap: "wrap" } },
      ...ORB_PALETTES.map((colors, index) =>
        createElement(LookOrb, { key: index, colors, size: 64, still: true }),
      ),
    ),
  );
  const canvases = [...host.querySelectorAll<HTMLCanvasElement>('[data-testid="bot-orb-canvas"]')];
  expect(canvases).toHaveLength(ORB_PALETTES.length);
  for (const canvas of canvases) expect(paintedPixels(canvas)).toBeGreaterThan(300);
});

// Screenshots for the review: every preset in light and dark, at desktop and phone width, with the
// orb still (reduced motion) and the colours of a custom four-colour orb. Written only when asked.
const THEMES = { light: "#f4f4f5", dark: "#0b0b0e" } as const;
for (const [width, height] of [
  [1440, 900],
  [390, 844],
] as const) {
  for (const [theme, background] of Object.entries(THEMES)) {
    test.skipIf(!OUT)(`gallery ${theme} ${width}px`, async () => {
      await page.viewport(width, height);
      const sizes = width > 600 ? [132, 68, 40, 28] : [96, 56, 40, 28];
      const host = await mount(
        createElement(
          "div",
          {
            style: {
              display: "flex",
              flexDirection: "column",
              gap: 20,
              color: theme === "dark" ? "#e4e4e7" : "#18181b",
              font: "13px system-ui",
            },
          },
          createElement(
            "div",
            { style: { display: "flex", gap: 16, flexWrap: "wrap", alignItems: "center" } },
            ...ORB_PALETTES.map((colors, index) =>
              createElement(LookOrb, { key: index, colors, size: sizes[0]!, still: true }),
            ),
          ),
          createElement(
            "div",
            { style: { display: "flex", gap: 20, alignItems: "center" } },
            ...sizes.map((size) =>
              createElement(LookOrb, { key: size, colors: ORB_PALETTES[2]!, size, still: true }),
            ),
            createElement(LookOrb, {
              colors: ["#FF3B6B", "#FFB000", "#00D1B2", "#6C4DFF"],
              size: sizes[0]!,
              still: true,
            }),
            createElement(LookOrb, { colors: ORB_PALETTES[0]!, size: sizes[1]!, state: "run" }),
            createElement(LookOrb, { colors: ORB_PALETTES[5]!, size: sizes[1]!, state: "failed" }),
          ),
        ),
        background,
      );
      host.style.flexDirection = "column";
      host.style.alignItems = "flex-start";
      await page.screenshot({ path: `${OUT}/bot-orb-${theme}-${width}.png` });
    });
  }
}
