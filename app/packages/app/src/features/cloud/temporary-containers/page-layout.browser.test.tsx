import React, { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeAll, expect, test, vi } from "vitest";
import { page } from "vitest/browser";
import { darkTheme, lightTheme } from "@/styles/theme";
import type { TemporaryContainerStatus } from "@getpaseo/protocol/temporary-containers";

const fixture = vi.hoisted(() => {
  const client = {
    listTemporaryContainers: vi.fn(),
    createTemporaryContainer: vi.fn(),
    removeTemporaryContainer: vi.fn(),
    manageContainer: vi.fn().mockResolvedValue({
      containerId: "tmp1",
      action: "stop",
      succeeded: true,
    }),
  };
  return {
    client,
    running: [] as TemporaryContainerStatus[],
    temporary: [] as TemporaryContainerStatus[],
    runtime: { available: true, runtime: "docker", version: "27.1.1" } as {
      available: boolean;
      runtime: string | null;
      version: string | null;
    },
    connected: true,
    themeMode: "dark" as "dark" | "light",
  };
});

vi.mock("@/runtime/host-runtime", async () => ({
  ...(await import("../../../../test-stubs/host-runtime")),
  useHostRuntimeClient: () => fixture.client,
  useHostRuntimeIsConnected: () => fixture.connected,
}));

vi.mock("@/runtime/host-features", async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  useHostFeature: () => true,
}));

vi.mock("@/utils/confirm-dialog", () => ({
  confirmDialog: vi.fn().mockResolvedValue(false),
}));

// The shared icon stub returns null. A layout capture needs the real glyph boxes, so this
// test owns visible SVG doubles for the icons the page renders.
vi.mock("lucide-react-native", async () => {
  const actual = await vi.importActual<Record<string, unknown>>("lucide-react-native");
  const ReactModule = await import("react");
  function createIcon(render: (color: string) => React.ReactNode) {
    return function IconDouble(props?: { size?: number; color?: string }) {
      const size = typeof props?.size === "number" ? props.size : 14;
      const color = typeof props?.color === "string" ? props.color : "currentColor";
      return ReactModule.createElement(
        "svg",
        {
          width: size,
          height: size,
          viewBox: "0 0 20 20",
          fill: "none",
          stroke: color,
          strokeWidth: 2,
          strokeLinecap: "round",
          strokeLinejoin: "round",
          "aria-hidden": true,
        },
        render(color),
      );
    };
  }
  return {
    ...actual,
    Container: createIcon((color) => [
      ReactModule.createElement("rect", {
        key: "box",
        x: 3,
        y: 6,
        width: 14,
        height: 10,
        rx: 1,
        stroke: color,
      }),
      ReactModule.createElement("path", { key: "lid", d: "M2 6 H18", stroke: color }),
    ]),
    RotateCw: createIcon((color) => [
      ReactModule.createElement("path", {
        key: "arrow",
        d: "M16 10 A6 6 0 1 1 10 4 M10 4 L13 7 M10 4 L13 1",
        stroke: color,
      }),
    ]),
    ChevronDown: createIcon((color) => [
      ReactModule.createElement("path", { key: "c", d: "M5 8 L10 13 L15 8", stroke: color }),
    ]),
    ChevronUp: createIcon((color) => [
      ReactModule.createElement("path", { key: "c", d: "M5 12 L10 7 L15 12", stroke: color }),
    ]),
    MoreVertical: createIcon((color) => [
      ReactModule.createElement("circle", { key: "1", cx: 10, cy: 4, r: 1.4, fill: color }),
      ReactModule.createElement("circle", { key: "2", cx: 10, cy: 10, r: 1.4, fill: color }),
      ReactModule.createElement("circle", { key: "3", cx: 10, cy: 16, r: 1.4, fill: color }),
    ]),
    Trash2: createIcon((color) => [
      ReactModule.createElement("path", {
        key: "can",
        d: "M4 6 H16 M8 6 V4 H12 V6 M6 6 L7 17 H13 L14 6",
        stroke: color,
      }),
    ]),
    Plus: createIcon((color) => [
      ReactModule.createElement("path", { key: "plus", d: "M10 4 V16 M4 10 H16", stroke: color }),
    ]),
    Search: createIcon((color) => [
      ReactModule.createElement("circle", { key: "lens", cx: 9, cy: 9, r: 5, stroke: color }),
      ReactModule.createElement("line", {
        key: "handle",
        x1: 13,
        y1: 13,
        x2: 17,
        y2: 17,
        stroke: color,
      }),
    ]),
    X: createIcon((color) => [
      ReactModule.createElement("line", { key: "a", x1: 5, y1: 5, x2: 15, y2: 15, stroke: color }),
      ReactModule.createElement("line", { key: "b", x1: 15, y1: 5, x2: 5, y2: 15, stroke: color }),
    ]),
    Info: createIcon((color) => [
      ReactModule.createElement("circle", { key: "c", cx: 10, cy: 10, r: 7, stroke: color }),
      ReactModule.createElement("path", { key: "i", d: "M10 9 V14 M10 6.5 V7", stroke: color }),
    ]),
  };
});

// Translation is a boundary, but the strings are real: resolve the shipped English resource so
// the capture shows product copy rather than test stubs.
vi.mock("react-i18next", async () => {
  const { en } = await import("@/features/navigation/i18n-overlay/locales/en");
  function resolveEnglish(key: string): string {
    const value = key
      .split(".")
      .reduce<unknown>(
        (node, part) =>
          node && typeof node === "object" ? (node as Record<string, unknown>)[part] : undefined,
        en,
      );
    return typeof value === "string" ? value : key;
  }
  return {
    initReactI18next: { type: "3rdParty", init: () => undefined },
    useTranslation: () => ({
      t: (key: string, values: Record<string, string | number> = {}) =>
        resolveEnglish(key).replace(/\{\{(\w+)\}\}/gu, (_match, name: string) =>
          String(values[name]),
        ),
    }),
  };
});

import { TemporaryContainersPage } from "./page";

const LONG_RUNNING: TemporaryContainerStatus = {
  id: "long1",
  name: "amble-google-play-review-directory-publisher-1",
  image: "amble-google-play-review:0.1.2-c9d7e036",
  state: "running",
  status: "Up 22 hours (healthy)",
  ports: "0.0.0.0:8767->6767/tcp",
  createdAt: "2026-09-21T03:00:00.000Z",
  expiresAt: null,
};

const RUNNING: TemporaryContainerStatus = {
  id: "web1",
  name: "web",
  image: "nginx:latest",
  state: "running",
  status: "Up 5 minutes",
  createdAt: "2026-09-22T09:00:00.000Z",
  expiresAt: null,
};

const TEMPORARY: TemporaryContainerStatus = {
  id: "tmp1",
  name: "amble-tmp-sandbox-with-a-deliberately-long-name",
  image: "alpine:latest",
  state: "running",
  status: "Up 18 minutes",
  createdAt: "2026-09-22T09:41:00.000Z",
  expiresAt: "2026-09-22T10:41:00.000Z",
};

interface Mounted {
  container: HTMLElement;
  root: Root;
  unmount: () => Promise<void>;
}

function mount(width: number): Mounted {
  document.body.style.margin = "0";
  const container = document.createElement("div");
  container.style.width = `${width}px`;
  container.style.boxSizing = "border-box";
  container.style.padding = "16px";
  document.body.append(container);
  const root = createRoot(container);
  return {
    container,
    root,
    unmount: async () => {
      await act(async () => root.unmount());
      container.remove();
    },
  };
}

async function renderPage(container: HTMLElement, root: Root) {
  const palette = fixture.themeMode === "dark" ? darkTheme : lightTheme;
  container.style.backgroundColor = palette.colors.surface0;
  container.style.color = palette.colors.foreground;
  await act(async () =>
    root.render(<TemporaryContainersPage key={fixture.themeMode} serverId="h1" />),
  );
  await act(async () => {
    await Promise.resolve();
    await Promise.resolve();
  });
  await expect
    .poll(() => container.querySelector('[data-testid="containers-page"]'))
    .not.toBeNull();
}

function expectNoHorizontalOverflow(container: HTMLElement) {
  expect(container.scrollWidth).toBeLessThanOrEqual(container.clientWidth + 1);
}

beforeAll(() => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  fixture.client.listTemporaryContainers.mockImplementation(
    async (options?: { scope?: string }) => ({
      runtime: fixture.runtime,
      containers:
        options?.scope === "running" || options?.scope === "all"
          ? fixture.running
          : fixture.temporary,
    }),
  );
});

afterEach(() => {
  fixture.running = [];
  fixture.temporary = [];
  fixture.runtime = { available: true, runtime: "docker", version: "27.1.1" };
  fixture.connected = true;
});

test("captures the populated screen at wide and narrow pane widths", async () => {
  fixture.running = [LONG_RUNNING, RUNNING];
  fixture.temporary = [TEMPORARY];

  for (const width of [720, 380]) {
    await page.viewport(width + 32, 1000);
    const { container, root, unmount } = mount(width);
    try {
      await renderPage(container, root);
      await expect
        .poll(() => container.querySelectorAll('[data-testid^="container-row-"]').length)
        .toBeGreaterThan(1);
      expectNoHorizontalOverflow(container);
      const fullName = container.querySelector(`[title="${LONG_RUNNING.name}"]`);
      expect(fullName).not.toBeNull();
      expect(fullName?.getAttribute("aria-label")).toBe(LONG_RUNNING.name);
      const nameStyle = getComputedStyle(fullName!);
      expect(nameStyle.webkitLineClamp).toBe("2");
      expect(fullName!.getBoundingClientRect().height).toBeGreaterThan(
        parseFloat(nameStyle.fontSize) * 1.5,
      );
      const split = container.querySelector('[data-testid="containers-split-row"]');
      if (width >= 660) {
        expect(split).not.toBeNull();
      } else {
        expect(split).toBeNull();
      }
      await page.screenshot({
        path: `../../../../.vitest-screenshots/containers-populated-${width}.png`,
      });

      await page.getByTestId("containers-tab-temporary").click();
      await expect
        .poll(
          () => container.querySelector('[data-testid="container-row-tmp1"]')?.textContent ?? "",
        )
        .toContain("amble-tmp-sandbox-with-a-deliberately-long-name");
      expectNoHorizontalOverflow(container);
      await page.screenshot({
        path: `../../../../.vitest-screenshots/containers-temporary-${width}.png`,
      });
    } finally {
      await unmount();
    }
  }
});

test("captures the empty running list and the retained search state", async () => {
  fixture.running = [];

  for (const width of [720, 380]) {
    await page.viewport(width + 32, 1000);
    const { container, root, unmount } = mount(width);
    try {
      await renderPage(container, root);
      await expect
        .poll(() => container.querySelector('[data-testid="container-inventory-empty"]'))
        .not.toBeNull();
      expect(container.querySelector('[data-testid="containers-search"]')).toBeNull();
      expectNoHorizontalOverflow(container);
      await page.screenshot({
        path: `../../../../.vitest-screenshots/containers-empty-${width}.png`,
      });
    } finally {
      await unmount();
    }
  }
});

test("captures the unavailable runtime and the empty running list", async () => {
  fixture.runtime = { available: false, runtime: null, version: null };
  for (const width of [720, 380]) {
    await page.viewport(width + 32, 1000);
    const { container, root, unmount } = mount(width);
    try {
      await renderPage(container, root);
      await expect
        .poll(() => container.textContent ?? "")
        .toContain("Docker or Podman isn't installed or reachable on this computer.");
      expectNoHorizontalOverflow(container);
      await page.screenshot({
        path: `../../../../.vitest-screenshots/containers-unavailable-${width}.png`,
      });
    } finally {
      await unmount();
    }
  }
});
