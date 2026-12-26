import React, { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, expect, test, vi } from "vitest";
import { page } from "vitest/browser";
import { useSharedValue, type SharedValue } from "react-native-reanimated";
import { ORB_PALETTES } from "./bot-look";
import { GradientBall } from "./gradient-ball";

const motion = vi.hoisted(() => ({ mode: "moving" as "moving" | "resting" }));
vi.mock("@/components/indicator-motion", () => ({
  useIndicatorMotion: () => motion.mode,
}));
vi.mock("react-native-svg", async () => {
  const react = await import("react");
  const tags: Record<string, string> = {
    Circle: "circle",
    Defs: "defs",
    Ellipse: "ellipse",
    G: "g",
    LinearGradient: "linearGradient",
    Path: "path",
    RadialGradient: "radialGradient",
    Rect: "rect",
    Stop: "stop",
    Svg: "svg",
    SvgXml: "svg",
    Mask: "mask",
    ClipPath: "clipPath",
  };
  const components = Object.fromEntries(
    Object.entries(tags).map(([name, tag]) => [
      name,
      ({
        children,
        testID,
        ...props
      }: React.SVGProps<SVGElement> & { children?: React.ReactNode; testID?: string }) =>
        react.createElement(tag, { ...props, "data-testid": testID }, children),
    ]),
  );
  return { ...components, default: components.Svg };
});

const OUT = import.meta.env.VITE_AMBLE_PANE_SHOTS as string | undefined;
let root: Root;
let container: HTMLDivElement;

function mount(node: React.ReactNode) {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  container = document.createElement("div");
  container.style.cssText = "background:#f4f4f5;overflow:auto";
  document.body.append(container);
  root = createRoot(container);
  act(() => root.render(node));
}

afterEach(async () => {
  if (root) await act(async () => root.unmount());
  container?.remove();
  motion.mode = "moving";
  voice = undefined;
  vi.unstubAllGlobals();
});

let voice: SharedValue<number> | undefined;

function VoiceBall() {
  const level = useSharedValue(0);
  voice = level;
  return <GradientBall colors={ORB_PALETTES[0]!} size={68} seed="operations" voiceLevel={level} />;
}

test("draws a layered sphere with folds, rim and unique gradients per ball", async () => {
  mount(
    <div style={{ display: "flex", gap: 24, padding: 24 }}>
      <GradientBall colors={ORB_PALETTES[0]!} size={68} seed="operations" still />
      <GradientBall colors={ORB_PALETTES[4]!} size={68} seed="expense-review" still />
    </div>,
  );
  const balls = container.querySelectorAll('[data-testid="bot-gradient-ball"]');
  expect(balls).toHaveLength(2);
  const ids = [...container.querySelectorAll("[id]")].map((node) => node.id);
  expect(ids.length).toBeGreaterThan(0);
  expect(new Set(ids).size).toBe(ids.length);
  for (const ball of balls) {
    const own = new Set([...ball.querySelectorAll("[id]")].map((node) => node.id));
    const refs = [...ball.querySelectorAll("*")].flatMap((node) =>
      ["fill", "stroke"].flatMap((name) => {
        const found = /^url\(#(.+)\)$/.exec(node.getAttribute(name) ?? "");
        return found ? [found[1]!] : [];
      }),
    );
    expect(refs.length).toBeGreaterThan(0);
    expect(refs.filter((ref) => !own.has(ref))).toEqual([]);
  }
  expect(container.querySelectorAll("path").length).toBeGreaterThanOrEqual(8);
  expect(container.querySelectorAll("ellipse").length).toBeGreaterThanOrEqual(4);
  expect(container.querySelectorAll("circle").length).toBeGreaterThanOrEqual(2);
});

test("folds turn with the seed and rest without a moving layer", async () => {
  motion.mode = "resting";
  mount(
    <div style={{ display: "flex", gap: 24, padding: 24 }}>
      <GradientBall colors={ORB_PALETTES[0]!} size={68} seed="operations" />
      <GradientBall colors={ORB_PALETTES[0]!} size={68} seed="research-desk" />
    </div>,
  );
  const balls = container.querySelectorAll('[data-testid="bot-gradient-ball"]');
  expect(balls).toHaveLength(2);
  const turns = [...balls].map((ball) => ball.querySelector("g")?.getAttribute("transform"));
  expect(turns[0]).toMatch(/^rotate\(-?\d/);
  expect(turns[0]).not.toBe(turns[1]);
  // A resting ball has only the sphere drawing; no moving flow layer.
  for (const ball of balls) {
    expect(ball.querySelectorAll("svg")).toHaveLength(1);
    expect(ball.querySelector('[data-testid="bot-gradient-ball-flow"]')).toBeNull();
    expect(ball.querySelector('[data-testid="bot-gradient-ball-halo"]')).toBeNull();
  }
});

test("a moving ball layers drifting inner currents and breathing", async () => {
  mount(
    <div style={{ display: "flex", gap: 24, padding: 24 }}>
      <GradientBall colors={ORB_PALETTES[0]!} size={68} seed="operations" />
      <GradientBall colors={ORB_PALETTES[4]!} size={68} seed="expense-review" />
    </div>,
  );
  const balls = container.querySelectorAll('[data-testid="bot-gradient-ball"]');
  expect(balls).toHaveLength(2);
  for (const ball of balls) {
    expect(ball.querySelectorAll("svg")).toHaveLength(4);
    expect(ball.querySelectorAll('[data-testid="bot-gradient-ball-flow"]')).toHaveLength(1);
    expect(ball.querySelectorAll('[data-testid="bot-gradient-ball-halo"]')).toHaveLength(1);
  }
});

test("live voice level swells the inner currents", async () => {
  mount(<VoiceBall />);
  const flow = container.querySelector<HTMLElement>('[data-testid="bot-gradient-ball-flow"]')!;
  expect(flow).not.toBeNull();
  await vi.waitFor(() => expect(getComputedStyle(flow).transform).not.toBe("none"));
  await act(async () => {
    voice!.value = 1;
  });
  await vi.waitFor(() => {
    const style = getComputedStyle(flow);
    const matrix = new DOMMatrix(style.transform);
    expect(Math.hypot(matrix.a, matrix.b)).toBeGreaterThan(1.1);
    expect(Number(style.opacity)).toBeGreaterThan(0.9);
  });
});

test("renders every palette at small and large sizes for visual review", async () => {
  const sizes = [24, 32, 48, 68] as const;
  const row = (background: string, color: string) => (
    <div style={{ background, color, padding: 20, display: "grid", gap: 18 }}>
      {sizes.map((size) => (
        <div key={size} style={{ display: "flex", gap: 18, alignItems: "center" }}>
          {ORB_PALETTES.map((colors, index) => (
            <div
              key={colors.join("-")}
              style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 6 }}
            >
              <GradientBall
                colors={colors}
                size={size}
                seed={`bot-${index}`}
                state={index === 0 ? "run" : undefined}
                still={size < 68}
              />
              {size === 68 ? <span style={{ fontSize: 12 }}>Bot {index + 1}</span> : null}
            </div>
          ))}
        </div>
      ))}
    </div>
  );
  mount(
    <div style={{ display: "grid" }}>
      {row("#f4f4f5", "#18181b")}
      {row("#18181b", "#fafafa")}
      <div style={{ background: "#ffffff", padding: 20, display: "flex", gap: 18 }}>
        <GradientBall colors={["#85ECCE", "#23D5A2"]} size={68} seed="two" still />
        <GradientBall colors={["#A9AEF8", "#8DC1F1", "#4B4FB8"]} size={68} seed="three" still />
        <GradientBall colors={["#FFD36B", "#FFAC4D", "#E8894A"]} size={68} seed="warm" still />
      </div>
    </div>,
  );
  expect(container.querySelectorAll('[data-testid="bot-gradient-ball"]').length).toBe(
    ORB_PALETTES.length * sizes.length * 2 + 3,
  );
  if (OUT) {
    await page.viewport(760, 900);
    await page.screenshot({ path: `${OUT}/gradient-balls.png`, fullPage: true });
    await new Promise((resolve) => setTimeout(resolve, 1800));
    await page.screenshot({ path: `${OUT}/gradient-balls-moving.png`, fullPage: true });
  }
});
