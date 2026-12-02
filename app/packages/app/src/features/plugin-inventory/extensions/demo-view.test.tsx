import React, { act } from "react";
import { createRoot } from "react-dom/client";
import { JSDOM } from "jsdom";
import { afterEach, expect, test, vi } from "vitest";
import { ExtensionDemoView } from "./demo-view";
import { extensionDemoResources } from "@/i18n/resources/extension-demo";
import type { ExtensionDemo } from "./demo";

const motion = vi.hoisted(() => ({ reduced: false }));
vi.mock("./use-reduced-motion", () => ({ usePrefersReducedMotion: () => motion.reduced }));
vi.mock("@/constants/platform", () => ({ isWeb: true, isNative: false }));
vi.mock("./demo-media", () => ({
  resolveDemoImage: (path: string) => ({ uri: `bundled:${path}` }),
}));
vi.mock("./demo-video", () => ({
  DemoVideoPlayer: ({ reducedMotion }: { reducedMotion: boolean }) => (
    <div data-testid="video" data-reduced={String(reducedMotion)} />
  ),
}));
vi.mock("react-i18next", () => ({
  useTranslation: () => ({
    t: (key: string, values: Record<string, string | number> = {}) =>
      (key.startsWith("extensionDemo.")
        ? extensionDemoResources.en[key.slice(14) as keyof typeof extensionDemoResources.en]
        : key
      ).replace(/\{\{(\w+)\}\}/gu, (_match, name: string) => String(values[name])),
  }),
}));
vi.mock("react-native", () => ({
  Platform: {
    OS: "web",
    select: (options: Record<string, unknown>) => options.web ?? options.default,
  },
  View: ({
    children,
    testID,
    ref,
    accessibilityLabel,
  }: {
    children?: React.ReactNode;
    testID?: string;
    ref?: React.Ref<HTMLDivElement>;
    accessibilityLabel?: string;
  }) => (
    <div data-testid={testID} ref={ref} aria-label={accessibilityLabel}>
      {children}
    </div>
  ),
  Text: ({ children, testID }: { children?: React.ReactNode; testID?: string }) => (
    <span data-testid={testID}>{children}</span>
  ),
  Image: ({
    source,
    accessibilityLabel,
  }: {
    source: { uri: string };
    accessibilityLabel?: string;
  }) => <img data-testid="extension-demo-image" src={source.uri} alt={accessibilityLabel} />,
}));
vi.mock("@/components/ui/button", () => ({
  Button: ({
    children,
    onPress,
    disabled,
    accessibilityLabel,
    accessibilityState,
  }: {
    children: React.ReactNode;
    onPress?(): void;
    disabled?: boolean;
    accessibilityLabel?: string;
    accessibilityState?: { selected?: boolean };
  }) => (
    <button
      type="button"
      disabled={disabled}
      onClick={onPress}
      aria-label={accessibilityLabel}
      aria-selected={accessibilityState?.selected}
    >
      {children}
    </button>
  ),
}));

const demo: ExtensionDemo = {
  recordedVersion: "0.1.0",
  steps: [
    { image: "video-editor/import.png", caption: "Import footage.", alt: "Media bin" },
    {
      image: "video-editor/loop.gif",
      poster: "video-editor/loop.png",
      animated: true,
      caption: "Agent trims the clip.",
      alt: "Timeline",
    },
    { image: "video-editor/export.png", caption: "Export.", alt: "Export dialog" },
  ],
};

let cleanup: (() => Promise<void>) | undefined;
afterEach(async () => {
  await cleanup?.();
  cleanup = undefined;
  motion.reduced = false;
  vi.unstubAllGlobals();
});

async function render(value: ExtensionDemo = demo, version = "0.1.0") {
  const dom = new JSDOM('<div id="root"></div>');
  vi.stubGlobal("window", dom.window);
  vi.stubGlobal("document", dom.window.document);
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  const container = dom.window.document.getElementById("root")!;
  const root = createRoot(container);
  await act(async () =>
    root.render(
      <ExtensionDemoView demo={value} extensionName="Video editor" extensionVersion={version} />,
    ),
  );
  cleanup = async () => {
    await act(async () => root.unmount());
    dom.window.close();
  };
  const button = (label: string) =>
    [...container.querySelectorAll("button")].find(
      (node) => node.textContent === label || node.getAttribute("aria-label") === label,
    );
  const click = async (label: string) => {
    const node = button(label);
    expect(node, label).toBeDefined();
    await act(async () => node!.click());
  };
  const stage = () => container.querySelector('[data-testid="extension-demo-stage"]')!;
  const key = async (name: string) =>
    act(async () => {
      stage().dispatchEvent(new dom.window.KeyboardEvent("keydown", { key: name, bubbles: true }));
    });
  const image = () =>
    container.querySelector<HTMLImageElement>('[data-testid="extension-demo-image"]');
  return { container, button, click, key, image, text: () => container.textContent ?? "" };
}

test("the demo is labelled as a recording and installs nothing", async () => {
  const view = await render();
  expect(view.text()).toContain("Recorded from Video editor 0.1.0. Viewing it installs nothing.");
  expect(view.text()).toContain("Step 1 of 3");
  expect(view.text()).toContain("Import footage.");
  expect(view.image()?.alt).toBe("Media bin");
  expect(view.image()?.getAttribute("src")).toBe("bundled:video-editor/import.png");
});

test("a recording of another version says so", async () => {
  const view = await render(demo, "0.2.0");
  expect(view.text()).toContain("the listed version is 0.2.0");
});

test("steps move with buttons, numbered steps and the arrow keys, within bounds", async () => {
  const view = await render();
  expect((view.button("Previous step") as HTMLButtonElement).disabled).toBe(true);
  await view.click("Next step");
  expect(view.text()).toContain("Step 2 of 3");
  expect(view.text()).toContain("Agent trims the clip.");
  await view.click("Step 3: Export.");
  expect(view.text()).toContain("Step 3 of 3");
  expect(view.button("Step 3: Export.")?.getAttribute("aria-selected")).toBe("true");
  expect((view.button("Next step") as HTMLButtonElement).disabled).toBe(true);
  await view.key("ArrowLeft");
  expect(view.text()).toContain("Step 2 of 3");
  await view.key("ArrowRight");
  await view.key("ArrowRight");
  expect(view.text()).toContain("Step 3 of 3");
  await view.key("ArrowLeft");
  await view.key("ArrowLeft");
  await view.key("ArrowLeft");
  expect(view.text()).toContain("Step 1 of 3");
  await view.key("Enter");
  expect(view.text()).toContain("Step 1 of 3");
});

test("an animated step plays by default and can be paused", async () => {
  const view = await render();
  await view.click("Next step");
  expect(view.image()?.getAttribute("src")).toBe("bundled:video-editor/loop.gif");
  await view.click("Pause animation");
  expect(view.image()?.getAttribute("src")).toBe("bundled:video-editor/loop.png");
  expect(view.button("Play animation")).toBeDefined();
});

test("reduced motion shows the still first and animation is an explicit choice for one step", async () => {
  motion.reduced = true;
  const view = await render();
  await view.click("Next step");
  expect(view.image()?.getAttribute("src")).toBe("bundled:video-editor/loop.png");
  await view.click("Play animation");
  expect(view.image()?.getAttribute("src")).toBe("bundled:video-editor/loop.gif");
  await view.click("Next step");
  await view.click("Previous step");
  expect(view.image()?.getAttribute("src")).toBe("bundled:video-editor/loop.png");
});

test("the video receives the reduced-motion preference", async () => {
  motion.reduced = true;
  const withVideo: ExtensionDemo = {
    ...demo,
    video: {
      src: "https://github.com/AmbleCode/amble-releases/releases/download/v1/demo.mp4",
      poster: "video-editor/poster.png",
      alt: "Demo",
    },
  };
  const view = await render(withVideo);
  expect(view.container.querySelector('[data-testid="video"]')?.getAttribute("data-reduced")).toBe(
    "true",
  );
});

test("a one-step demo has no step navigation", async () => {
  const view = await render({ recordedVersion: "0.1.0", steps: [demo.steps[0]] });
  expect(view.button("Next step")).toBeUndefined();
  expect(view.text()).toContain("Step 1 of 1");
});
