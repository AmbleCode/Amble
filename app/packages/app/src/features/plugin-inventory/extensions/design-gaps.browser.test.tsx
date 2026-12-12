import React, { act } from "react";
import { createRoot } from "react-dom/client";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { page } from "vitest/browser";
import { AmbleDesignPanel } from "../../../../../../extensions/amble-design/client/panel";
import { forgetSessions } from "../../../../../../extensions/amble-design/client/state/session";
import { applyDirectEdits } from "../../../../../../extensions/amble-design/shared/direct-edit";
import { darkTheme, lightTheme } from "@/styles/theme";
import { toPluginTheme } from "@/plugins/theme";

const openScreen = () => undefined;

/**
 * Amble Design gap batch (breakpoints, direct edits, token export, variants, PPTX, accessibility)
 * against the real sandboxed preview iframe. The fixture keeps designs in memory and answers the
 * same RPCs the server does, so the panel, the injected runtime and the bridge are real.
 */
const fixture = vi.hoisted(() => ({
  handlers: {} as Record<string, (input: unknown) => unknown>,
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

const PAGE_HTML = `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>Responsive</title>
<style>
body{margin:0;font-family:system-ui;background:#fff;color:#111827}
.wrap{padding:32px}
h1{font-size:34px;margin:0 0 12px}
.tag{display:inline-block;padding:6px 12px;border-radius:999px;background:#dbeafe;color:#1e3a8a}
.tag::after{content:" - wide"}
@media (max-width:900px){.tag{background:#fde68a;color:#78350f}.tag::after{content:" - tablet"}}
@media (max-width:500px){.tag{background:#fecaca;color:#7f1d1d}.tag::after{content:" - phone"}}
</style></head>
<body><div class="wrap"><h1>Responsive page</h1><p>Resize me.</p><span class="tag">Layout</span></div>
<script>window.parent.postMessage({ ambleProbe: "width", width: window.innerWidth }, "*");</script></body></html>`;

const EDIT_HTML = `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>Edit lab</title>
<style>
:root{--brand:#2563eb;--radius-pill:999px}
body{margin:0;font-family:system-ui;background:#ffffff;color:#111827}
.hero{padding:48px 40px}
h1{font-size:40px;margin:0 0 10px}
p.lead{font-size:18px;margin:0 0 18px}
#cta{display:inline-block;padding:9px 16px;border-radius:var(--radius-pill);background:var(--brand);color:#fff;text-decoration:none}
.note{margin:24px 40px;padding:20px;background:#eef2ff}
</style></head>
<body><div class="hero"><h1>Edit lab</h1><p class="lead">Click me and change what I say.</p><a id="cta" href="https://example.com">Start now</a></div>
<div class="note"><b>Two</b> children here</div></body></html>`;

const store = {
  revision: 3,
  html: { responsive: PAGE_HTML, "edit-lab": EDIT_HTML } as Record<string, string>,
  artifacts: [] as Array<Record<string, unknown>>,
  patches: [] as Array<Record<string, unknown>>,
};

function install() {
  store.revision = 3;
  store.html = { responsive: PAGE_HTML, "edit-lab": EDIT_HTML };
  store.patches = [];
  store.artifacts = [
    {
      id: "responsive",
      title: "Responsive page",
      kind: "page",
      revision: 1,
      bytes: PAGE_HTML.length,
      createdAt: 1_790_000_000_000,
      updatedAt: 1_790_100_000_000,
    },
    {
      id: "edit-lab",
      title: "Edit lab",
      kind: "page",
      revision: 1,
      bytes: EDIT_HTML.length,
      createdAt: 1_790_000_000_000,
      updatedAt: 1_790_050_000_000,
    },
  ];
  const snapshot = () => ({
    revision: store.revision,
    artifacts: store.artifacts.map((item) => ({ ...item })),
    canUndo: false,
    canRedo: false,
  });
  fixture.handlers.patch_design_elements = (input) => {
    const { artifactId, edits, expectedRevision } = input as {
      artifactId: string;
      edits: Parameters<typeof applyDirectEdits>[1];
      expectedRevision: number;
    };
    store.patches.push({ artifactId, edits, expectedRevision });
    if (expectedRevision !== store.revision)
      throw new Error("LYRE_DESIGN_REVISION_CONFLICT: stale");
    store.html[artifactId] = applyDirectEdits(store.html[artifactId]!, edits).html;
    const artifact = store.artifacts.find((item) => item.id === artifactId) as { revision: number };
    artifact.revision += 1;
    store.revision += 1;
    return {
      snapshot: snapshot(),
      document: { artifact: { ...artifact }, html: store.html[artifactId] },
    };
  };
  fixture.handlers.list_design_artifacts = snapshot;
  fixture.handlers.list_design_presets = () => ({ systems: [], skills: [], templates: [] });
  fixture.handlers.list_design_comments = () => ({
    artifactId: "responsive",
    revision: 1,
    comments: [],
  });
  fixture.handlers.read_design_artifact = (input) => {
    const id = (input as { artifactId: string }).artifactId;
    return {
      artifact: { ...store.artifacts.find((item) => item.id === id) },
      html: store.html[id],
    };
  };
}

let root: ReturnType<typeof createRoot> | null = null;
let container: HTMLElement | null = null;

const probes: Array<{ source: unknown; width: number }> = [];
const onProbe = (event: MessageEvent) => {
  if (event.data && event.data.ambleProbe === "width") {
    probes.push({ source: event.source, width: event.data.width });
  }
};

beforeEach(() => {
  install();
  probes.length = 0;
  window.addEventListener("message", onProbe);
});

afterEach(async () => {
  forgetSessions();
  window.removeEventListener("message", onProbe);
  await act(async () => root?.unmount());
  container?.remove();
  root = null;
  container = null;
  fixture.handlers = {};
});

async function mount(options: { dark: boolean; compact?: boolean; width?: number }) {
  const width = options.width ?? 1500;
  await page.viewport(width, 800);
  container = document.createElement("div");
  container.style.cssText = `width:${width}px;height:800px;display:flex;position:relative`;
  document.body.style.margin = "0";
  document.body.appendChild(container);
  const theme = toPluginTheme(options.dark ? darkTheme : lightTheme);
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const errors: string[] = [];
  window.addEventListener("error", (event) => errors.push(event.message));
  root = createRoot(container);
  await act(async () => {
    root!.render(
      <QueryClientProvider client={client}>
        <div style={{ flex: 1, minWidth: 0, display: "flex", background: theme.colors.surface0 }}>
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
  await new Promise((resolve) => setTimeout(resolve, 300));
  return errors;
}

async function shot(name: string) {
  await page.screenshot({
    path: `.vitest-screenshots/design-gaps/${name}.png`,
    element: container!,
  });
}

async function openResponsive() {
  await page.getByRole("button", { name: /^Responsive page, / }).click();
  await expect
    .poll(() => container!.querySelector('iframe[title="Responsive page"]'))
    .not.toBeNull();
}

function frames(): HTMLIFrameElement[] {
  return Array.from(container!.querySelectorAll("iframe")).filter((frame) =>
    frame.title.startsWith("Responsive page at"),
  );
}

test("breakpoints shows desktop, tablet and mobile side by side, each laid out at its own width", async () => {
  const errors = await mount({ dark: true });
  await openResponsive();
  await page.getByRole("button", { name: "Breakpoints", exact: true }).click();
  await expect.poll(() => frames().length).toBe(3);
  expect(frames().map((frame) => frame.title)).toEqual([
    "Responsive page at Desktop 1280",
    "Responsive page at Tablet 820",
    "Responsive page at Mobile 390",
  ]);
  // The single preview is replaced, and these frames do not carry the comment runtime.
  expect(container!.querySelector('iframe[title="Responsive page"]')).toBeNull();
  for (const frame of frames()) {
    expect(frame.getAttribute("sandbox")).toBe("allow-scripts");
    expect(frame.getAttribute("srcdoc")).not.toContain("amble-design-overlay");
  }
  // Each column resolves its own media queries: real layout, not a scaled copy of one frame.
  await new Promise((resolve) => setTimeout(resolve, 400));
  const widths = frames().map((frame) => Number.parseInt(frame.style.width, 10));
  expect(widths).toEqual([1280, 820, 390]);
  // Every frame laid the page out at its own width (its window.innerWidth), whatever the scale.
  const reported = frames().map((frame) =>
    probes.find((probe) => probe.source === frame.contentWindow),
  );
  expect(reported.map((probe) => probe?.width)).toEqual([1280, 820, 390]);
  await shot("breakpoints-dark");
  // Turning it off restores the single preview.
  await page.getByRole("button", { name: "Breakpoints", exact: true }).click();
  await expect
    .poll(() => container!.querySelector('iframe[title="Responsive page"]'))
    .not.toBeNull();
  expect(frames()).toHaveLength(0);
  expect(errors).toEqual([]);
});

test("breakpoints works in the light theme", async () => {
  await mount({ dark: false });
  await openResponsive();
  await page.getByRole("button", { name: "Breakpoints", exact: true }).click();
  await expect.poll(() => frames().length).toBe(3);
  await new Promise((resolve) => setTimeout(resolve, 400));
  await shot("breakpoints-light");
});

async function openEditLab() {
  await page.getByRole("button", { name: /^Edit lab, / }).click();
  await expect.poll(() => container!.querySelector('iframe[title="Edit lab"]')).not.toBeNull();
}

function labFrame() {
  const iframe = container!.querySelector('iframe[title="Edit lab"]') as HTMLElement;
  return page.frameLocator(page.elementLocator(iframe));
}

test("Edit mode: pick a heading, change its text and colour, and the source gains one revision", async () => {
  const errors = await mount({ dark: true });
  await openEditLab();
  await page.getByRole("button", { name: "Edit", exact: true }).click();
  await expect
    .element(page.getByText("Click an element in the preview", { exact: false }))
    .toBeVisible();
  await shot("edit-idle");

  await labFrame().getByRole("heading", { name: "Edit lab" }).click();
  await expect.element(page.getByText("<h1>", { exact: false })).toBeVisible();
  // The click was captured by the overlay: no navigation happened and nothing was saved yet.
  expect(store.patches).toHaveLength(0);
  const text = page.getByLabelText("Text", { exact: true });
  await expect.element(text).toHaveValue("Edit lab");
  await text.fill("Edited in place");
  await page.getByLabelText("Text colour value").fill("#dc2626");
  await page.getByLabelText("Font size").fill("52px");
  await shot("edit-form-dark");
  await page.getByRole("button", { name: "Apply changes" }).click();

  await expect.poll(() => store.patches.length).toBe(1);
  expect(store.patches[0]!.edits).toEqual([
    {
      op: "text",
      selector: "body > div:nth-of-type(1) > h1",
      tag: "h1",
      from: "Edit lab",
      text: "Edited in place",
    },
    {
      op: "style",
      selector: "body > div:nth-of-type(1) > h1",
      tag: "h1",
      set: { color: "#dc2626", "font-size": "52px" },
    },
  ]);
  expect(store.patches[0]!.expectedRevision).toBe(3);
  expect(store.html["edit-lab"]).toContain(
    '<h1 style="color: #dc2626; font-size: 52px">Edited in place</h1>',
  );
  // Everything else in the source is untouched.
  expect(store.html["edit-lab"]).toContain('<p class="lead">Click me and change what I say.</p>');
  // The preview shows the new revision and the panel reads the element again.
  await expect
    .poll(() => container!.querySelector('iframe[title="Edit lab"]')!.getAttribute("srcdoc"))
    .toContain("Edited in place");
  await expect.element(page.getByLabelText("Text", { exact: true })).toHaveValue("Edited in place");
  await shot("edit-after-save");
  expect(errors).toEqual([]);
});

test("Edit mode refuses a bad value in the panel and an element that holds other elements", async () => {
  await mount({ dark: false });
  await openEditLab();
  await page.getByRole("button", { name: "Edit", exact: true }).click();
  await labFrame().getByRole("link", { name: "Start now" }).click();
  await expect.element(page.getByLabelText("Link")).toHaveValue("https://example.com");
  await page.getByLabelText("Link").fill("javascript:alert(1)");
  await expect
    .element(page.getByText("Links may use http, https, mailto or tel", { exact: false }))
    .toBeVisible();
  await expect.element(page.getByRole("button", { name: "Apply changes" })).toBeDisabled();
  await page.getByLabelText("Text colour value").fill("red; background: url(x)");
  await expect
    .element(page.getByText("characters that are not allowed", { exact: false }))
    .toBeVisible();
  expect(store.patches).toHaveLength(0);
  await shot("edit-invalid-light");

  // An element with child elements offers no text box.
  await labFrame().getByText("children here").click();
  await expect.element(page.getByText("holds other elements", { exact: false })).toBeVisible();
});

test("Edit mode removes an element as one revision", async () => {
  await mount({ dark: true });
  await openEditLab();
  await page.getByRole("button", { name: "Edit", exact: true }).click();
  await labFrame().getByText("Click me and change what I say.").click();
  await page.getByRole("button", { name: "Remove element" }).click();
  await expect.poll(() => store.patches.length).toBe(1);
  expect(store.patches[0]!.edits).toEqual([
    { op: "remove", selector: "body > div:nth-of-type(1) > p", tag: "p" },
  ]);
  expect(store.html["edit-lab"]).not.toContain("Click me and change what I say.");
  await expect
    .element(page.getByText("That element is no longer in the page", { exact: false }))
    .toBeVisible();
});

test("Edit mode hands the preview to comment mode without fighting it", async () => {
  await mount({ dark: true });
  await openEditLab();
  await page.getByRole("button", { name: "Edit", exact: true }).click();
  await labFrame().getByRole("heading", { name: "Edit lab" }).click();
  await expect.element(page.getByLabelText("Text", { exact: true })).toBeVisible();
  // Switching to Comments hands the preview over; a click now comments instead of editing.
  await page.getByRole("button", { name: "Comment", exact: true }).click();
  await labFrame().getByRole("heading", { name: "Edit lab" }).click();
  await expect.element(page.getByText("Commenting on", { exact: false })).toBeVisible();
  expect(store.patches).toHaveLength(0);
});

test("Export menu offers design tokens, and a design without variables explains itself", async () => {
  await mount({ dark: true });
  await openEditLab();
  await page.getByRole("button", { name: "Export" }).click();
  await expect.element(page.getByText("CSS tokens")).toBeVisible();
  await expect.element(page.getByText("Tailwind tokens")).toBeVisible();
  await expect.element(page.getByText("JSON tokens")).toBeVisible();
  await shot("export-tokens-menu");
  await page.getByText("CSS tokens").click();
  await expect.element(page.getByText("Saved edit-lab-tokens.css (2 tokens)")).toBeVisible();
  // The responsive page declares no custom properties.
  await page.getByRole("tab", { name: "Designs", exact: true }).click();
  await page.getByRole("button", { name: /^Responsive page, / }).click();
  await page.getByRole("button", { name: "Export" }).click();
  await page.getByText("JSON tokens").click();
  await expect
    .element(page.getByText("declares no CSS custom properties", { exact: false }))
    .toBeVisible();
});

function installVariantHandlers() {
  const snapshot = () => ({
    revision: store.revision,
    artifacts: store.artifacts.map((item) => ({ ...item })),
    canUndo: false,
    canRedo: false,
  });
  fixture.handlers.create_design_variant = (input) => {
    const { artifactId, expectedRevision } = input as {
      artifactId: string;
      expectedRevision: number;
    };
    store.patches.push({ variant: artifactId, expectedRevision });
    const source = store.artifacts.find((item) => item.id === artifactId) as Record<
      string,
      unknown
    >;
    const id = `${artifactId}-variant`;
    const html = store.html[artifactId]!.replace("<h1>Edit lab</h1>", "<h1>Edit lab, bolder</h1>");
    store.html[id] = html;
    const artifact = {
      ...source,
      id,
      title: `${source.title} variant`,
      revision: 1,
      variantOf: (source.variantOf as string | undefined) ?? artifactId,
    };
    store.artifacts.push(artifact);
    store.revision += 1;
    return { snapshot: snapshot(), document: { artifact: { ...artifact }, html } };
  };
  fixture.handlers.adopt_design_variant = (input) => {
    const { artifactId, expectedRevision } = input as {
      artifactId: string;
      expectedRevision: number;
    };
    store.patches.push({ adopt: artifactId, expectedRevision });
    const variant = store.artifacts.find((item) => item.id === artifactId) as { variantOf: string };
    const original = store.artifacts.find((item) => item.id === variant.variantOf) as {
      id: string;
      revision: number;
    };
    store.html[original.id] = store.html[artifactId]!;
    original.revision += 1;
    store.revision += 1;
    return {
      snapshot: snapshot(),
      document: { artifact: { ...original }, html: store.html[original.id] },
    };
  };
}

test("Variants: branch a design, compare it side by side, and use the variant", async () => {
  installVariantHandlers();
  const errors = await mount({ dark: true });
  await openEditLab();
  await page.getByRole("button", { name: "Variants", exact: true }).click();
  await expect
    .element(page.getByText("Branch this design to try another direction", { exact: false }))
    .toBeVisible();
  await shot("variants-empty");
  await page.getByRole("button", { name: "New variant" }).click();
  await expect.poll(() => store.patches.some((patch) => patch.variant === "edit-lab")).toBe(true);
  // The variant opens in its own tab and the panel lists the original and the variant.
  await expect
    .poll(() => container!.querySelector('iframe[title="Edit lab variant"]'))
    .not.toBeNull();
  await expect.element(page.getByText("Original", { exact: true })).toBeVisible();

  await page.getByRole("button", { name: "Compare side by side" }).click();
  await expect
    .poll(
      () =>
        Array.from(container!.querySelectorAll("iframe")).filter((frame) =>
          frame.title.endsWith("comparison"),
        ).length,
    )
    .toBe(2);
  const titles = Array.from(container!.querySelectorAll("iframe"))
    .filter((frame) => frame.title.endsWith("comparison"))
    .map((frame) => frame.title);
  expect(titles).toEqual(["Edit lab comparison", "Edit lab variant comparison"]);
  const sources = Array.from(container!.querySelectorAll("iframe"))
    .filter((frame) => frame.title.endsWith("comparison"))
    .map((frame) => frame.getAttribute("srcdoc") ?? "");
  expect(sources[0]).toContain("<h1>Edit lab</h1>");
  expect(sources[1]).toContain("<h1>Edit lab, bolder</h1>");
  await new Promise((resolve) => setTimeout(resolve, 400));
  await shot("variants-compare");

  await page.getByRole("button", { name: "Use Edit lab variant as the original" }).click();
  await expect
    .poll(() => store.patches.some((patch) => patch.adopt === "edit-lab-variant"))
    .toBe(true);
  expect(store.html["edit-lab"]).toContain("Edit lab, bolder");
  expect(store.patches.at(-1)!.expectedRevision).toBe(store.revision - 1);
  expect(errors).toEqual([]);
});

test("Variants: the gallery says which design a variant came from, and stopping compare restores the preview", async () => {
  installVariantHandlers();
  await mount({ dark: false });
  await openEditLab();
  await page.getByRole("button", { name: "Variants", exact: true }).click();
  await page.getByRole("button", { name: "New variant" }).click();
  await expect
    .poll(() => container!.querySelector('iframe[title="Edit lab variant"]'))
    .not.toBeNull();
  await page.getByRole("button", { name: "Compare side by side" }).click();
  await page.getByRole("button", { name: "Stop comparing" }).first().click();
  await expect
    .poll(() => container!.querySelector('iframe[title="Edit lab variant"]'))
    .not.toBeNull();
  await page.getByRole("tab", { name: "Designs", exact: true }).click();
  await expect.element(page.getByText("variant of Edit lab", { exact: false })).toBeVisible();
  await shot("variants-gallery-light");
});
