import React, { act } from "react";
import type { Root } from "react-dom/client";
import { createRegistriesRoot } from "@/core-actions/testing";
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
  const root = createRegistriesRoot(container);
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
