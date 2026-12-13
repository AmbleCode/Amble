import React, { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { page } from "vitest/browser";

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
// Public review entries import host navigation; this fixture never navigates.
vi.mock("expo-router", () => {
  const unexpectedNavigation = () => {
    throw new Error("Review browser fixture must not navigate");
  };
  const router = {
    push: unexpectedNavigation,
    replace: unexpectedNavigation,
    dismissTo: unexpectedNavigation,
    back: unexpectedNavigation,
  };
  return {
    router,
    useRouter: () => router,
    useLocalSearchParams: () => ({}),
    useGlobalSearchParams: () => ({}),
    usePathname: () => "/",
  };
});

vi.mock("@getpaseo/highlight", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@getpaseo/highlight")>()),
  darkHighlightColors: {},
  lightHighlightColors: {},
}));

// Real English copy from the shipped resource. An unresolvable key throws, so a
// screenshot can never quietly show a key instead of the product's wording.
vi.mock("react-i18next", async (importOriginal) => {
  const actual = await importOriginal<typeof import("react-i18next")>();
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
    ...actual,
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

// The sheet presentation (bottom sheet vs modal) is a device gate. The body and the
// footer are what this review is about, so the frame is replaced and the content is not.
vi.mock("@/components/adaptive-modal-sheet", async (importOriginal) => {
  const react = await import("react");
  // Preserve the module's real header and input exports; only the frame is replaced.
  const actual = await importOriginal<typeof import("@/components/adaptive-modal-sheet")>();
  function MockSheet({
    children,
    footer,
    visible,
    keepMounted,
  }: {
    visible: boolean;
    keepMounted?: boolean;
    children?: React.ReactNode;
    footer?: React.ReactNode;
  }) {
    if (!visible && !keepMounted) return null;
    return react.createElement(
      "div",
      { "data-testid": "mcp-sheet", hidden: !visible },
      react.createElement("div", { "data-testid": "mcp-sheet-body" }, children),
      react.createElement("div", { "data-testid": "mcp-sheet-footer" }, footer),
    );
  }
  return {
    ...actual,
    AdaptiveModalSheet: MockSheet,
    AdaptiveTextInput: actual.AdaptiveTextInput,
    SheetHeader: () => null,
    SHEET_HORIZONTAL_PADDING_SCALE: 6,
    SHEET_HEADER_CLOSE_PADDING_SCALE: 2,
  };
});

import { McpServerSheet, type McpSheetTarget } from "./server-sheet";
import { McpPasteSheet } from "./paste-sheet";
import { draftFromSummary, emptyMcpServerDraft, validateMcpServerDraft } from "./form-model";

const OUT = "../../../../../../../output/mcp-tools/visual";
const EMPTY_NAMES: readonly string[] = [];
const GITHUB_NAMES: readonly string[] = ["github"];
const ADD_TARGET: McpSheetTarget = { mode: "add" };
const SENTRY_TARGET: McpSheetTarget = {
  mode: "edit",
  server: {
    name: "sentry",
    transport: "http",
    command: null,
    host: "mcp.sentry.dev",
    url: "https://mcp.sentry.dev/mcp",
    alwaysLoad: true,
    envNames: [],
    headerNames: ["Authorization"],
  },
};
const DOCS_TARGET: McpSheetTarget = {
  mode: "edit",
  server: {
    name: "docs",
    transport: "http",
    url: "https://example.com/mcp",
    host: "example.com",
    command: null,
    alwaysLoad: false,
    envNames: [],
    headerNames: [],
  },
};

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

async function shoot(width: number, height: number, node: React.ReactNode, key: string) {
  const { darkTheme, lightTheme } = await import("@/styles/theme");
  const theme = fixture.mode === "dark" ? darkTheme : lightTheme;
  await page.viewport(width, height);
  document.body.style.background = theme.colors.background;
  await act(async () => root.render(node));
  const sheet = document.querySelector<HTMLElement>('[data-testid="mcp-sheet"]')!;
  expect(sheet).not.toBeNull();
  expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(width);
  await page.screenshot({ path: `${OUT}/${key}.png`, element: sheet });
  return sheet;
}

const noopSave = async () => ({ ok: true }) as const;

function noopClose() {
  return undefined;
}

describe("Add/edit sheet with the real theme", () => {
  for (const mode of ["dark", "light"] as const) {
    for (const [width, height] of [
      [1280, 800],
      [390, 844],
    ] as const) {
      it(`shows the local command form at ${width}px in ${mode}`, async () => {
        fixture.mode = mode;
        const sheet = await shoot(
          width,
          height,
          <McpServerSheet
            computerName="Studio Mac"
            target={ADD_TARGET}
            existingNames={EMPTY_NAMES}
            onClose={noopClose}
            onSave={noopSave}
          />,
          `sheet-local-${mode}-${width}`,
        );
        const text = sheet.textContent!;
        expect(text).toContain("Local command");
        expect(text).toContain("Runs a program on Studio Mac (stdio).");
        expect(text).toContain("Remote server");
        // The trust note is always visible for a local command.
        expect(text).toContain("Only add tools you trust.");
        // Untouched: a disabled primary and nothing else. No reason line yet.
        expect(sheet.querySelector('[data-testid="mcp-sheet-first-unmet"]')).toBeNull();
        expect(text).not.toContain("Enter the command to run.");
        // The selected type card states its state in text, not only a border.
        expect(sheet.querySelector('[data-testid="mcp-sheet-type-local-selected"]')).not.toBeNull();
        expect(
          sheet.querySelector('[data-testid="mcp-sheet-type-remote-unselected"]'),
        ).not.toBeNull();
        // Placeholders show the shape of a real entry.
        const placeholders = [...sheet.querySelectorAll("input, textarea")].map(
          (node) => node.getAttribute("placeholder") ?? "",
        );
        expect(placeholders).toContain("github");
        expect(placeholders).toContain("npx");
        const submit = sheet.querySelector<HTMLElement>('[data-testid="mcp-sheet-submit"]')!;
        expect(submit.getAttribute("aria-disabled")).toBe("true");
      });

      it(`shows the remote server form at ${width}px in ${mode}`, async () => {
        fixture.mode = mode;
        const sheet = await shoot(
          width,
          height,
          <McpServerSheet
            computerName="Studio Mac"
            target={SENTRY_TARGET}
            existingNames={EMPTY_NAMES}
            onClose={noopClose}
            onSave={noopSave}
          />,
          `sheet-remote-${mode}-${width}`,
        );
        const text = sheet.textContent!;
        expect(text).toContain("Remote server");
        expect(text).toContain("Connects to a URL (HTTP or SSE).");
        // A saved secret comes back as a mask with a Replace action, never the value.
        const replace = sheet.querySelector<HTMLElement>(
          '[data-testid="mcp-sheet-headers-replace-0"]',
        );
        expect(replace, "Replace is present for a saved secret").not.toBeNull();
        expect(replace!.getAttribute("role")).toBe("button");
        expect(text).not.toContain("Bearer ");
        // alwaysLoad reopens with the advanced disclosure already showing.
        expect(text).toContain("Always load this tool's functions");
        const submit = sheet.querySelector<HTMLElement>('[data-testid="mcp-sheet-submit"]')!;
        expect(submit.getAttribute("aria-disabled")).not.toBe("true");
      });

      it(`shows the paste preview with one invalid entry at ${width}px in ${mode}`, async () => {
        fixture.mode = mode;
        const sheet = await shoot(
          width,
          height,
          <McpPasteSheet existingNames={GITHUB_NAMES} onClose={noopClose} onAdd={noopSave} />,
          `paste-empty-${mode}-${width}`,
        );
        expect(sheet.textContent).toContain("Paste JSON from a tool's docs.");
      });
    }
  }
});

describe("paste preview contents", () => {
  it("shows a valid, a conflicting and an invalid entry with distinct outcomes", async () => {
    fixture.mode = "dark";
    await page.viewport(1280, 800);
    const sheet = await shoot(
      1280,
      800,
      <McpPasteSheet existingNames={GITHUB_NAMES} onClose={noopClose} onAdd={noopSave} />,
      "paste-preview-dark-1280",
    );
    // Fill the textarea the way a person pastes, then re-render the preview.
    const input = sheet.querySelector<HTMLTextAreaElement | HTMLInputElement>(
      "textarea, input, [contenteditable=true]",
    );
    expect(input, "paste input").not.toBeNull();
    const setValue = (node: HTMLTextAreaElement | HTMLInputElement, value: string) => {
      const proto =
        node.tagName === "TEXTAREA"
          ? window.HTMLTextAreaElement.prototype
          : window.HTMLInputElement.prototype;
      Object.getOwnPropertyDescriptor(proto, "value")!.set!.call(node, value);
      node.dispatchEvent(new Event("input", { bubbles: true }));
    };
    await act(async () => {
      setValue(
        input!,
        JSON.stringify({
          mcpServers: {
            github: { command: "npx", args: ["-y", "server-github"] },
            broken: { type: "http" },
          },
        }),
      );
    });
    const text = sheet.textContent!;
    expect(text).toContain("2 servers found");
    expect(text).toContain("Local command");
    expect(text).not.toContain("stdio");
    expect(text).toContain("Will replace your existing \u201cgithub\u201d");
    expect(text).toContain("Missing URL");
    // Only the valid entry is addable, and one is spelled as one.
    expect(text).toContain("Add 1 tool");
    expect(text).not.toContain("Add 1 tools");
    // Capture after the paste, so the review sees the preview and its outcomes.
    await page.screenshot({ path: `${OUT}/paste-preview-dark-1280.png`, element: sheet });
  });
});

describe("draftFromSummary keeps a saved server editable", () => {
  it("round-trips a saved local server without losing the command or its mask", () => {
    const draft = draftFromSummary({
      name: "github",
      transport: "stdio",
      command: "npx -y server-github",
      host: null,
      url: null,
      alwaysLoad: false,
      envNames: ["GITHUB_TOKEN"],
      headerNames: [],
    });
    const result = validateMcpServerDraft(draft);

    expect(result.config).toEqual({
      type: "stdio",
      command: "npx",
      args: ["-y", "server-github"],
      env: { GITHUB_TOKEN: "•••• (saved)" },
    });
  });

  it("starts a blank draft on the local type, which is the common case", () => {
    expect(emptyMcpServerDraft().type).toBe("local");
  });
});

describe("retained MCP drafts", () => {
  it("saves a valid edited server through the existing host writer", async () => {
    const save = vi.fn(noopSave);
    await act(async () =>
      root.render(
        <McpServerSheet
          computerName="Computer"
          target={DOCS_TARGET}
          existingNames={EMPTY_NAMES}
          onClose={noopClose}
          onSave={save}
        />,
      ),
    );
    await page.getByTestId("mcp-sheet-submit").click();
    expect(save).toHaveBeenCalledWith({
      servers: { docs: { type: "http", url: "https://example.com/mcp" } },
    });
  });
  it("restores pasted input and its preview after hiding presentation", async () => {
    const add = vi.fn(noopSave);
    const renderSheet = (visible: boolean) => (
      <McpPasteSheet
        visible={visible}
        existingNames={EMPTY_NAMES}
        onClose={noopClose}
        onAdd={add}
      />
    );
    await act(async () => root.render(renderSheet(true)));
    const json = JSON.stringify({ docs: { type: "http", url: "https://example.com/mcp" } });
    await page.getByTestId("mcp-paste-input").fill(json);
    await act(async () => root.render(renderSheet(false)));
    expect((document.querySelector('[data-testid="mcp-sheet"]') as HTMLElement).hidden).toBe(true);
    await act(async () => root.render(renderSheet(true)));
    expect(
      (document.querySelector('[data-testid="mcp-paste-input"]') as HTMLTextAreaElement).value,
    ).toBe(json);
    expect(document.querySelector('[data-testid="mcp-paste-item-docs"]')).not.toBeNull();
    expect(add).not.toHaveBeenCalled();
  });
});
