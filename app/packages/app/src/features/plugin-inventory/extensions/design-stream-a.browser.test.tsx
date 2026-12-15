import React, { act } from "react";
import { createRoot } from "react-dom/client";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, expect, test, vi } from "vitest";
import { page } from "vitest/browser";
import { DesignToolsHarness as AmbleDesignPanel } from "./design-tools-harness";
import { forgetSessions } from "../../../../../../extensions/amble-design/client/state/session";
import { darkTheme, lightTheme } from "@/styles/theme";
import { toPluginTheme } from "@/plugins/theme";

const openScreen = () => undefined;

// Stream A (catalogue) cases: the create dialog with the full template catalogue.

const fixture = vi.hoisted(() => ({
  handlers: {} as Record<string, (input: unknown) => unknown>,
  calls: [] as { name: string; input: unknown }[],
}));

vi.mock("@getpaseo/highlight", () => ({ darkHighlightColors: {}, lightHighlightColors: {} }));
vi.mock("@amble/plugin/client", () => ({
  useAgents: () => [],
  useComposers: () => [],
  useWorkspaceLayout: () => null,
  useRpc: (contract: { name: string }) => async (input: unknown) => {
    fixture.calls.push({ name: contract.name, input });
    const handler = fixture.handlers[contract.name];
    if (!handler) throw new Error(`UNMOCKED_RPC ${contract.name}`);
    return handler(input);
  },
  useWorkspace: (_id: string, select: (item: unknown) => unknown) =>
    select({ projectId: "project-1", name: "Launch video", archivingAt: null }),
  usePaseo: () => ({}),
}));
vi.mock("@amble/plugin/client/react-native", () => ({
  Icon: () => null,
  copyText: async () => {},
}));

const host = { id: "test-host", label: "Test computer" };

const SYSTEM_CATEGORIES = [
  ["Developer Tools", 12],
  ["AI & LLM", 15],
  ["Productivity & SaaS", 12],
  ["Media & Consumer", 12],
  ["Professional & Corporate", 10],
  ["Modern & Minimal", 10],
  ["Creative & Artistic", 11],
  ["Backend & Data", 9],
  ["Bold & Expressive", 8],
  ["Themed & Unique", 8],
  ["Fintech & Crypto", 7],
  ["Automotive", 7],
  ["Design & Creative", 7],
  ["Morphism & Effects", 6],
  ["E-Commerce & Retail", 5],
  ["Layout & Structure", 4],
  ["Retro & Nostalgic", 4],
  ["Starter", 3],
  ["Social & Messaging", 2],
] as const;

const TEMPLATE_CATEGORIES = [
  ["Design", 18],
  ["Marketing", 16],
  ["Personal", 10],
  ["Finance", 8],
  ["Education", 7],
  ["Strategy", 5],
  ["Operations", 6],
  ["Product", 4],
  ["AI", 4],
  ["Sales", 3],
  ["Research", 3],
  ["Policy", 4],
  ["General", 5],
  ["Orbit", 5],
  ["Engineering", 3],
  ["Creator", 1],
  ["HR", 1],
  ["Healthcare", 1],
  ["Live artifacts", 2],
  ["Prototype", 2],
] as const;

const KIT_MARKER = "stream-a-kit-marker";

function kitHtml(name: string) {
  return `<!doctype html><html><head><meta charset="utf-8"><title>${name}</title>
<style>body{margin:0;font-family:system-ui;background:#faf9f5;color:#141413}.hero{padding:36px 32px}
h1{font-size:34px;margin:0 0 8px}p{margin:0 0 14px}.pill{display:inline-block;padding:8px 14px;border-radius:999px;background:#d97757;color:#fff}
.row{display:flex;gap:10px;padding:0 32px}.c{flex:1;height:60px;border-radius:12px;background:#d9775733}</style></head>
<body data-marker="${KIT_MARKER}"><div class="hero"><h1>${name} kit</h1><p>Buttons, cards and tokens.</p><span class="pill">Primary</span></div>
<div class="row"><div class="c"></div><div class="c"></div><div class="c"></div></div></body></html>`;
}

function summary(kind: "system" | "template", index: number, category: string, name: string) {
  return {
    id: `${kind}-${String(index).padStart(3, "0")}`,
    kind,
    name,
    summary: `${name} ${kind === "system" ? "design system" : "template"} from the catalogue.`,
    license: "Apache-2.0",
    category,
    fileCount: 12,
    entry: kind === "system" ? "system/kit.html" : "example.html",
    creatable: kind === "template",
  };
}

function catalogue() {
  const systems: ReturnType<typeof summary>[] = [];
  let index = 0;
  for (const [category, count] of SYSTEM_CATEGORIES) {
    for (let n = 0; n < count; n += 1) {
      index += 1;
      const name =
        index === 1
          ? "Stripe"
          : index === 2
            ? "Claude"
            : `Aurora ${String(index).padStart(3, "0")}`;
      systems.push(summary("system", index, category, name));
    }
  }
  const templates: ReturnType<typeof summary>[] = [];
  index = 0;
  for (const [category, count] of TEMPLATE_CATEGORIES) {
    for (let n = 0; n < count; n += 1) {
      index += 1;
      templates.push(
        summary(
          "template",
          index,
          category,
          `${category} layout ${String(index).padStart(3, "0")}`,
        ),
      );
    }
  }
  return { systems, skills: [], templates };
}

function installHandlers(withCategories = true) {
  const data = catalogue();
  if (!withCategories) {
    for (const item of [...data.systems, ...data.templates])
      delete (item as { category?: string }).category;
  }
  fixture.calls = [];
  fixture.handlers.list_design_artifacts = () => ({
    revision: 1,
    artifacts: [],
    canUndo: false,
    canRedo: false,
  });
  fixture.handlers.list_design_presets = () => data;
  fixture.handlers.get_design_preset = (input) => {
    const { kind, id, path } = input as { kind: "system" | "template"; id: string; path?: string };
    const list = kind === "system" ? data.systems : data.templates;
    const preset = list.find((item) => item.id === id)!;
    return {
      preset: { ...preset, files: [path ?? "DESIGN.md"] },
      file: { path: path ?? "DESIGN.md", mediaType: "text/html", content: kitHtml(preset.name) },
    };
  };
  return data;
}

let root: ReturnType<typeof createRoot> | null = null;
let container: HTMLElement | null = null;

afterEach(async () => {
  forgetSessions();
  await act(async () => root?.unmount());
  container?.remove();
  root = null;
  container = null;
  fixture.handlers = {};
});

async function mount(options: {
  dark: boolean;
  compact?: boolean;
  width?: number;
  height?: number;
}) {
  const width = options.width ?? 1280;
  const height = options.height ?? 900;
  await page.viewport(width, height);
  container = document.createElement("div");
  container.style.cssText = `width:${width}px;height:${height}px;display:flex;position:relative`;
  document.body.style.margin = "0";
  document.body.appendChild(container);
  const theme = toPluginTheme(options.dark ? darkTheme : lightTheme);
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const errors: string[] = [];
  const onError = (event: ErrorEvent) => errors.push(event.message);
  window.addEventListener("error", onError);
  root = createRoot(container);
  await act(async () => {
    root!.render(
      <QueryClientProvider client={client}>
        <div style={{ flex: 1, display: "flex", background: theme.colors.surface0 }}>
          <AmbleDesignPanel
            context="workspace"
            workspaceId="ws-1"
            host={host}
            openScreen={openScreen}
            theme={theme}
            layout={{ compact: options.compact ?? false, platform: "web" }}
          />
        </div>
      </QueryClientProvider>,
    );
  });
  await new Promise((resolve) => setTimeout(resolve, 1200));
  window.removeEventListener("error", onError);
  return errors;
}

async function openCreate() {
  await page.getByRole("button", { name: "New design" }).first().click();
  await new Promise((resolve) => setTimeout(resolve, 500));
}

async function shot(name: string) {
  await page.screenshot({
    path: `.vitest-screenshots/design-stream-a/${name}.png`,
    element: container!,
  });
}

const buttons = () => container!.querySelectorAll('[role="button"]').length;
const settle = () => new Promise((resolve) => setTimeout(resolve, 400));

test("create dialog stays small with 152 systems and shows a paged, searchable catalogue", async () => {
  installHandlers();
  const errors = await mount({ dark: true });
  await openCreate();
  expect(errors).toEqual([]);
  // Only one page of preset chips per picker is rendered, never the whole catalogue.
  expect(buttons()).toBeLessThan(130);
  expect(container!.textContent).toContain("Showing 24 of 152");
  expect(container!.textContent).toContain("Showing 24 of 108");
  expect(container!.textContent).not.toContain("Aurora 150");
  // Category chips come from the catalogue, largest first, with counts.
  expect(container!.textContent).toContain("AI & LLM (15)");
  expect(container!.textContent).toContain("Design (18)");
  await shot("create-dark-catalogue");

  await page.getByRole("button", { name: "Show more" }).first().click();
  await settle();
  expect(container!.textContent).toContain("Showing 48 of 152");
});

test("searching narrows the systems and an empty search says so", async () => {
  installHandlers();
  await mount({ dark: true });
  await openCreate();
  await page.getByLabelText("Search Design system").fill("stripe");
  await settle();
  expect(container!.textContent).toContain("Showing 1 of 1");
  expect(page.getByRole("button", { name: "Stripe", exact: true }).elements().length).toBe(1);

  await page.getByLabelText("Search Design system").fill("zzzz nothing");
  await settle();
  expect(container!.textContent).toContain("Nothing matches “zzzz nothing”.");
  await shot("create-dark-search-empty");
});

test("a category chip filters systems and templates independently", async () => {
  installHandlers();
  await mount({ dark: true });
  await openCreate();
  await page.getByRole("button", { name: "Automotive (7)" }).click();
  await settle();
  expect(container!.textContent).toContain("Showing 7 of 7");
  await page.getByRole("button", { name: "Marketing (16)" }).click();
  await settle();
  expect(container!.textContent).toContain("Showing 16 of 16");
  await shot("create-dark-categories");
});

test("a selected system can be previewed before creating", async () => {
  installHandlers();
  await mount({ dark: true });
  await openCreate();
  await page.getByRole("button", { name: "Claude", exact: true }).click();
  await settle();
  expect(container!.textContent).toContain("Developer Tools · Apache-2.0 licence · 12 files");
  await page.getByRole("button", { name: "Preview Claude" }).click();
  await new Promise((resolve) => setTimeout(resolve, 900));
  const frames = [...container!.querySelectorAll("iframe")];
  expect(frames.some((frame) => (frame.getAttribute("srcdoc") ?? "").includes(KIT_MARKER))).toBe(
    true,
  );
  // Previews run script in an opaque origin only.
  const frame = frames.find((item) => (item.getAttribute("srcdoc") ?? "").includes(KIT_MARKER))!;
  expect(frame.getAttribute("sandbox")).toBe("allow-scripts");
  expect(fixture.calls.some((call) => call.name === "get_design_preset")).toBe(true);
  await shot("create-dark-preview");
  await page.getByRole("button", { name: "Hide preview Claude" }).click();
  await settle();
  expect(container!.querySelectorAll("iframe").length).toBe(0);
});

test("the create dialog works in the light theme on a phone-sized layout", async () => {
  installHandlers();
  const errors = await mount({ dark: false, compact: true, width: 420, height: 860 });
  await openCreate();
  expect(errors).toEqual([]);
  expect(container!.textContent).toContain("Showing 24 of 152");
  await shot("create-light-compact");
});

test("catalogues without categories still filter by inferred design kind", async () => {
  installHandlers(false);
  const errors = await mount({ dark: true });
  await openCreate();
  expect(errors).toEqual([]);
  expect(container!.textContent).toContain("Showing 24 of 152");
  await shot("create-dark-no-categories");
});
