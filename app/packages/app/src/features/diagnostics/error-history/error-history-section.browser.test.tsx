import React, { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { page } from "vitest/browser";
import { i18n } from "@/i18n/i18next";
import { darkTheme, lightTheme } from "@/styles/theme";

const SHOTS = "../../../../../../../output/diagnostics-grouping-20261002";

vi.mock("@react-native-async-storage/async-storage", () => ({
  default: { getItem: async () => null, setItem: async () => {}, removeItem: async () => {} },
}));
vi.mock("expo-crypto", () => ({
  randomUUID: () => "00000000-0000-4000-8000-000000000000",
  getRandomBytes: () => new Uint8Array(16),
  digestStringAsync: async () => "",
  digest: async () => new Uint8Array(0),
  CryptoDigestAlgorithm: { SHA256: "SHA-256" },
  CryptoEncoding: { HEX: "hex" },
}));
// The browser project has no global expo-router mock; redact.ts reaches host-runtime, which
// imports the router. Provide the same minimal surface the unit setup uses.
vi.mock("expo-router", () => {
  const router = {
    back: vi.fn(),
    canGoBack: vi.fn(() => false),
    navigate: vi.fn(),
    push: vi.fn(),
    replace: vi.fn(),
    setParams: vi.fn(),
  };
  const Passthrough = ({ children }: { children?: React.ReactNode }) => children;
  return {
    router,
    Redirect: () => null,
    useRouter: () => router,
    usePathname: () => "/",
    useGlobalSearchParams: () => ({}),
    useLocalSearchParams: () => ({}),
    Stack: Object.assign(Passthrough, { Screen: () => null }),
  };
});
vi.mock("expo-clipboard", () => ({ setStringAsync: vi.fn(async () => {}) }));
vi.mock("expo-asset", () => ({ Asset: { fromModule: () => ({ uri: "" }) } }));
vi.mock("@/contexts/toast-context", async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  useToast: () => ({ copied: vi.fn(), error: vi.fn(), show: vi.fn() }),
}));

import { ErrorHistorySection } from "./error-history-section";
import { useErrorHistoryStore } from "./store";

interface Mounted {
  root: Root;
  container: HTMLDivElement;
}

const mounted: Mounted[] = [];
const fixture = vi.hoisted(() => ({ theme: "light" as "light" | "dark" }));
vi.mock("react-native-unistyles", async (importOriginal) => {
  const actual = await importOriginal<typeof import("react-native-unistyles")>();
  const themes = await import("@/styles/theme");
  const theme = () => (fixture.theme === "dark" ? themes.darkTheme : themes.lightTheme);
  return {
    ...actual,
    StyleSheet: {
      create: (styles: unknown) =>
        typeof styles === "function"
          ? new Proxy({}, { get: (_target, key) => styles(theme())[key] })
          : styles,
    },
  };
});

function mount(): HTMLDivElement {
  const container = document.createElement("div");
  container.style.width = "100%";
  container.style.maxWidth = "720px";
  container.style.margin = "0 auto";
  container.style.padding = "16px";
  container.style.boxSizing = "border-box";
  document.body.style.backgroundColor = (
    fixture.theme === "dark" ? darkTheme : lightTheme
  ).colors.surface0;
  document.body.appendChild(container);
  const root = createRoot(container);
  act(() => root.render(<ErrorHistorySection />));
  mounted.push({ root, container });
  return container;
}

beforeAll(async () => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  await i18n.changeLanguage("en");
});

afterEach(() => {
  for (const item of mounted.splice(0)) {
    act(() => item.root.unmount());
    item.container.remove();
  }
  fixture.theme = "light";
  document.body.style.zoom = "";
  document.documentElement.style.fontSize = "";
});

function seed() {
  useErrorHistoryStore.getState().clearAll();
  const first = useErrorHistoryStore.getState().record({
    code: "PREVIEW_DISCONNECTED",
    deviceKind: "app",
    deviceId: "client:studio-mac",
    deviceLabel: "Studio Mac",
    projectId: "p1",
  });
  useErrorHistoryStore.getState().record({
    code: "PREVIEW_ACCESS_REVOKED",
    deviceKind: "app",
    deviceId: "client:studio-mac",
    deviceLabel: "Studio Mac",
    projectId: "p1",
  });
  return first;
}

describe("ErrorHistorySection in a real browser", () => {
  it("renders recent issue cards, quick filters and the local-source note at desktop", async () => {
    await page.viewport(1024, 900);
    seed();
    const container = mount();
    expect(container.querySelector('[data-testid="error-history-section"]')).not.toBeNull();
    expect(container.querySelector('[data-testid="error-history-quick"]')).not.toBeNull();
    expect(container.querySelector('[data-testid="error-history-source"]')?.textContent).toContain(
      "this device",
    );
    expect(container.textContent).toContain("Unresolved");
    expect(container.scrollWidth).toBeLessThanOrEqual(container.clientWidth + 1);
    await page.screenshot({
      path: `${SHOTS}/recovery-desktop-default-1024.png`,
      element: document.body,
    });
  });

  it("expands an issue into guidance and technical details", async () => {
    await page.viewport(1024, 900);
    const first = seed();
    const container = mount();
    const toggle = container.querySelector<HTMLElement>(
      `[data-testid="error-history-issue-toggle-${first.id}"]`,
    );
    expect(toggle).not.toBeNull();
    act(() => {
      toggle!.click();
    });
    expect(container.textContent).toContain("What to do next");
    const techToggle = container.querySelector<HTMLElement>(
      `[data-testid="error-history-tech-toggle-${first.id}"]`,
    );
    act(() => {
      techToggle!.click();
    });
    expect(
      container.querySelector(`[data-testid="error-history-tech-${first.id}"]`),
    ).not.toBeNull();
    expect(container.textContent).toContain("PREVIEW_");
    await page.screenshot({
      path: `${SHOTS}/recovery-desktop-expanded-1024.png`,
      element: document.body,
    });
  });

  it("keeps the card and controls inside a narrow phone width", async () => {
    await page.viewport(390, 844);
    seed();
    const container = mount();
    expect(container.scrollWidth).toBeLessThanOrEqual(container.clientWidth + 1);
    await page.screenshot({
      path: `${SHOTS}/recovery-phone-390.png`,
      element: document.body,
    });
  });

  it("stays readable with enlarged text", async () => {
    await page.viewport(390, 844);
    document.documentElement.style.fontSize = "20px";
    document.body.style.zoom = "1.3";
    seed();
    const container = mount();
    expect(container.textContent).toContain("Unresolved");
    await page.screenshot({
      path: `${SHOTS}/recovery-phone-enlarged-390.png`,
      element: document.body,
    });
  });

  it("exposes a keyboard-focusable, labelled issue control", async () => {
    await page.viewport(1024, 900);
    const first = seed();
    const container = mount();
    const toggle = container.querySelector<HTMLElement>(
      `[data-testid="error-history-issue-toggle-${first.id}"]`,
    );
    expect(toggle?.getAttribute("role")).toBe("button");
    expect(toggle?.getAttribute("aria-label")?.length ?? 0).toBeGreaterThan(0);
    act(() => {
      toggle!.focus();
    });
    expect(document.activeElement).toBe(toggle);
    act(() => {
      toggle!.click();
    });
    expect(container.textContent).toContain("What to do next");
  });
});

it.each([390, 1024])(
  "keeps recurring errors collapsed with accessible history at %ipx",
  async (width) => {
    await page.viewport(width, 900);
    for (const theme of ["light", "dark"] as const) {
      fixture.theme = theme;
      useErrorHistoryStore.getState().clearAll();
      const entries = Array.from({ length: 24 }, (_, index) =>
        useErrorHistoryStore.getState().record({
          code: "PREVIEW_DISCONNECTED",
          deviceKind: "app",
          deviceId: "client:studio-mac",
          deviceLabel: "Studio computer with a long descriptive name",
          projectId: "p1",
          sessionId: `session-${index}`,
          context: { attempt: String(index) },
          at: new Date(Date.UTC(2026, 9, 2, 12, 0, index)).toISOString(),
        }),
      );
      const container = mount();
      expect(container.textContent).toContain("All issues (1)");
      expect(container.textContent).toContain("Unresolved (1)");
      expect(container.textContent).toContain("24 saved occurrences");
      expect(
        container.querySelectorAll('[data-testid^="error-history-issue-toggle-"]'),
      ).toHaveLength(1);
      const toggle = container.querySelector<HTMLElement>(
        `[data-testid="error-history-issue-toggle-${entries[23].id}"]`,
      )!;
      act(() => toggle.focus());
      expect(document.activeElement).toBe(toggle);
      expect(toggle.getAttribute("aria-expanded")).toBe("false");
      await page.screenshot({ path: `${SHOTS}/grouped-${theme}-${width}.png`, element: container });
      act(() => toggle.click());
      expect(toggle.getAttribute("aria-expanded")).toBe("true");
      expect(container.textContent).toContain("Occurrence history");
      expect(
        container.querySelectorAll('[data-testid^="error-history-occurrence-toggle-"]'),
      ).toHaveLength(8);
      const occurrence = container.querySelector<HTMLElement>(
        `[data-testid="error-history-occurrence-toggle-${entries[22].id}"]`,
      )!;
      act(() => occurrence.click());
      const tech = container.querySelector<HTMLElement>(
        `[data-testid="error-history-occurrence-tech-toggle-${entries[22].id}"]`,
      )!;
      act(() => tech.click());
      expect(container.textContent).toContain("session-22");
      expect(container.scrollWidth).toBeLessThanOrEqual(container.clientWidth + 1);
      await page.screenshot({ path: `${SHOTS}/history-${theme}-${width}.png`, element: container });
      act(() => toggle.click());
      expect(container.textContent).not.toContain("Occurrence history");
      const item = mounted.pop()!;
      act(() => item.root.unmount());
      item.container.remove();
    }
  },
);
