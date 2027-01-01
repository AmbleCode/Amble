import React, { act } from "react";
import { createRegistriesRoot } from "@/core-actions/testing";
import { page } from "vitest/browser";
import { expect, test, vi } from "vitest";
import { LocalModelGuideContent, useLocalModels } from "./local-model-guide";
import type { Theme } from "@/styles/theme";
import { localModelGuideSteps } from "./local-model-guide-data";

const appearance = vi.hoisted(() => ({ scheme: "dark" as "dark" | "light", scale: 1 }));
const noop = () => {};

// Exercise the actual desktop modal and guide without opening external apps.
vi.mock("@/constants/layout", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/constants/layout")>()),
  isCompactBreakpoint: (breakpoint?: string) => breakpoint === "xs" || breakpoint === "sm",
  useIsCompactFormFactor: () => false,
}));
vi.mock("react-i18next", async (original) => ({
  ...(await original<typeof import("react-i18next")>()),
  useTranslation: () => ({ t: (key: string) => key }),
}));
vi.mock("react-native-unistyles", async () => {
  const { StyleSheet } = await import("react-native");
  const { darkTheme, lightTheme } = await import("@/styles/theme");
  const currentTheme = () => {
    const theme = appearance.scheme === "light" ? lightTheme : darkTheme;
    return {
      ...theme,
      fontSize: Object.fromEntries(
        Object.entries(theme.fontSize).map(([key, value]) => [key, value * appearance.scale]),
      ) as Theme["fontSize"],
    };
  };
  return {
    StyleSheet: {
      ...StyleSheet,
      create: (factory: Record<string, unknown> | ((theme: Theme) => Record<string, unknown>)) =>
        new Proxy(
          {},
          {
            get: (_target, key: string) =>
              (typeof factory === "function" ? factory(currentTheme()) : factory)[key],
          },
        ),
    },
    useUnistyles: () => ({ theme: currentTheme(), rt: {} }),
    withUnistyles: (Component: React.ElementType, mappedProps?: (theme: Theme) => object) =>
      function Themed({
        uniProps,
        ...props
      }: {
        uniProps?: (theme: Theme) => object;
        [key: string]: unknown;
      }) {
        return React.createElement(Component, {
          ...props,
          ...mappedProps?.(currentTheme()),
          ...uniProps?.(currentTheme()),
        });
      },
  };
});
// Keep provider installation outside this navigation/layout check.
vi.mock("@/features/providers/provider-setup", () => ({ ProviderSetupSheet: () => null }));
vi.mock("@/hooks/use-form-preferences", () => ({
  useFormPreferences: () => ({ preferences: {}, updatePreferences: vi.fn() }),
}));
vi.mock("@/hooks/use-providers-snapshot", () => ({
  useProvidersSnapshot: () => ({ refresh: vi.fn() }),
}));
vi.mock("@/utils/open-external-url", () => ({ openExternalUrl: vi.fn(async () => {}) }));
vi.mock("@/utils/copy-to-clipboard", () => ({ copyToClipboard: vi.fn(async () => {}) }));
// Metro's bundled assets carry intrinsic dimensions; a Vite URL alone does not.
// Retain that geometry so a source height cannot silently turn into letterboxing.
vi.mock("./local-model-screenshots", async (original) => {
  const { localModelScreenshots } = await original<typeof import("./local-model-screenshots")>();
  return {
    localModelScreenshots: Object.fromEntries(
      Object.entries(localModelScreenshots).map(([id, screenshot]) => [
        id,
        {
          ...screenshot,
          source: {
            ...(typeof screenshot.source === "object" ? screenshot.source : {}),
            width: 1600,
            height: Math.round(1600 / screenshot.aspectRatio),
          },
        },
      ]),
    ),
  };
});
// A saved model keeps the catalog fixture deterministic; no runner is contacted.
vi.mock("@/runtime/host-runtime", async () => ({
  ...(await import("../../../../test-stubs/host-runtime")),
  useHostRuntimeClient: () => ({
    localModels: async () => ({
      models: [
        {
          key: "qwen",
          modelId: "qwen",
          displayName: "Qwen",
          provider: "ollama",
          baseUrl: "http://localhost:11434",
          location: "computer",
          capabilities: { text: true },
          status: "ready",
          providerId: "local-qwen",
          inferenceModelId: "ollama/qwen",
        },
      ],
      servers: [],
    }),
  }),
}));
vi.mock("@/runtime/host-features", () => ({
  useHostFeature: (serverId: string, feature: string) =>
    Boolean(serverId) && feature === "localModelCatalog",
}));

async function checkScreenshots(container: HTMLElement, width: number) {
  for (const image of container.querySelectorAll<HTMLImageElement>("img")) {
    await expect.poll(() => image.complete && image.naturalWidth > 0).toBe(true);
  }
  for (const image of container.querySelectorAll<HTMLElement>(
    '[data-testid^="local-model-screenshot-"]',
  )) {
    const bounds = image.getBoundingClientRect();
    const bitmap = image.querySelector("img")!;
    expect(bounds.width).toBeLessThanOrEqual(width);
    expect(bounds.height).toBeCloseTo(
      (bounds.width * bitmap.naturalHeight) / bitmap.naturalWidth,
      0,
    );
    expect(image.getAttribute("aria-label")).toBeTruthy();
  }
}

test.each([
  [320, "dark", 1],
  [320, "light", 1],
  [390, "dark", 1],
  [390, "light", 1.25],
  [640, "dark", 1],
  [640, "light", 1],
  [900, "dark", 1],
] as const)(
  "local-model steps fit and scroll from the top at %ipx in %s at %sx text",
  async (width, scheme, scale) => {
    appearance.scheme = scheme;
    appearance.scale = scale;
    vi.stubGlobal("React", React);
    vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
    await page.viewport(width, 760);
    const container = document.createElement("div");
    container.style.cssText = `width:${width}px;height:680px;display:flex;flex-direction:column;background:${scheme === "light" ? "#fff" : "#1b1f21"}`;
    document.body.append(container);
    const root = createRegistriesRoot(container);
    const close = vi.fn();
    try {
      for (const runner of ["Ollama", "LM Studio", "llama.cpp"]) {
        await act(async () => root.render(<LocalModelGuideContent key={runner} onClose={close} />));
        await page.getByRole("button", { name: runner, exact: true }).click();
        for (let index = 0; index < 5; index++) {
          expect(container.textContent).toContain(`Step ${index + 1} of 5`);
          expect(page.getByRole("progressbar").element().getAttribute("aria-valuenow")).toBe(
            String(index + 1),
          );
          const heading = container.querySelector<HTMLElement>('[role="heading"]')!;
          expect(heading.getBoundingClientRect().top).toBeGreaterThanOrEqual(0);
          expect(heading.getBoundingClientRect().top).toBeLessThan(100);
          expect(container.scrollWidth).toBeLessThanOrEqual(width);
          for (const button of container.querySelectorAll<HTMLElement>('[role="button"]')) {
            const bounds = button.getBoundingClientRect();
            expect(bounds.right).toBeLessThanOrEqual(width + 1);
            // Touch layouts keep a 40+ target; the shared md control is 32 on a pointer desktop.
            expect(bounds.height).toBeGreaterThanOrEqual(width < 600 ? 40 : 32);
            expect(button.scrollWidth).toBeLessThanOrEqual(button.clientWidth + 1);
          }
          await checkScreenshots(container, width);
          if (index === 0 || index === 3) {
            await page.screenshot({
              path: `../../../.vitest-screenshots/local-model-${runner.replaceAll(" ", "-")}-${index}-${width}-${scheme}.png`,
              element: container,
            });
          }
          if (index === 3) {
            await page
              .getByRole("button", { name: "Manual configuration (advanced)", exact: true })
              .click();
            await page.getByRole("button", { name: "Copy configuration example" }).click();
            await expect
              .element(page.getByText("Example copied. Replace YOUR_MODEL_ID before saving."))
              .toBeVisible();
          }
          if (index < 4) await page.getByRole("button", { name: "Next", exact: true }).click();
        }
        await page.getByRole("button", { name: "Close guide" }).click();
      }
      expect(close).toHaveBeenCalledTimes(3);
    } finally {
      act(() => root.unmount());
      container.remove();
      vi.unstubAllGlobals();
    }
  },
);

/** Stands in for the Add provider dialog, which opens local models through the hook. */
function LocalModelsOpener() {
  const localModels = useLocalModels("local-host");
  return (
    <>
      <button type="button" onClick={localModels.open}>
        Local models
      </button>
      {localModels.sheets}
    </>
  );
}

test.each([
  [1400, 1],
  [600, 1],
  [600, 1.25],
])("desktop guide fits its content within a %ipx window at %sx text", async (height, scale) => {
  appearance.scheme = "dark";
  appearance.scale = scale;
  vi.stubGlobal("React", React);
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  await page.viewport(1200, height);
  const container = document.createElement("div");
  document.body.append(container);
  const root = createRegistriesRoot(container);
  try {
    await act(async () => root.render(<LocalModelsOpener />));
    await page.getByRole("button", { name: "Local models", exact: true }).click();
    await expect.element(page.getByText("Qwen", { exact: true })).toBeVisible();
    await page.screenshot({
      path: `../../../../.vitest-screenshots/local-models-catalog-${height}.png`,
      element: page.getByRole("dialog").element(),
    });
    await page.getByRole("button", { name: "Setup guide", exact: true }).click();
    for (let index = 0; index < 5; index++) {
      const dialog = page.getByRole("dialog").last().element();
      const button = page.getByRole("button", {
        name: index === 4 ? "Close guide" : "Next",
        exact: true,
      });
      await expect.element(button).toBeVisible();
      const bounds = dialog.getBoundingClientRect();
      expect(bounds.height).toBeGreaterThan(200);
      expect(bounds.top).toBeGreaterThanOrEqual(20);
      expect(bounds.bottom).toBeLessThanOrEqual(height - 20);
      if (height === 1400) {
        // Short steps should end after the controls, rather than filling the viewport.
        expect(bounds.bottom - button.element().getBoundingClientRect().bottom).toBeLessThan(65);
      }
      if (index === 0 || index === 3) {
        await page.screenshot({
          path: `../../../.vitest-screenshots/local-model-dialog-${index}-${height}${scale > 1 ? "-large-text" : ""}.png`,
          element: dialog,
        });
      }
      if (index === 3) {
        const scroller = Array.from(dialog.querySelectorAll<HTMLElement>("div")).find(
          (element) =>
            element.scrollHeight > element.clientHeight + 1 &&
            /auto|scroll/.test(getComputedStyle(element).overflowY),
        );
        expect(scroller, "long instructions can scroll within the modal").toBeTruthy();
        scroller!.scrollTop = scroller!.scrollHeight;
        await expect.poll(() => scroller!.scrollTop).toBeGreaterThan(0);
        await expect.element(button).toBeVisible();
      }
      await button.click();
    }
    await expect.element(page.getByText("Qwen", { exact: true })).toBeVisible();
    expect(page.getByRole("dialog").elements()).toHaveLength(1);
    await page.getByRole("button", { name: "Close", exact: true }).click();
    await expect.element(page.getByRole("dialog")).not.toBeInTheDocument();
  } finally {
    act(() => root.unmount());
    container.remove();
    vi.unstubAllGlobals();
  }
});

test.each([1280, 900, 390])(
  "bundled guide screenshots follow instruction text at %ipx",
  async (width) => {
    appearance.scheme = "dark";
    appearance.scale = 1;
    vi.stubGlobal("React", React);
    vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
    await page.viewport(width, 1000);
    const container = document.createElement("div");
    container.style.cssText = `width:${Math.min(width, 900)}px;height:900px;display:flex;flex-direction:column;background:#1b1f21`;
    document.body.append(container);
    const root = createRegistriesRoot(container);
    try {
      await act(async () => root.render(<LocalModelGuideContent onClose={noop} />));
      for (let index = 0; index < 3; index++) {
        await page.getByRole("button", { name: "Next", exact: true }).click();
      }
      for (const image of container.querySelectorAll<HTMLImageElement>("img")) {
        await expect.poll(() => image.complete && image.naturalWidth > 0).toBe(true);
      }
      await page.screenshot({
        path: `../../../../.vitest-screenshots/local-model-bundled-${width}.png`,
        element: container,
      });
      const screenshot = page.getByTestId("local-model-screenshot-amble-discover").element();
      const image = screenshot.querySelector("img")!;
      const bounds = screenshot.getBoundingClientRect();
      const fittedHeight = (bounds.width * image.naturalHeight) / image.naturalWidth;
      const instruction = localModelGuideSteps("ollama")[3]!.instructions![1]!;
      const text = page.getByText(instruction.text, { exact: true }).element();
      const visibleImageGap =
        bounds.top + (bounds.height - fittedHeight) / 2 - text.getBoundingClientRect().bottom;
      expect(bounds.height, `visible image gap ${visibleImageGap}px at ${width}px`).toBeCloseTo(
        fittedHeight,
        0,
      );
      expect(visibleImageGap).toBeLessThanOrEqual(24);
    } finally {
      act(() => root.unmount());
      container.remove();
      vi.unstubAllGlobals();
    }
  },
);
