import React, { act } from "react";
import { createRoot } from "react-dom/client";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { page } from "vitest/browser";
import { DesignToolsHarness as AmbleDesignPanel } from "./design-tools-harness";
import { forgetSessions } from "../../../../../../extensions/amble-design/client/state/session";
import { darkTheme, lightTheme } from "@/styles/theme";
import { toPluginTheme } from "@/plugins/theme";

const openScreen = () => undefined;

// Stream D (exports and the System page). Same mock setup as panel-mount.browser.test.tsx.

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

const PAGE_HTML = `<!doctype html><html><head><meta charset="utf-8"><title>Landing</title>
<style>body{margin:0;font-family:system-ui;background:#0f1115;color:#f4f4f5}.hero{padding:48px}h1{font-size:40px;margin:0 0 12px}
a{display:inline-block;padding:10px 18px;border-radius:8px;background:#6366f1;color:#fff}</style></head>
<body><div class="hero"><h1>Build apps from your phone</h1><p>Amble runs your project on <strong>your computer</strong>.</p>
<a href="https://lyre.test/start">Get started</a><img alt="Logo" src="data:image/png;base64,iVBORw0KGgo="></div></body></html>`;

const SYSTEMS = ["Claude", "Linear", "Stripe", "Vercel", "Notion", "shadcn"].map((name) => ({
  id: name.toLowerCase(),
  kind: "system" as const,
  name: name === "Claude" ? "Claude (Anthropic)" : name,
  summary: `${name} tokens and components.`,
  license: "Apache-2.0",
  fileCount: 14,
  entry: "system/kit.html",
  creatable: false,
}));

const DESIGN_SECTIONS = ["Theme", "Colors", "Typography", "Layout", "Components", "Motion", "Rules"]
  .map((name) => `## ${name}\n\nAccent #c96442 on #f5f4ed.\n`)
  .join("\n");
const DESIGN_MD = `# Design System Inspired by Claude\n\n${DESIGN_SECTIONS}`;
const DESIGN_MD_DE = `# Designsystem nach Claude (Deutsch)\n\n${DESIGN_SECTIONS}`;

const TOKENS_CSS = `:root{--bg:#f5f4ed;--surface:#faf9f5;--fg:#141413;--accent:#c96442;--radius-md:8px;--space-4:16px;
--font-display:"Georgia",serif;--text-xl:1.25rem}
[data-theme="dark"]{--bg:#141413;--fg:#f5f4ed}`;

function kit(label: string, bg: string, fg: string) {
  return `<!doctype html><html><body style="margin:0;background:${bg};color:${fg};font-family:system-ui"><h1 style="padding:32px">${label}</h1></body></html>`;
}

const CLAUDE_FILES = [
  "DESIGN.md",
  "DESIGN-de.md",
  "manifest.json",
  "tokens.css",
  "preview/colors.html",
  "preview/typography.html",
  "system/kit.html",
  "system/kit.dark.html",
  "system/artifacts/landing.html",
];

const CLAUDE_CONTENT: Record<string, string> = {
  "DESIGN.md": DESIGN_MD,
  "DESIGN-de.md": DESIGN_MD_DE,
  "manifest.json": JSON.stringify({
    category: "AI & LLM",
    description: "Warm parchment canvas with a terracotta accent.",
    source: { origin: "OpenDesign curated fixture" },
    preview: {
      pages: [
        { path: "preview/colors.html", title: "Colours page" },
        { path: "preview/typography.html", title: "Type page" },
      ],
    },
  }),
  "tokens.css": TOKENS_CSS,
  "preview/colors.html": kit("Colours preview marker", "#faf9f5", "#141413"),
  "preview/typography.html": kit("Type preview marker", "#faf9f5", "#141413"),
  "system/kit.html": kit("Claude light kit marker", "#faf9f5", "#141413"),
  "system/kit.dark.html": kit("Claude dark kit marker", "#141413", "#faf9f5"),
  "system/artifacts/landing.html": kit("Sample landing marker", "#ffffff", "#111111"),
};

interface Baton {
  exists: boolean;
  content: string;
  revision: number;
  updatedAt: number | null;
  source: { kind: string; presetId?: string; locale?: string } | null;
  validation: unknown;
}

const summary = (errors = 0, warnings = 0, sections: string[] = []) => ({
  ok: errors === 0,
  findings: [],
  summary: {
    bytes: 0,
    lines: 0,
    hasFrontmatter: false,
    title: null,
    sections,
    colorValues: 0,
    errors,
    warnings,
    infos: 0,
  },
});

let baton: Baton;
let state: { artifacts: Record<string, unknown>[]; html: Record<string, string>; revision: number };

const PNG_BYTES = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3];

function install(options: { render?: boolean; presets?: "six" | "none" | "bare" } = {}) {
  state = {
    artifacts: [
      {
        id: "landing-page",
        title: "Landing page",
        kind: "page",
        revision: 2,
        bytes: PAGE_HTML.length,
        createdAt: 1_790_000_000_000,
        updatedAt: 1_790_100_000_000,
      },
    ],
    html: { "landing-page": PAGE_HTML },
    revision: 3,
  };
  baton = {
    exists: false,
    content: "",
    revision: 0,
    updatedAt: null,
    source: null,
    validation: summary(),
  };
  const snapshot = () => ({
    revision: state.revision,
    artifacts: state.artifacts,
    canUndo: false,
    canRedo: false,
  });
  fixture.handlers.list_design_artifacts = snapshot;
  fixture.handlers.read_design_artifact = (input) => {
    const id = (input as { artifactId: string }).artifactId;
    return { artifact: state.artifacts.find((item) => item.id === id), html: state.html[id] };
  };
  fixture.handlers.list_design_presets = () =>
    options.presets === "none"
      ? { systems: [], skills: [], templates: [] }
      : { systems: options.presets === "bare" ? [SYSTEMS[1]] : SYSTEMS, skills: [], templates: [] };
  fixture.handlers.get_design_preset = (input) => {
    const { id, path } = input as { id: string; path?: string };
    const summaryItem = SYSTEMS.find((system) => system.id === id)!;
    const files = id === "claude" ? CLAUDE_FILES : ["DESIGN.md"];
    const content =
      id === "claude"
        ? CLAUDE_CONTENT[path ?? "DESIGN.md"]
        : path
          ? undefined
          : `# ${summaryItem.name}\n`;
    if (content === undefined)
      throw new Error("LYRE_DESIGN_PRESET_FILE_NOT_FOUND: Unknown preset file.");
    return {
      preset: { ...summaryItem, files },
      file: { path: path ?? "DESIGN.md", mediaType: "text/plain", content },
    };
  };
  fixture.handlers.create_design_artifact = (input) => {
    const { title, kind, html } = input as { title: string; kind: string; html: string };
    const artifact = {
      id: "claude-anthropic-design",
      title,
      kind,
      revision: 1,
      bytes: html.length,
      createdAt: 1,
      updatedAt: 2,
    };
    state.artifacts.unshift(artifact);
    state.html[artifact.id] = html;
    state.revision += 1;
    return { snapshot: snapshot(), document: { artifact, html } };
  };
  fixture.handlers.get_export_capabilities = () => ({
    render: Boolean(options.render),
    browser: options.render ? "Google Chrome" : null,
    formats: options.render ? ["png", "pdf"] : [],
    maxBytes: 6 * 1024 * 1024,
  });
  fixture.handlers.export_design = (input) => {
    const { format } = input as { format: "png" | "pdf" };
    return {
      format,
      fileName: `landing-page.${format}`,
      mediaType: format === "png" ? "image/png" : "application/pdf",
      bytes: PNG_BYTES.length,
      path: "C:/data/exports/landing-page.png",
      base64: btoa(String.fromCharCode(...PNG_BYTES)),
    };
  };
  fixture.handlers.get_workspace_design_system = () => ({ ...baton });
  fixture.handlers.set_workspace_design_system = (input) => {
    const { content, source } = input as { content: string; source: Baton["source"] };
    baton = {
      exists: true,
      content,
      revision: baton.revision + 1,
      updatedAt: 1_790_200_000_000,
      source,
      validation: summary(0, 1, [
        "Theme",
        "Colors",
        "Typography",
        "Layout",
        "Components",
        "Motion",
        "Rules",
      ]),
    };
    return { ...baton };
  };
  fixture.handlers.validate_design_md = () => ({
    ...summary(0, 1),
    findings: [
      {
        severity: "warning",
        code: "colors.none",
        path: "document",
        message: "No colour values found.",
      },
    ],
  });
}

let root: ReturnType<typeof createRoot> | null = null;
let container: HTMLElement | null = null;
const downloads: { name: string; bytes: Uint8Array }[] = [];
let originalClick: typeof HTMLAnchorElement.prototype.click;

beforeEach(() => {
  fixture.calls = [];
  downloads.length = 0;
  originalClick = HTMLAnchorElement.prototype.click;
  // Capture downloads instead of letting the browser save files.
  HTMLAnchorElement.prototype.click = function capture(this: HTMLAnchorElement) {
    if (this.download) {
      const name = this.download;
      void fetch(this.href)
        .then((response) => response.arrayBuffer())
        .then((buffer) => downloads.push({ name, bytes: new Uint8Array(buffer) }));
    }
  };
});

afterEach(async () => {
  forgetSessions();
  HTMLAnchorElement.prototype.click = originalClick;
  document.querySelectorAll('iframe[title="Print preview"]').forEach((frame) => frame.remove());
  await act(async () => root?.unmount());
  container?.remove();
  root = null;
  container = null;
  fixture.handlers = {};
});

async function mount(options: { dark: boolean; compact?: boolean }) {
  await page.viewport(options.compact ? 420 : 960, 800);
  container = document.createElement("div");
  container.style.cssText = `width:${options.compact ? 420 : 780}px;height:800px;display:flex;position:relative`;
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
  await settle(1200);
  window.removeEventListener("error", onError);
  return errors;
}

const settle = (ms = 500) => new Promise((resolve) => setTimeout(resolve, ms));

async function shot(name: string) {
  await page.screenshot({
    path: `.vitest-screenshots/design-stream-d/${name}.png`,
    element: container!,
  });
}

async function openLanding() {
  await page.getByRole("button", { name: /^Landing page, / }).click();
  await settle(600);
}

async function openExportMenu() {
  await page.getByRole("button", { name: "Export", exact: true }).click();
  await settle(200);
}

function frames(): HTMLIFrameElement[] {
  return [...container!.querySelectorAll("iframe")];
}

function frameWith(marker: string): HTMLIFrameElement | undefined {
  return frames().find((frame) => (frame.getAttribute("srcdoc") ?? "").includes(marker));
}

async function waitForDownload(name: string) {
  for (let attempt = 0; attempt < 30; attempt += 1) {
    const found = downloads.find((item) => item.name === name);
    if (found) return found;
    await settle(100);
  }
  throw new Error(
    `No download named ${name}. Got: ${downloads.map((item) => item.name).join(", ")}`,
  );
}

// --- Export menu ------------------------------------------------------------------------------

test("Export menu lists the client formats and hides server formats without a local browser", async () => {
  install({ render: false });
  const errors = await mount({ dark: true });
  await openLanding();
  await openExportMenu();
  for (const label of [
    "Download HTML",
    "Download Markdown",
    "Download ZIP",
    "Print or save as PDF",
  ]) {
    expect(container!.textContent).toContain(label);
  }
  expect(container!.textContent).not.toContain("Download PNG");
  expect(container!.textContent).not.toContain("Download PDF file");
  expect(errors).toEqual([]);
  await shot("export-menu-dark");
});

test("Export menu adds PNG and PDF file entries when the host reports a browser", async () => {
  install({ render: true });
  await mount({ dark: false });
  await openLanding();
  await openExportMenu();
  expect(container!.textContent).toContain("Download PNG");
  expect(container!.textContent).toContain("Download PDF file");
  expect(container!.textContent).toContain("Made by Google Chrome");
  await shot("export-menu-light-render");
});

test("Markdown export downloads the design text", async () => {
  install();
  await mount({ dark: true });
  await openLanding();
  await openExportMenu();
  await page.getByRole("menuitem", { name: "Download Markdown" }).click();
  const file = await waitForDownload("landing-page.md");
  const text = new TextDecoder().decode(file.bytes);
  expect(text).toContain("# Build apps from your phone");
  expect(text).toContain("**your computer**");
  expect(text).toContain("[Get started](https://lyre.test/start)");
  expect(text).toContain("*[image: Logo]*");
  expect(text).not.toContain("font-family");
});

test("ZIP export downloads a real archive with index.html, assets and a README", async () => {
  install();
  await mount({ dark: true });
  await openLanding();
  await openExportMenu();
  await page.getByRole("menuitem", { name: "Download ZIP" }).click();
  const file = await waitForDownload("landing-page.zip");
  expect(file.bytes[0]).toBe(0x50);
  expect(file.bytes[1]).toBe(0x4b);
  const text = new TextDecoder("latin1").decode(file.bytes);
  expect(text).toContain("index.html");
  expect(text).toContain("assets/images/asset-001.png");
  expect(text).toContain("README.txt");
  expect(text).toContain('src="assets/images/asset-001.png"');
});

test("Print opens a sandboxed print frame without same-origin access", async () => {
  install();
  await mount({ dark: true });
  await openLanding();
  await openExportMenu();
  await page.getByRole("menuitem", { name: "Print or save as PDF" }).click();
  await settle(100);
  const frame = document.querySelector('iframe[title="Print preview"]') as HTMLIFrameElement | null;
  expect(frame).not.toBeNull();
  const sandbox = frame!.getAttribute("sandbox") ?? "";
  expect(sandbox).toBe("allow-scripts allow-modals");
  expect(sandbox).not.toContain("allow-same-origin");
  expect(frame!.getAttribute("srcdoc")).toContain("Build apps from your phone");
  expect(container!.textContent).toContain("print dialog");
});

test("PNG export calls export_design with the stage size and saves the file", async () => {
  install({ render: true });
  await mount({ dark: true });
  await openLanding();
  await openExportMenu();
  await page.getByRole("menuitem", { name: "Download PNG" }).click();
  const file = await waitForDownload("landing-page.png");
  expect([...file.bytes]).toEqual(PNG_BYTES);
  const call = fixture.calls.find((item) => item.name === "export_design")!;
  expect(call.input).toMatchObject({
    artifactId: "landing-page",
    format: "png",
    viewport: { width: 1280, height: 800 },
  });
});

// --- System page ------------------------------------------------------------------------------

async function openSystem() {
  await openLanding();
  await page.getByRole("button", { name: "System", exact: true }).click();
  await settle(900);
}

test("System page shows the brand card, tokens, light and dark kit", async () => {
  install();
  const errors = await mount({ dark: true });
  await openSystem();
  const text = container!.textContent ?? "";
  expect(text).toContain("Claude (Anthropic)");
  expect(text).toContain("Warm parchment canvas with a terracotta accent.");
  expect(text).toContain("Licence Apache-2.0");
  expect(text).toContain("OpenDesign curated fixture");
  expect(container!.querySelector('[aria-label="accent #c96442"]')).not.toBeNull();
  const kitFrame = frameWith("Claude light kit marker");
  expect(kitFrame).toBeTruthy();
  expect(kitFrame!.getAttribute("sandbox")).toBe("");
  await page.getByRole("button", { name: "Dark", exact: true }).first().click();
  await settle(700);
  expect(frameWith("Claude dark kit marker")).toBeTruthy();
  expect(container!.querySelector('[aria-label="bg #141413"]')).not.toBeNull();
  expect(errors).toEqual([]);
  await shot("system-dark");
});

test("System page opens preview pages and samples in script-less frames and switches language", async () => {
  install();
  await mount({ dark: false });
  await openSystem();
  await page.getByRole("button", { name: "Preview pages", exact: true }).click();
  await settle(600);
  const preview = frameWith("Colours preview marker");
  expect(preview).toBeTruthy();
  expect(preview!.getAttribute("sandbox")).toBe("");
  await page.getByRole("button", { name: "Type page", exact: true }).click();
  await settle(500);
  expect(frameWith("Type preview marker")).toBeTruthy();
  await page.getByRole("button", { name: "Sample artifacts", exact: true }).click();
  await settle(600);
  expect(frameWith("Sample landing marker")).toBeTruthy();
  await page.getByRole("button", { name: "Deutsch", exact: true }).click();
  await settle(600);
  expect(container!.textContent).toContain("Designsystem nach Claude (Deutsch)");
  expect(container!.textContent).toContain("DESIGN-de.md");
  await shot("system-light");
});

test("Use this system for a new design creates a design that carries the system tokens", async () => {
  install();
  await mount({ dark: true });
  await openSystem();
  await page.getByRole("button", { name: "Use this system for a new design" }).click();
  await settle(900);
  const call = fixture.calls.find((item) => item.name === "create_design_artifact")!;
  const input = call.input as { title: string; html: string };
  expect(input.title).toBe("Claude (Anthropic) design");
  expect(input.html).toContain('data-amble-design-system="claude"');
  expect(input.html).toContain("--accent:#c96442");
});

test("Workspace DESIGN.md can be set from the system, in the chosen language, and validated", async () => {
  install();
  await mount({ dark: true });
  await openSystem();
  expect(container!.textContent).toContain("No workspace DESIGN.md yet");
  await page.getByRole("button", { name: "Deutsch", exact: true }).click();
  await settle(500);
  await page.getByRole("button", { name: "Use as workspace DESIGN.md" }).click();
  await settle(700);
  const set = fixture.calls.find((item) => item.name === "set_workspace_design_system")!;
  expect(set.input).toMatchObject({
    content: DESIGN_MD_DE,
    expectedRevision: 0,
    source: { kind: "preset", presetId: "claude", locale: "de" },
  });
  expect(container!.textContent).toContain("Revision 1 · 7 sections · 0 errors · 1 warnings");
  await page.getByRole("button", { name: "Validate", exact: true }).click();
  await settle(500);
  expect(container!.textContent).toContain("No colour values found.");
});

test("System page degrades when a system ships only DESIGN.md, and when no systems exist", async () => {
  install({ presets: "bare" });
  await mount({ dark: false });
  await openSystem();
  let text = container!.textContent ?? "";
  expect(text).toContain("This system ships no token file.");
  expect(text).toContain("This system has no component kit.");
  expect(text).toContain("Only English is available for this system.");
  expect(frames().filter((frame) => frame.getAttribute("title")?.includes("Linear"))).toEqual([]);
  await root!.unmount();
  container!.remove();
  root = null;
  fixture.handlers = {};
  forgetSessions();
  install({ presets: "none" });
  await mount({ dark: false });
  await openSystem();
  text = container!.textContent ?? "";
  expect(text).toContain("No design systems are installed.");
});

test("System page works in a compact layout", async () => {
  install();
  const errors = await mount({ dark: true, compact: true });
  await openLanding();
  await page.getByRole("button", { name: "More" }).click();
  await settle(200);
  await page.getByRole("menuitem", { name: "System" }).click();
  await settle(900);
  expect(container!.textContent).toContain("Claude (Anthropic)");
  expect(errors).toEqual([]);
  await shot("system-compact-dark");
});
