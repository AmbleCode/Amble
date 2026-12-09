import React, { act } from "react";
import { createRoot } from "react-dom/client";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, expect, test, vi } from "vitest";
import { page } from "vitest/browser";
import { VideoEditorPanel } from "../../../../../../extensions/video-editor/client/panel";
import { AmbleDesignPanel } from "../../../../../../extensions/amble-design/client/panel";
import { forgetSessions } from "../../../../../../extensions/amble-design/client/state/session";
import { darkTheme, lightTheme } from "@/styles/theme";
import { toPluginTheme } from "@/plugins/theme";

const openScreen = () => undefined;

const fixture = vi.hoisted(() => ({
  handlers: {} as Record<string, (input: unknown) => unknown>,
  errors: [] as string[],
}));

vi.mock("@getpaseo/highlight", () => ({ darkHighlightColors: {}, lightHighlightColors: {} }));
vi.mock("@amble/plugin/client", () => ({
  useRpc: (contract: { name: string }) => async (input: unknown) => {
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
const NOW = "2026-11-02T12:00:00.000Z";

function videoSnapshot(populated: boolean) {
  const base = {
    schemaVersion: 2,
    revision: populated ? 7 : 1,
    title: populated ? "Launch teaser" : "Untitled video",
    width: 1920,
    height: 1080,
    fps: 30,
    background: "#000000",
    updatedAt: NOW,
    assets: populated
      ? [
          {
            id: "asset1",
            kind: "video",
            name: "intro-footage.mp4",
            mime: "video/mp4",
            bytes: 18_400_000,
            duration: 24.5,
            width: 1920,
            height: 1080,
            missing: false,
            source: { kind: "store", key: "k1" },
          },
          {
            id: "asset2",
            kind: "audio",
            name: "theme.mp3",
            mime: "audio/mpeg",
            bytes: 3_200_000,
            duration: 60,
            width: null,
            height: null,
            missing: false,
            source: { kind: "store", key: "k2" },
          },
        ]
      : [],
    tracks: [
      { id: "V1", kind: "video", name: "Video 1", muted: false, hidden: false },
      { id: "A1", kind: "audio", name: "Audio 1", muted: false, hidden: false },
      { id: "T1", kind: "title", name: "Titles", muted: false, hidden: false },
    ],
    clips: populated
      ? [
          {
            id: "c1",
            kind: "media",
            trackId: "V1",
            assetId: "asset1",
            start: 0,
            duration: 12,
            inPoint: 5,
            opacity: 1,
            volume: 1,
            muted: false,
          },
          {
            id: "c2",
            kind: "media",
            trackId: "V1",
            assetId: "asset1",
            start: 12,
            duration: 8,
            inPoint: 0,
            opacity: 1,
            volume: 1,
            muted: false,
          },
          {
            id: "c3",
            kind: "media",
            trackId: "A1",
            assetId: "asset2",
            start: 0,
            duration: 20,
            inPoint: 0,
            opacity: 1,
            volume: 0.8,
            muted: false,
          },
          {
            id: "c4",
            kind: "title",
            trackId: "T1",
            title: {
              text: "Amble 0.2 is here",
              fontSize: 64,
              color: "#ffffff",
              background: "#000000",
              position: "bottom",
            },
            start: 1,
            duration: 4,
            inPoint: 0,
            opacity: 1,
            volume: 0,
            muted: true,
          },
        ]
      : [],
  };
  return {
    document: base,
    canUndo: populated,
    canRedo: false,
    undoLabel: populated ? "Add title" : null,
    redoLabel: null,
    jobs: [],
    limits: { assets: 100, clips: 500, duration: 3600, importBytes: 512 * 1024 * 1024 },
  };
}

const DESIGN_HTML = `<!doctype html><html><head><meta charset="utf-8"><title>Landing</title>
<style>body{margin:0;font-family:system-ui;background:#0f1115;color:#f4f4f5}
.hero{padding:64px 48px}h1{font-size:44px;margin:0 0 12px}p{color:#a1a1aa;max-width:420px}
a{display:inline-block;margin-top:20px;padding:10px 18px;border-radius:8px;background:#6366f1;color:#fff;text-decoration:none}
.cards{display:flex;gap:16px;padding:0 48px}.c{flex:1;padding:20px;border-radius:12px;background:#1a1d24}</style></head>
<body><div class="hero"><h1>Build apps from your phone</h1><p>Amble runs your project on your computer and streams it to any paired device.</p><a href="#">Get started</a></div>
<div class="cards"><div class="c">Chat</div><div class="c">Preview</div><div class="c">Publish</div></div></body></html>`;

const DESIGN_DECK_HTML = `<!doctype html><html><head><meta charset="utf-8"><title>Deck</title>
<style>body{margin:0;font-family:Georgia,serif;background:#f6f1e7;color:#2a2118}
.slide{height:100vh;padding:56px;box-sizing:border-box}h1{font-size:54px;margin:0 0 16px}p{font-size:20px;color:#6b5b47}</style></head>
<body><div class="slide"><h1>Quarterly pitch</h1><p>Where we are, where we are going.</p></div></body></html>`;

function themedHtml(heading: string, bg: string, fg: string, accent: string) {
  return `<!doctype html><html><head><meta charset="utf-8"><title>${heading}</title>
<style>body{margin:0;font-family:system-ui;background:${bg};color:${fg}}.hero{padding:48px 40px}
h1{font-size:40px;margin:0 0 10px}a{display:inline-block;margin-top:16px;padding:9px 16px;border-radius:999px;background:${accent};color:#fff}
.row{display:flex;gap:12px;padding:0 40px}.c{flex:1;height:70px;border-radius:14px;background:${accent}33}</style></head>
<body><div class="hero"><h1>${heading}</h1><a href="#">Start</a></div><div class="row"><div class="c"></div><div class="c"></div><div class="c"></div></div></body></html>`;
}

const DESIGN_GALLERY = [
  { id: "landing-page", title: "Landing page", kind: "page", html: DESIGN_HTML },
  { id: "pitch-deck", title: "Pitch deck", kind: "deck", html: DESIGN_DECK_HTML },
  {
    id: "pricing",
    title: "Pricing page",
    kind: "page",
    html: themedHtml("Simple pricing", "#ffffff", "#111827", "#0ea5e9"),
  },
  {
    id: "invoice",
    title: "Studio invoice",
    kind: "one-pager",
    html: themedHtml("Invoice 0042", "#fafaf9", "#292524", "#b45309"),
  },
  {
    id: "dashboard",
    title: "Ops dashboard",
    kind: "ui-kit",
    html: themedHtml("Operations", "#0b1220", "#e2e8f0", "#22c55e"),
  },
  {
    id: "onboarding",
    title: "Onboarding flow",
    kind: "page",
    html: themedHtml("Welcome aboard", "#fdf2f8", "#500724", "#db2777"),
  },
  {
    id: "q3-review",
    title: "Q3 review",
    kind: "deck",
    html: themedHtml("Q3 review", "#0f172a", "#f8fafc", "#6366f1"),
  },
  {
    id: "brand-kit",
    title: "Brand kit",
    kind: "ui-kit",
    html: themedHtml("Brand system", "#f0fdf4", "#14532d", "#16a34a"),
  },
];

const DESIGN_PRESETS = {
  systems: ["Claude", "Linear", "Stripe", "Vercel", "Notion", "shadcn"].map((name) => ({
    id: name.toLowerCase(),
    kind: "system",
    name,
    summary: `${name} tokens and components.`,
    license: "Apache-2.0",
    fileCount: 12,
    entry: "system/kit.html",
    creatable: false,
  })),
  skills: [],
  templates: [
    "Pricing page",
    "Slide deck for investors",
    "One-pager memo",
    "Dashboard component kit",
    "Mobile onboarding",
    "Changelog page",
    "Weekly report deck",
    "Invoice sheet",
    "Portfolio page",
    "Docs landing",
  ].map((name) => ({
    id: name.toLowerCase().replace(/[^a-z]+/gu, "-"),
    kind: "template",
    name,
    summary: `${name} template from the catalogue.`,
    license: "Apache-2.0",
    fileCount: 2,
    entry: "index.html",
    creatable: true,
  })),
};

interface DesignFixtureState {
  artifacts: {
    id: string;
    title: string;
    kind: string;
    revision: number;
    bytes: number;
    createdAt: number;
    updatedAt: number;
  }[];
  html: Record<string, string>;
  revision: number;
  updates: { artifactId: string; html: string }[];
}

let designState: DesignFixtureState = { artifacts: [], html: {}, revision: 1, updates: [] };

/** Simulate an agent rewriting one design through update_design_artifact. */
function agentEditsDesign(id: string, html: string) {
  const artifact = designState.artifacts.find((item) => item.id === id)!;
  artifact.revision += 1;
  artifact.updatedAt += 60_000;
  artifact.bytes = html.length;
  designState.html[id] = html;
  designState.revision += 1;
}

function installDesignHandlers(
  populated: boolean,
  options: { count?: number; presets?: boolean } = {},
) {
  const source = populated ? DESIGN_GALLERY.slice(0, options.count ?? 2) : [];
  designState = {
    artifacts: source.map((item, index) => ({
      id: item.id,
      title: item.title,
      kind: item.kind,
      revision: index === 0 ? 3 : 1,
      bytes: item.html.length,
      createdAt: 1_790_000_000_000,
      updatedAt: 1_790_100_000_000 - index * 50_000,
    })),
    html: Object.fromEntries(source.map((item) => [item.id, item.html])),
    revision: populated ? 5 : 1,
    updates: [],
  };
  fixture.handlers.list_design_artifacts = () => ({
    revision: designState.revision,
    artifacts: designState.artifacts.map((item) => ({ ...item })),
    canUndo: populated,
    canRedo: false,
  });
  fixture.handlers.list_design_presets = () =>
    options.presets ? DESIGN_PRESETS : { systems: [], skills: [], templates: [] };
  fixture.handlers.get_design_preset = (input) => {
    const { kind, id, path } = input as { kind: string; id: string; path?: string };
    const preset = [...DESIGN_PRESETS.systems, ...DESIGN_PRESETS.templates].find(
      (item) => item.kind === kind && item.id === id,
    );
    if (!preset) throw new Error("LYRE_DESIGN_PRESET_NOT_FOUND: Unknown design preset.");
    const entry = path ?? preset.entry;
    return {
      preset: { ...preset, files: [entry] },
      file: {
        path: entry,
        mediaType: "text/html",
        content: themedHtml(preset.name, "#faf9f5", "#141413", "#d97757"),
      },
    };
  };
  fixture.handlers.read_design_artifact = (input) => {
    const id = (input as { artifactId: string }).artifactId;
    const artifact = designState.artifacts.find((item) => item.id === id);
    if (!artifact) throw new Error("LYRE_DESIGN_NOT_FOUND");
    return { artifact: { ...artifact }, html: designState.html[id] };
  };
  fixture.handlers.update_design_artifact = (input) => {
    const { artifactId, html } = input as { artifactId: string; html: string };
    designState.updates.push({ artifactId, html });
    agentEditsDesign(artifactId, html);
    const artifact = designState.artifacts.find((item) => item.id === artifactId)!;
    return {
      snapshot: {
        revision: designState.revision,
        artifacts: designState.artifacts.map((item) => ({ ...item })),
        canUndo: true,
        canRedo: false,
      },
      document: { artifact: { ...artifact }, html },
    };
  };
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
  fixture.errors = [];
});

interface PanelProps {
  context: "workspace";
  workspaceId: string;
  host: typeof host;
  theme: ReturnType<typeof toPluginTheme>;
  layout: { compact: boolean; platform: "web" };
  openScreen: () => void;
}

async function mount(
  Panel: React.ComponentType<PanelProps>,
  options: { dark: boolean; compact?: boolean },
) {
  // A compact panel is phone width; the video editor arranges itself by its own size.
  const panelWidth = options.compact ? 390 : 1280;
  await page.viewport(panelWidth, 800);
  container = document.createElement("div");
  container.style.cssText = `width:${panelWidth}px;height:800px;display:flex;position:relative`;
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
          <Panel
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
  await new Promise((resolve) => setTimeout(resolve, 1500));
  window.removeEventListener("error", onError);
  return errors;
}

async function shot(name: string) {
  await page.screenshot({
    path: `.vitest-screenshots/panel-mount/${name}.png`,
    element: container!,
  });
}

test("Video editor mounts with an empty project", async () => {
  fixture.handlers.get_video_editor = () => videoSnapshot(false);
  const errors = await mount(VideoEditorPanel, { dark: true });
  expect(errors).toEqual([]);
  expect(container!.textContent).toContain("Untitled video");
  await shot("video-editor-empty-dark");
});

test("Video editor mounts with a populated project", async () => {
  fixture.handlers.get_video_editor = () => videoSnapshot(true);
  fixture.handlers.read_media_chunk = () => {
    throw new Error("VIDEO_EDITOR_TEST_NO_MEDIA");
  };
  const errors = await mount(VideoEditorPanel, { dark: true });
  expect(errors).toEqual([]);
  expect(container!.textContent).toContain("intro-footage.mp4");
  await shot("video-editor-populated-dark");
});

test("Video editor mounts in the light theme", async () => {
  fixture.handlers.get_video_editor = () => videoSnapshot(true);
  fixture.handlers.read_media_chunk = () => {
    throw new Error("VIDEO_EDITOR_TEST_NO_MEDIA");
  };
  const errors = await mount(VideoEditorPanel, { dark: false });
  expect(errors).toEqual([]);
  await shot("video-editor-populated-light");
});

test("Video editor shows the inspector for a selected clip", async () => {
  fixture.handlers.get_video_editor = () => videoSnapshot(true);
  fixture.handlers.read_media_chunk = () => {
    throw new Error("VIDEO_EDITOR_TEST_NO_MEDIA");
  };
  const errors = await mount(VideoEditorPanel, { dark: true });
  await act(async () => {
    await page.getByRole("button", { name: "Clip intro-footage.mp4" }).first().click();
  });
  await new Promise((resolve) => setTimeout(resolve, 300));
  expect(errors).toEqual([]);
  expect(container!.textContent).toContain("Apply clip");
  await shot("video-editor-selected-dark");
});

test("Video editor shows the Text tab for a selected title", async () => {
  fixture.handlers.get_video_editor = () => videoSnapshot(true);
  fixture.handlers.read_media_chunk = () => {
    throw new Error("VIDEO_EDITOR_TEST_NO_MEDIA");
  };
  await mount(VideoEditorPanel, { dark: true });
  await act(async () => {
    await page.getByRole("button", { name: "Title Amble 0.2 is here" }).first().click();
  });
  await act(async () => {
    await page.getByRole("tab", { name: "Text tab" }).first().click();
  });
  await new Promise((resolve) => setTimeout(resolve, 300));
  expect(container!.textContent).toContain("Title size");
  await shot("video-editor-title-text-dark");
});

test("Video editor mounts in a compact layout", async () => {
  fixture.handlers.get_video_editor = () => videoSnapshot(true);
  fixture.handlers.read_media_chunk = () => {
    throw new Error("VIDEO_EDITOR_TEST_NO_MEDIA");
  };
  const errors = await mount(VideoEditorPanel, { dark: true, compact: true });
  expect(errors).toEqual([]);
  await shot("video-editor-compact-dark");
});

function textElement(text: string): HTMLElement {
  const walker = document.createTreeWalker(container!, NodeFilter.SHOW_TEXT);
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    if (node.textContent === text && node.parentElement) {
      return node.parentElement;
    }
  }
  throw new Error(`TEXT_NOT_FOUND ${text}`);
}

function rectOfText(text: string): DOMRect {
  return textElement(text).getBoundingClientRect();
}

test("Video editor compact layout keeps import reachable, clear of the timeline, with an inspector", async () => {
  fixture.handlers.get_video_editor = () => videoSnapshot(true);
  fixture.handlers.read_media_chunk = () => {
    throw new Error("VIDEO_EDITOR_TEST_NO_MEDIA");
  };
  const errors = await mount(VideoEditorPanel, { dark: true, compact: true });
  const importLabel = "Import video, audio or image";
  const timelineTop = () => rectOfText("Timeline").top;

  // The import control sits in the scrolling area above the timeline: scrolling it into view
  // must leave it fully visible, readable (not clipped) and clear of the timeline card.
  const importNode = Array.from(container!.querySelectorAll("*")).find(
    (el) => el.children.length === 0 && el.textContent === importLabel,
  )!;
  importNode.scrollIntoView({ block: "center" });
  await new Promise((resolve) => setTimeout(resolve, 200));
  const importRect = rectOfText(importLabel);
  expect(importRect.height).toBeGreaterThan(8);
  expect(importRect.bottom).toBeLessThanOrEqual(timelineTop());

  // The Tools section is not squeezed to a single row.
  const toolsTab = rectOfText("Tools");
  expect(toolsTab.bottom).toBeLessThanOrEqual(timelineTop());

  // The inspector has an affordance in compact and shows the clip the timeline selected.
  await act(async () => {
    await page.getByRole("button", { name: "Clip intro-footage.mp4" }).first().click();
  });
  await act(async () => {
    await page.getByRole("tab", { name: "Inspector tab" }).click();
  });
  await new Promise((resolve) => setTimeout(resolve, 300));
  expect(container!.textContent).toContain("Apply clip");

  // The inspector body is scrollable, so its footer must be reachable above the timeline.
  textElement("Apply clip").scrollIntoView({ block: "center" });
  await new Promise((resolve) => setTimeout(resolve, 200));
  const apply = rectOfText("Apply clip");
  expect(apply.height).toBeGreaterThan(8);
  expect(apply.top).toBeGreaterThanOrEqual(0);
  expect(apply.bottom).toBeLessThanOrEqual(timelineTop());
  expect(errors).toEqual([]);
  await shot("video-editor-compact-inspector-dark");
});

test("Design mounts with artifacts and a preview", async () => {
  installDesignHandlers(true);
  const errors = await mount(AmbleDesignPanel, { dark: true });
  expect(errors).toEqual([]);
  expect(container!.textContent).toContain("Landing page");
  await shot("design-populated-dark");
});

test("Design mounts with no artifacts", async () => {
  installDesignHandlers(false);
  const errors = await mount(AmbleDesignPanel, { dark: true });
  expect(errors).toEqual([]);
  await shot("design-empty-dark");
});

test("Design mounts in the light theme and a compact layout", async () => {
  installDesignHandlers(true);
  const errors = await mount(AmbleDesignPanel, { dark: false, compact: true });
  expect(errors).toEqual([]);
  await shot("design-populated-light-compact");
});

// --- Amble Design studio cases -------------------------------------------------------------

async function openDesign(title: string) {
  await page.getByRole("button", { name: new RegExp(`^${title}, `, "u") }).click();
  await new Promise((resolve) => setTimeout(resolve, 600));
}

function previewSource(title: string): string {
  return container!.querySelector(`iframe[title="${title}"]`)?.getAttribute("srcdoc") ?? "";
}

function agentHtml(heading: string) {
  return themedHtml(heading, "#fff7ed", "#431407", "#ea580c");
}

test("Design gallery shows real thumbnails for several designs", async () => {
  installDesignHandlers(true, { count: 8, presets: true });
  const errors = await mount(AmbleDesignPanel, { dark: true });
  expect(errors).toEqual([]);
  expect(container!.querySelectorAll("iframe").length).toBe(8);
  expect(container!.querySelector("iframe")?.getAttribute("sandbox")).toBe("");
  await shot("design-gallery-dark");
});

test("Design studio shows the toolbar, a full-stage preview and tabs", async () => {
  installDesignHandlers(true, { count: 8, presets: true });
  const errors = await mount(AmbleDesignPanel, { dark: true });
  await openDesign("Landing page");
  await page.getByRole("tab", { name: "Designs", exact: true }).click();
  await openDesign("Pitch deck");
  await page.getByRole("tab", { name: "Landing page", exact: true }).click();
  await new Promise((resolve) => setTimeout(resolve, 600));
  expect(errors).toEqual([]);
  expect(previewSource("Landing page")).toContain("Build apps from your phone");
  expect(container!.textContent).toContain("Preview");
  expect(container!.textContent).toContain("Export");
  await shot("design-studio-dark");
});

test("Design studio switches to a tablet viewport", async () => {
  installDesignHandlers(true, { count: 3, presets: true });
  await mount(AmbleDesignPanel, { dark: true });
  await openDesign("Landing page");
  await page.getByRole("button", { name: "Desktop" }).click();
  await page.getByRole("menuitem", { name: "Tablet 820x1180" }).click();
  await new Promise((resolve) => setTimeout(resolve, 600));
  const frame = container!.querySelector('iframe[title="Landing page"]') as HTMLElement;
  expect(frame.style.width).toBe("820px");
  await shot("design-studio-tablet-dark");
});

test("Design create dialog offers type cards, design systems and templates", async () => {
  installDesignHandlers(true, { count: 3, presets: true });
  await mount(AmbleDesignPanel, { dark: true });
  await page.getByRole("button", { name: "New design" }).first().click();
  await new Promise((resolve) => setTimeout(resolve, 500));
  for (const label of ["Page", "Deck", "One-pager", "UI kit", "Claude", "Pricing page"]) {
    expect(container!.textContent).toContain(label);
  }
  await shot("design-create-dark");
});

test("Design opens a design system kit as a read-only tab", async () => {
  installDesignHandlers(true, { count: 3, presets: true });
  fixture.handlers.get_design_preset = (input) => ({
    preset: { ...DESIGN_PRESETS.systems[0], files: ["system/kit.html"] },
    file: {
      path: (input as { path?: string }).path ?? "DESIGN.md",
      mediaType: "text/html",
      content: themedHtml("Claude kit", "#faf9f5", "#141413", "#d97757"),
    },
  });
  await mount(AmbleDesignPanel, { dark: true });
  // The redesign moved bundled systems to the hub's Design systems tab; View kit opens the tab.
  await page.getByRole("button", { name: "Design systems", exact: true }).click();
  await expect.element(page.getByText("Claude", { exact: true }).first()).toBeVisible();
  await page.getByRole("button", { name: "View kit" }).first().click();
  await new Promise((resolve) => setTimeout(resolve, 800));
  expect(container!.textContent).toContain("Kit: Claude");
  expect(previewSource("Claude kit")).toContain("Claude kit");
});

test("Design saves a system kit as an editable UI-kit design", async () => {
  installDesignHandlers(true, { count: 3, presets: true });
  fixture.handlers.create_design_artifact = (input) => {
    const { title, kind, html } = input as { title: string; kind: string; html: string };
    const id = title.toLowerCase().replace(/[^a-z0-9]+/gu, "-");
    const artifact = {
      id,
      title,
      kind,
      revision: 1,
      bytes: html.length,
      createdAt: 1_790_200_000_000,
      updatedAt: 1_790_200_000_000,
    };
    designState.artifacts = [artifact, ...designState.artifacts];
    designState.html[id] = html;
    designState.revision += 1;
    return {
      snapshot: {
        revision: designState.revision,
        artifacts: designState.artifacts.map((item) => ({ ...item })),
        canUndo: true,
        canRedo: false,
      },
      document: { artifact: { ...artifact }, html },
    };
  };
  const errors = await mount(AmbleDesignPanel, { dark: true });
  await openDesign("Landing page");
  await page.getByRole("button", { name: "System", exact: true }).click();
  await new Promise((resolve) => setTimeout(resolve, 300));
  await shot("design-kit-actions-dark");
  await page.getByRole("button", { name: "Save as design" }).click();
  await vi.waitFor(
    () =>
      expect(
        designState.artifacts.some((item) => item.title === "Claude kit" && item.kind === "ui-kit"),
      ).toBe(true),
    { timeout: 4000 },
  );
  await vi.waitFor(() => expect(previewSource("Claude kit")).toContain("Claude"), {
    timeout: 4000,
  });
  expect(errors).toEqual([]);
});

test("Design uses a system kit in the workspace DESIGN.md", async () => {
  installDesignHandlers(true, { count: 3, presets: true });
  const validation = {
    ok: true,
    findings: [],
    summary: {
      bytes: 0,
      lines: 0,
      hasFrontmatter: false,
      title: null,
      sections: [],
      colorValues: 0,
      errors: 0,
      warnings: 0,
      infos: 0,
    },
  };
  let stored: { content: string; revision: number; source: unknown } | null = null;
  const baton = () => ({
    exists: stored !== null,
    content: stored?.content ?? "",
    revision: stored?.revision ?? 0,
    updatedAt: stored ? 1_790_200_000_000 : null,
    source: stored?.source ?? null,
    validation,
  });
  fixture.handlers.get_workspace_design_system = () => baton();
  fixture.handlers.set_workspace_design_system = (input) => {
    const { content, source } = input as { content: string; source: unknown };
    stored = { content, revision: (stored?.revision ?? 0) + 1, source };
    return baton();
  };
  const errors = await mount(AmbleDesignPanel, { dark: true });
  await openDesign("Landing page");
  await page.getByRole("button", { name: "System", exact: true }).click();
  await page.getByRole("button", { name: "Use in this workspace" }).click();
  await vi.waitFor(() => expect(stored).not.toBeNull(), { timeout: 4000 });
  expect(stored!.content).toContain("Claude");
  expect(stored!.source).toEqual({ kind: "preset", presetId: "claude" });
  expect(errors).toEqual([]);
});

test("Design shows an agent edit on window focus without reselecting", async () => {
  installDesignHandlers(true, { count: 3 });
  await mount(AmbleDesignPanel, { dark: true });
  await openDesign("Landing page");
  expect(previewSource("Landing page")).toContain("Build apps from your phone");
  agentEditsDesign("landing-page", agentHtml("Agent rewrite"));
  window.dispatchEvent(new Event("focus"));
  await vi.waitFor(() => expect(previewSource("Landing page")).toContain("Agent rewrite"), {
    timeout: 4000,
  });
  expect(container!.textContent).toContain("revision 4");
  expect(container!.textContent).not.toContain("changed by an agent");
});

test("Design picks up an agent edit by polling while visible", async () => {
  installDesignHandlers(true, { count: 3 });
  await mount(AmbleDesignPanel, { dark: true });
  await openDesign("Landing page");
  agentEditsDesign("landing-page", agentHtml("Polled rewrite"));
  await vi.waitFor(() => expect(previewSource("Landing page")).toContain("Polled rewrite"), {
    timeout: 9000,
  });
});

test("Design keeps unsaved edits and offers Reload or Keep mine", async () => {
  installDesignHandlers(true, { count: 3 });
  await mount(AmbleDesignPanel, { dark: true });
  await openDesign("Landing page");
  await page.getByRole("button", { name: "Code", exact: true }).click();
  const source = page.getByLabelText("Design HTML source");
  await source.fill("<p>my unsaved edit</p>");
  agentEditsDesign("landing-page", agentHtml("Agent rewrite"));
  window.dispatchEvent(new Event("focus"));
  await vi.waitFor(() => expect(container!.textContent).toContain("changed by an agent"), {
    timeout: 4000,
  });
  const field = () => container!.querySelector("textarea") as HTMLTextAreaElement;
  expect(field().value).toBe("<p>my unsaved edit</p>");
  await shot("design-agent-conflict-dark");

  await page.getByRole("button", { name: "Reload", exact: true }).click();
  await vi.waitFor(() => expect(field().value).toContain("Agent rewrite"));
  expect(container!.textContent).not.toContain("changed by an agent");
});

test("Design Keep mine saves over the agent edit", async () => {
  installDesignHandlers(true, { count: 3 });
  await mount(AmbleDesignPanel, { dark: true });
  await openDesign("Landing page");
  await page.getByRole("button", { name: "Code", exact: true }).click();
  await page.getByLabelText("Design HTML source").fill("<p>mine wins</p>");
  agentEditsDesign("landing-page", agentHtml("Agent rewrite"));
  window.dispatchEvent(new Event("focus"));
  await vi.waitFor(() => expect(container!.textContent).toContain("changed by an agent"), {
    timeout: 4000,
  });
  await page.getByRole("button", { name: "Keep mine", exact: true }).click();
  expect(container!.textContent).not.toContain("changed by an agent");
  await page.getByRole("button", { name: "Save revision" }).click();
  await vi.waitFor(() =>
    expect(designState.updates.at(-1)).toEqual({
      artifactId: "landing-page",
      html: "<p>mine wins</p>",
    }),
  );
});

test("Design compact layout opens a design full width with a back path", async () => {
  installDesignHandlers(true, { count: 4, presets: true });
  const errors = await mount(AmbleDesignPanel, { dark: false, compact: true });
  await shot("design-gallery-light-compact");
  await openDesign("Landing page");
  expect(errors).toEqual([]);
  expect(container!.textContent).toContain("Designs");
  await shot("design-studio-light-compact");
  await page.getByRole("button", { name: "Back to designs" }).click();
  await new Promise((resolve) => setTimeout(resolve, 400));
  expect(container!.textContent).toContain("Pitch deck");
  expect(container!.querySelector('input[placeholder="Search designs"]')).not.toBeNull();
});

test("Design light theme studio", async () => {
  installDesignHandlers(true, { count: 8, presets: true });
  await mount(AmbleDesignPanel, { dark: false });
  await shot("design-gallery-light");
  await openDesign("Pricing page");
  await shot("design-studio-light");
});
// --- Amble Design hub tabs and toast ----------------------------------------------------------

const LONG_TITLE =
  "A very long design name that keeps going and going to prove the hub tabs, cards and toast cope";

test("Design hub tabs switch between recent, your designs, examples and design systems", async () => {
  installDesignHandlers(true, { count: 8, presets: true });
  const errors = await mount(AmbleDesignPanel, { dark: false });
  const thumbnails = () => container!.querySelectorAll("iframe").length;

  // Your designs is the default: every design, the search box and the kind filters.
  expect(thumbnails()).toBe(8);
  expect(container!.querySelector('input[aria-label="Search designs"]')).not.toBeNull();

  // Recent keeps only the latest edits and drops the search and filters.
  await page.getByRole("button", { name: "Recent", exact: true }).click();
  await new Promise((resolve) => setTimeout(resolve, 400));
  expect(thumbnails()).toBe(6);
  expect(container!.querySelector('input[aria-label="Search designs"]')).toBeNull();

  // Examples lists catalogue templates as thumbnails; Design systems lists systems the same way
  // and can be searched.
  await page.getByRole("button", { name: "Examples", exact: true }).click();
  await new Promise((resolve) => setTimeout(resolve, 400));
  expect(container!.textContent).toContain("Slide deck for investors");
  expect(container!.textContent).toContain("Use template");
  expect(thumbnails()).toBe(10);

  await page.getByRole("button", { name: "Design systems", exact: true }).click();
  await new Promise((resolve) => setTimeout(resolve, 400));
  expect(container!.textContent).toContain("Linear");
  expect(thumbnails()).toBe(6);
  await shot("design-systems-light");
  await page.getByLabelText("Search design systems").fill("stripe");
  await new Promise((resolve) => setTimeout(resolve, 300));
  expect(container!.textContent).toContain("Stripe");
  expect(container!.textContent).not.toContain("Notion tokens");
  expect(thumbnails()).toBe(1);

  // Back on Your designs nothing was lost.
  await page.getByRole("button", { name: "Your designs", exact: true }).click();
  await new Promise((resolve) => setTimeout(resolve, 400));
  expect(thumbnails()).toBe(8);
  expect(errors).toEqual([]);
  await shot("design-hub-light");
});

test("Design hub keeps a very long design name inside the layout", async () => {
  installDesignHandlers(true, { count: 3, presets: true });
  designState.artifacts[0].title = LONG_TITLE;
  const errors = await mount(AmbleDesignPanel, { dark: false });
  expect(container!.textContent).toContain(LONG_TITLE.slice(0, 30));
  expect(container!.scrollWidth).toBeLessThanOrEqual(container!.clientWidth + 1);
  expect(errors).toEqual([]);
  await shot("design-hub-long-name-light");
});

test("Design toast shows a notice, dismisses on request and on its own", async () => {
  installDesignHandlers(true, { count: 3, presets: true });
  designState.artifacts[1].title = LONG_TITLE;
  fixture.handlers.get_design_tweaks = () => ({ revision: 1, tweaks: null });
  await mount(AmbleDesignPanel, { dark: false });
  await openDesign("Landing page");
  await page.getByRole("button", { name: "Tweaks", exact: true }).click();
  await new Promise((resolve) => setTimeout(resolve, 300));

  // The tweaks panel's "copy request" button raises a notice.
  await page.getByRole("button", { name: "Copy request for an agent" }).click();
  await new Promise((resolve) => setTimeout(resolve, 300));
  const toast = () => container!.querySelector('[role="alert"]');
  expect(toast()?.textContent).toContain("Request copied");
  expect(container!.scrollWidth).toBeLessThanOrEqual(container!.clientWidth + 1);
  await shot("design-toast-light");

  // Dismiss closes it at once.
  await page.getByRole("button", { name: "Dismiss" }).click();
  await new Promise((resolve) => setTimeout(resolve, 200));
  expect(toast()).toBeNull();

  // Otherwise it goes away by itself.
  await page.getByRole("button", { name: "Copy request for an agent" }).click();
  await new Promise((resolve) => setTimeout(resolve, 300));
  expect(toast()).not.toBeNull();
  await new Promise((resolve) => setTimeout(resolve, 4300));
  expect(toast()).toBeNull();
});
