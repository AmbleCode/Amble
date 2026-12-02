/* eslint-disable react-perf/jsx-no-new-object-as-prop -- Synthetic fixtures mount the section with fresh props per test. */
import React, { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, expect, test, vi } from "vitest";
import { page, userEvent } from "vitest/browser";
import type { McpServerSummary } from "@getpaseo/protocol/mcp-registry";
import { botsPresetsResources } from "@/i18n/resources/bots-presets";

vi.mock("expo-router", () => {
  const unexpectedNavigation = () => {
    throw new Error("Preset fixture must not navigate");
  };
  const router = { push: unexpectedNavigation, replace: unexpectedNavigation };
  return { router, useRouter: () => router, usePathname: () => "/" };
});

vi.mock("@getpaseo/highlight", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@getpaseo/highlight")>()),
  darkHighlightColors: {},
  lightHighlightColors: {},
}));

// The host preflight needs a live host; the sheet body is what these cases exercise.
vi.mock("@/features/safety/configuration-preflight", () => ({
  HostConfigurationPreflight: () => null,
}));

// Real English copy. The sheet resolves from the shipped catalog and the presets from their own
// resource, so an unresolvable key fails the test instead of showing a key.
vi.mock("react-i18next", async (importOriginal) => {
  const actual = await importOriginal<typeof import("react-i18next")>();
  const { en } = await import("@/features/navigation/i18n-overlay/locales/en");
  const { botsPresetsResources: presets } = await import("@/i18n/resources/bots-presets");
  const resolve = (node: unknown, path: string[]): string | undefined => {
    let current: unknown = node;
    for (const segment of path) {
      if (typeof current !== "object" || current === null) return undefined;
      current = (current as Record<string, unknown>)[segment];
    }
    return typeof current === "string" ? current : undefined;
  };
  return {
    ...actual,
    useTranslation: () => ({
      t: (key: string, values: Record<string, string | number> = {}) => {
        const template = key.startsWith("botsPresets.")
          ? (presets.en as Record<string, string>)[key.slice("botsPresets.".length)]
          : resolve(en, key.split("."));
        if (template === undefined) throw new Error(`Missing English copy for ${key}`);
        return template.replace(/\{\{(\w+)\}\}/gu, (match, name: string) =>
          values[name] === undefined ? match : String(values[name]),
        );
      },
    }),
  };
});

vi.mock("@/components/adaptive-modal-sheet", async () => {
  const react = await import("react");
  const { AdaptiveTextInput } = await import("@/components/adaptive-text-input");
  const Nothing = () => null;
  function MockSheet({
    children,
    footer,
    visible,
  }: {
    visible: boolean;
    children?: React.ReactNode;
    footer?: React.ReactNode;
  }) {
    if (!visible) return null;
    return react.createElement(
      "div",
      { "data-testid": "mcp-sheet" },
      react.createElement("div", null, children),
      react.createElement("div", null, footer),
    );
  }
  return {
    AdaptiveModalSheet: MockSheet,
    AdaptiveTextInput,
    SheetHeader: Nothing,
    SheetBackground: Nothing,
    SheetHandle: Nothing,
    SheetDragArea: Nothing,
    SheetBottomInset: Nothing,
    SheetHeaderIconButton: Nothing,
    SheetHeaderSubtitle: Nothing,
    SheetHeaderView: Nothing,
    InlineHeaderView: Nothing,
    SheetFooter: Nothing,
    FULL_SHEET_SNAP_POINTS: ["92%"],
    SHEET_HORIZONTAL_PADDING_SCALE: 6,
    SHEET_HEADER_CLOSE_PADDING_SCALE: 2,
  };
});

import { McpServerSheet } from "@/features/mcp/mcp-servers/server-sheet";
import { ConnectionPresets, type PresetRegistry, type BotsPresetPorts } from "./presets-section";

const EN = botsPresetsResources.en;
const save = vi.fn(async () => ({ ok: true }) as const);
const refresh = vi.fn();
const saved = (name: string, url: string, headerNames: string[] = []): McpServerSummary => ({
  name,
  transport: "http",
  command: null,
  host: new URL(url).host,
  url,
  alwaysLoad: false,
  envNames: [],
  headerNames,
});

const mounted: Array<() => Promise<void>> = [];
afterEach(async () => {
  while (mounted.length) await mounted.pop()!();
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});

async function mount(
  width: number,
  registry: Partial<PresetRegistry> = {},
  options: { active?: boolean } = {},
) {
  vi.stubGlobal("React", React);
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  await page.viewport(width, 900);
  const full: PresetRegistry = { state: "ready", servers: [], save, refresh, ...registry };
  const ports: BotsPresetPorts = {
    useRegistry: () => full,
    computerName: () => "Studio Mac",
    AddSheet: McpServerSheet,
  };
  const container = document.createElement("div");
  container.style.cssText = "height:100vh;overflow:auto;padding:8px;box-sizing:border-box";
  document.body.append(container);
  const root = createRoot(container);
  await act(async () =>
    root.render(
      <ConnectionPresets serverId="s1" presets={ports} active={options.active ?? true} />,
    ),
  );
  mounted.push(async () => {
    await act(async () => root.unmount());
    container.remove();
  });
  return container;
}
const text = (container: HTMLElement) => container.textContent ?? "";
const noOverflow = (container: HTMLElement) =>
  expect(container.scrollWidth).toBeLessThanOrEqual(container.clientWidth);
const addButton = (container: HTMLElement, name: string) =>
  container.querySelector<HTMLElement>(`[aria-label="Add ${name} from a preset"]`);

for (const width of [1440, 390]) {
  test(`lists the presets with auth and read or change access at ${width}px`, async () => {
    const container = await mount(width);
    const body = text(container);
    for (const name of ["Notion", "GitHub", "Linear", "Exa", "Parallel Search"])
      expect(body).toContain(name);
    expect(body).toContain("Server: mcp.notion.com");
    expect(body).toContain("You sign in with your Notion account.");
    expect(body).toContain("Can change: create and edit pages.");
    expect(body).toContain(EN.writesOff);
    expect(body).toContain(EN.readOnly);
    // Nothing reads Ready before a connection has been tested.
    expect(body).not.toMatch(/\bReady\b/);
    noOverflow(container);
  });

  test(`choosing a preset opens the existing sheet pre-filled and saves nothing at ${width}px`, async () => {
    const container = await mount(width);
    await act(async () => addButton(container, "Notion")!.click());
    const sheet = document.querySelector<HTMLElement>('[data-testid="mcp-sheet"]');
    expect(sheet).not.toBeNull();
    const values = [...sheet!.querySelectorAll<HTMLInputElement>("input, textarea")].map(
      (input) => input.value,
    );
    expect(values).toContain("https://mcp.notion.com/mcp");
    expect(values).toContain("notion");
    // No header, token or secret field was filled in by the preset.
    expect(sheet!.textContent).not.toMatch(/Bearer|Authorization:/);
    expect(save).not.toHaveBeenCalled();
    expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(width);
  });
}

test("keyboard: Tab reaches an Add button and Enter opens the sheet", async () => {
  const container = await mount(1440);
  const first = addButton(container, "Notion")!;
  first.focus();
  expect(document.activeElement).toBe(first);
  await userEvent.keyboard("{Enter}");
  expect(document.querySelector('[data-testid="mcp-sheet"]')).not.toBeNull();
  expect(save).not.toHaveBeenCalled();
});

test("a saved server with the preset's host and path shows as added, with no Add button", async () => {
  const container = await mount(390, {
    servers: [saved("work-notion-with-a-very-long-name-".repeat(3), "https://mcp.notion.com/mcp")],
  });
  expect(text(container)).toContain("Added as work-notion");
  expect(text(container)).toContain("Added does not prove sign-in works.");
  expect(addButton(container, "Notion")).toBeNull();
  expect(addButton(container, "GitHub")).not.toBeNull();
  noOverflow(container);
});

test("a server named like a preset but on another host is not treated as added", async () => {
  const container = await mount(1440, {
    servers: [saved("notion", "https://mcp.notion.com.evil.test/mcp")],
  });
  expect(addButton(container, "Notion")).not.toBeNull();
});

test("a taken name gets a free suggestion and the existing server is untouched", async () => {
  const container = await mount(1440, {
    servers: [saved("notion", "https://example.com/mcp", ["Authorization"])],
  });
  await act(async () => addButton(container, "Notion")!.click());
  const values = [
    ...document.querySelectorAll<HTMLInputElement>('[data-testid="mcp-sheet"] input'),
  ].map((input) => input.value);
  expect(values).toContain("notion-2");
  expect(save).not.toHaveBeenCalled();
});

test.each([
  ["offline", EN.state_offline],
  ["olderHost", EN.state_olderHost],
  ["denied", EN.state_denied],
  ["loading", EN.state_loading],
] as const)("%s disables every Add button and says why", async (state, message) => {
  const container = await mount(390, { state });
  expect(text(container)).toContain(message);
  for (const name of ["Notion", "GitHub", "Linear", "Exa", "Parallel Search"]) {
    const control = addButton(container, name)!;
    expect(control.getAttribute("aria-disabled")).toBe("true");
    await act(async () => control.click());
  }
  expect(document.querySelector('[data-testid="mcp-sheet"]')).toBeNull();
});

test("an inactive panel cannot open the sheet", async () => {
  const container = await mount(1440, {}, { active: false });
  await act(async () => addButton(container, "Notion")!.click());
  expect(document.querySelector('[data-testid="mcp-sheet"]')).toBeNull();
});

test("a read error shows Try again, which refreshes", async () => {
  const container = await mount(390, { state: "error" });
  expect(text(container)).toContain(EN.state_error);
  const retry = [...container.querySelectorAll<HTMLElement>('[role="button"]')].find(
    (node) => node.textContent === EN.retry,
  )!;
  await act(async () => retry.click());
  expect(refresh).toHaveBeenCalledTimes(1);
});

test("search with no match shows the empty state, and clearing it restores the list", async () => {
  const container = await mount(390);
  const input = container.querySelector<HTMLInputElement>(`input[placeholder="${EN.search}"]`)!;
  await userEvent.fill(input, "zzzz-nothing");
  expect(text(container)).toContain(EN.empty);
  expect(addButton(container, "Notion")).toBeNull();
  await userEvent.fill(input, "lin");
  expect(addButton(container, "Linear")).not.toBeNull();
  expect(addButton(container, "Notion")).toBeNull();
});
