import React, { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { page } from "vitest/browser";
import type { McpServerSummary } from "@getpaseo/protocol/mcp-registry";

// Closes the sheet, toolbar and menu import loop, which importOriginal never finishes loading.
vi.mock("@/components/ui/menu/menu-surface", () => ({
  MenuSurface: () => null,
  useMenuSurface: () => null,
  isSubPageOpen: () => false,
}));
vi.mock("@/components/ui/menu/menu-item", () => ({
  MenuCheckboxItem: () => null,
  MenuHint: () => null,
  MenuItem: () => null,
  MenuLabel: () => null,
  MenuPage: () => null,
  MenuSeparator: () => null,
  MenuTextField: () => null,
  menuRowContentInset: () => 0,
}));
vi.mock("@getpaseo/highlight", async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  darkHighlightColors: {},
  lightHighlightColors: {},
}));

// Real English copy resolved from the shipped resource, so a screenshot review reads
// what a person would see rather than a key. An unresolvable key throws, so a stale
// key cannot pass as a passing screenshot.
vi.mock("react-i18next", async () => {
  const { en } = await import("@/features/navigation/i18n-overlay/locales/en");
  const resolve = (node: unknown, path: string[]): string | undefined => {
    let current: unknown = node;
    for (const segment of path) {
      if (typeof current !== "object" || current === null) return undefined;
      current = (current as Record<string, unknown>)[segment];
    }
    return typeof current === "string" ? current : undefined;
  };
  // i18next keeps `key` in the source and stores `key_one` / `key_other`.
  const lookup = (key: string, values: Record<string, string | number>): string | undefined => {
    const path = key.split(".");
    const count = values.count;
    if (typeof count === "number") {
      const last = path[path.length - 1]!;
      const plural = resolve(en, [
        ...path.slice(0, -1),
        `${last}_${count === 1 ? "one" : "other"}`,
      ]);
      if (plural !== undefined) return plural;
    }
    return resolve(en, path);
  };
  return {
    initReactI18next: { type: "3rdParty", init: () => undefined },
    useTranslation: () => ({
      t: (key: string, values: Record<string, string | number> = {}) => {
        const template = lookup(key, values);
        if (template === undefined) throw new Error(`Missing English copy for ${key}`);
        return template.replace(/\{\{(\w+)\}\}/gu, (match, name: string) => {
          const value = values[name];
          return value === undefined ? match : String(value);
        });
      },
    }),
  };
});

const fixture = vi.hoisted(() => ({ mode: "dark" as "dark" | "light" }));

// Real product palettes and RN-web layout. The sheet is a device/presentation gate.
vi.mock("react-native-unistyles", async () => {
  const { darkTheme, lightTheme } = await import("@/styles/theme");
  const current = () => (fixture.mode === "dark" ? darkTheme : lightTheme);
  type Styles = Record<string, unknown>;
  return {
    useUnistyles: () => ({ theme: current(), rt: {} }),
    UnistylesRuntime: { themeName: "dark", setTheme: () => undefined },
    StyleSheet: {
      absoluteFillObject: { position: "absolute", top: 0, right: 0, bottom: 0, left: 0 },
      create: (styles: Styles | ((theme: ReturnType<typeof current>) => Styles)) =>
        new Proxy(
          {},
          {
            get: (_target, key: string) =>
              typeof styles === "function" ? styles(current())[key] : styles[key],
          },
        ),
    },
    withUnistyles: (
      Component: React.ElementType,
      mapping?: (theme: ReturnType<typeof current>) => object,
    ) =>
      function Themed({
        uniProps,
        ...props
      }: {
        uniProps?: (theme: ReturnType<typeof current>) => object;
      }) {
        return React.createElement(Component, {
          ...props,
          ...mapping?.(current()),
          ...uniProps?.(current()),
        });
      },
  };
});

vi.mock("@/components/adaptive-modal-sheet", async (importOriginal) => {
  const originalSheet = await importOriginal<typeof import("@/components/adaptive-modal-sheet")>();
  const SheetReact = await import("react");
  function MockSheet({
    children,
    footer,
  }: {
    children?: React.ReactNode;
    footer?: React.ReactNode;
  }) {
    return SheetReact.createElement(
      "div",
      { "data-testid": "mcp-sheet" },
      SheetReact.createElement("div", { "data-testid": "mcp-sheet-body" }, children),
      SheetReact.createElement("div", { "data-testid": "mcp-sheet-footer" }, footer),
    );
  }
  return {
    ...originalSheet,
    AdaptiveModalSheet: MockSheet,
    AdaptiveTextInput: () => null,
    SheetHeader: () => null,
    SHEET_HORIZONTAL_PADDING_SCALE: 6,
    SHEET_HEADER_CLOSE_PADDING_SCALE: 2,
  };
});

import { McpToolsList, type McpToolsListProps } from "./tools-list";
import { mcpSupportSummary } from "./support";

const OUT = "../../../../../../../output/mcp-tools/visual";

const local = (over: Partial<McpServerSummary> = {}): McpServerSummary => ({
  name: "github",
  transport: "stdio",
  command: "npx -y @modelcontextprotocol/server-github",
  host: null,
  url: null,
  alwaysLoad: false,
  envNames: [],
  headerNames: [],
  ...over,
});

const allSupport = mcpSupportSummary([
  { provider: "claude", status: "ready", enabled: true, label: "Claude", supportsMcpServers: true },
  { provider: "codex", status: "ready", enabled: true, label: "Codex", supportsMcpServers: true },
  {
    provider: "opencode",
    status: "ready",
    enabled: true,
    label: "OpenCode",
    supportsMcpServers: true,
  },
]);

const partialSupport = mcpSupportSummary([
  { provider: "claude", status: "ready", enabled: true, label: "Claude", supportsMcpServers: true },
  { provider: "codex", status: "ready", enabled: true, label: "Codex", supportsMcpServers: true },
  { provider: "pi", status: "ready", enabled: true, label: "Pi", supportsMcpServers: false },
]);

let container: HTMLDivElement;
let root: Root;

beforeEach(() => {
  vi.stubGlobal("React", React);
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  document.body.style.margin = "0";
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
});

afterEach(async () => {
  await act(async () => root.unmount());
  container.remove();
  vi.unstubAllGlobals();
});

function baseProps(over: Partial<McpToolsListProps> = {}): McpToolsListProps {
  return {
    computerName: "Studio Mac",
    state: { kind: "ready", servers: [] },
    support: allSupport,
    canManage: true,
    onAdd: () => undefined,
    onPaste: () => undefined,
    onRetry: () => undefined,
    onEdit: () => undefined,
    onDuplicate: () => undefined,
    onRemove: () => undefined,
    ...over,
  };
}

async function renderAt(width: number, height: number, node: React.ReactNode, key: string) {
  const { darkTheme, lightTheme } = await import("@/styles/theme");
  const theme = fixture.mode === "dark" ? darkTheme : lightTheme;
  await page.viewport(width, height);
  document.body.style.background = theme.colors.background;
  await act(async () => root.render(node));
  const surface =
    document.querySelector<HTMLElement>('[data-testid="mcp-tools-list-root"]') ??
    document.querySelector<HTMLElement>('[data-testid="mcp-sheet-body"]')!;
  // The capture is only evidence if the real palette reached the DOM. Measure a text
  // node: a container View has no colour of its own and would read as the default.
  const probe = surface.querySelector<HTMLElement>(
    '[data-testid^="mcp-tools-row-"][data-testid$="-github"] b, [data-testid="mcp-tools-subtitle"] b, [data-testid="mcp-tools-subtitle"]',
  );
  if (probe) {
    const color = getComputedStyle(probe).color;
    expect(color, `${key} text colour came from the real theme`).not.toBe("rgb(0, 0, 0)");
  }
  await page.screenshot({ path: `${OUT}/${key}.png`, element: surface });
  return surface;
}

describe("Tools destination with the real theme", () => {
  for (const mode of ["dark", "light"] as const) {
    for (const [width, height] of [
      [1280, 800],
      [390, 844],
    ] as const) {
      it(`renders the empty state at ${width}px in ${mode}`, async () => {
        fixture.mode = mode;
        const surface = await renderAt(
          width,
          height,
          <McpToolsList {...baseProps({ state: { kind: "ready", servers: [] } })} />,
          `empty-${mode}-${width}`,
        );
        expect(surface.textContent).toContain("No tools connected yet");
        expect(surface.textContent).toContain("Connect an MCP server");
        expect(surface.querySelector('[data-testid="mcp-tools-empty-add"]')).not.toBeNull();
        expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(width);
      });

      it(`renders three tools including a long name at ${width}px in ${mode}`, async () => {
        fixture.mode = mode;
        const servers = [
          local(),
          local({
            name: "design-system-internal-bridge-with-a-very-long-name",
            command: "node /opt/company/tools/design-bridge/dist/index.js --config ./bridge.json",
            envNames: ["DESIGN_TOKEN"],
          }),
          local({
            name: "sentry",
            transport: "http",
            command: null,
            host: "mcp.sentry.dev",
            url: "https://mcp.sentry.dev/mcp",
            headerNames: ["Authorization"],
          }),
        ];
        const surface = await renderAt(
          width,
          height,
          <McpToolsList
            {...baseProps({ state: { kind: "ready", servers }, support: partialSupport })}
          />,
          `list-${mode}-${width}`,
        );
        for (const name of [
          "github",
          "design-system-internal-bridge-with-a-very-long-name",
          "sentry",
        ]) {
          expect(
            surface.querySelector(`[data-testid="mcp-tools-row-${name}"]`),
            name,
          ).not.toBeNull();
        }
        // The long name truncates on one line rather than wrapping the row taller.
        const title = surface.querySelector<HTMLElement>(
          '[data-testid="mcp-tools-row-design-system-internal-bridge-with-a-very-long-name"]',
        )!.textContent!;
        expect(title).toContain("design-system-internal-bridge-with-a-very-long-name");
        // Support is stated once for the page, naming the agent that cannot.
        expect(surface.querySelectorAll('[data-testid="mcp-tools-support-note"]')).toHaveLength(1);
        expect(surface.textContent).toContain(
          "Works with Claude and Codex. Pi can't use tools yet.",
        );
        // No row repeats it.
        expect(surface.textContent).not.toContain("Not available in Pi");
        // The subtitle names the command, and never an environment value.
        expect(surface.textContent).toContain("npx -y @modelcontextprotocol/server-github");
        expect(surface.textContent).not.toContain("DESIGN_TOKEN=");
        expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(width);
      });

      it(`renders the older-host state at ${width}px in ${mode}`, async () => {
        fixture.mode = mode;
        const surface = await renderAt(
          width,
          height,
          <McpToolsList {...baseProps({ state: { kind: "olderHost" } })} />,
          `older-host-${mode}-${width}`,
        );
        expect(surface.textContent).toContain("Update Studio Mac to add tools.");
        // No form is offered on a host that cannot apply a registry.
        expect(surface.querySelector('[data-testid="mcp-tools-add"]')).toBeNull();
      });

      it(`renders the read-only state at ${width}px in ${mode}`, async () => {
        fixture.mode = mode;
        const surface = await renderAt(
          width,
          height,
          <McpToolsList
            {...baseProps({
              canManage: false,
              state: { kind: "ready", servers: [local()] },
            })}
          />,
          `read-only-${mode}-${width}`,
        );
        expect(surface.textContent).toContain("Only people with Full Access can change tools.");
        expect(surface.querySelector('[data-testid="mcp-tools-add"]')).toBeNull();
        expect(surface.querySelector('[data-testid="mcp-tools-row-menu-github"]')).toBeNull();
      });

      it(`renders the loading skeleton at ${width}px in ${mode}`, async () => {
        fixture.mode = mode;
        const surface = await renderAt(
          width,
          height,
          <McpToolsList {...baseProps({ state: { kind: "loading" } })} />,
          `loading-${mode}-${width}`,
        );
        expect(surface.querySelector('[data-testid="mcp-tools-loading"]')).not.toBeNull();
      });
    }
  }
});

it("filters saved names and transport metadata without losing row actions or showing an empty setup state", async () => {
  const onEdit = vi.fn();
  await act(async () =>
    root.render(
      <McpToolsList
        {...baseProps({
          embedded: true,
          query: "github stdio",
          state: {
            kind: "ready",
            servers: [local(), local({ name: "docs", command: "docs-server" })],
          },
          onEdit,
        })}
      />,
    ),
  );
  expect(document.querySelector('[data-testid="mcp-tools-row-github"]')).not.toBeNull();
  expect(document.querySelector('[data-testid="mcp-tools-row-docs"]')).toBeNull();
  expect(document.querySelector('[data-testid="mcp-tools-add"]')).toBeNull();
  await page.getByTestId("mcp-tools-row-open-github").click();
  expect(onEdit).toHaveBeenCalledOnce();
  await act(async () =>
    root.render(
      <McpToolsList
        {...baseProps({ embedded: true, query: "absent", state: { kind: "ready", servers: [] } })}
      />,
    ),
  );
  expect(document.querySelector('[data-testid="mcp-tools-empty"]')).toBeNull();
});
