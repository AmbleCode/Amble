import React, { act } from "react";
import { createRoot } from "react-dom/client";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, expect, test, vi } from "vitest";
import { page, userEvent } from "vitest/browser";
import { DesignToolsHarness as AmbleDesignPanel } from "./design-tools-harness";
import { forgetSessions } from "../../../../../../extensions/amble-design/client/state/session";
import { darkTheme, lightTheme } from "@/styles/theme";
import { toPluginTheme } from "@/plugins/theme";

const openScreen = () => undefined;

// Evidence captures for the Amble Design "Atelier" redesign (docs/redesign-20261104.md).
// Component fixture (browser test) with synthetic data: not an installed-desktop capture.
// Images land in .vitest-screenshots/design-screenshots/ (git-ignored); the chosen ones are
// copied into ui-scrapbook/images/ by hand with a receipt.

const fixture = vi.hoisted(() => ({
  handlers: {} as Record<string, (input: unknown) => unknown>,
}));

vi.mock("@getpaseo/highlight", () => ({ darkHighlightColors: {}, lightHighlightColors: {} }));
vi.mock("@amble/plugin/client", () => ({
  useAgents: () => [],
  useComposers: () => [],
  useWorkspaceLayout: () => null,
  useRpc: (contract: { name: string }) => async (input: unknown) => {
    const handler = fixture.handlers[contract.name];
    if (!handler) throw new Error(`UNMOCKED_RPC ${contract.name}`);
    return handler(input);
  },
  useWorkspace: (_id: string, select: (item: unknown) => unknown) =>
    select({ projectId: "project-1", name: "Launch video", archivingAt: null }),
  usePaseo: () => ({}),
}));
// The suite aliases Lucide and react-native-svg to null stubs. Evidence images need the shipped
// glyphs, so load Lucide from its package file and draw its geometry with DOM SVG.
vi.mock("react-native-svg", async () => {
  const R = await import("react");
  const make = (tag: string) => (props: Record<string, unknown>) => R.createElement(tag, props);
  return {
    default: make("svg"),
    Svg: make("svg"),
    Path: make("path"),
    Rect: make("rect"),
    Line: make("line"),
    Circle: make("circle"),
    Ellipse: make("ellipse"),
    Polyline: make("polyline"),
    Polygon: make("polygon"),
    G: make("g"),
  };
});
vi.mock("@amble/plugin/client/react-native", async () => {
  const R = await import("react");
  const lucide: Record<string, React.ElementType> = await import(
    // @ts-expect-error the package ships no declaration for this ESM build path
    "../../../../node_modules/lucide-react-native/dist/esm/lucide-react-native.mjs"
  );
  const Icon = (props: { name?: string; icon?: string; size?: number; color?: string }) => {
    const Glyph = lucide[props.icon ?? props.name ?? ""];
    return Glyph ? R.createElement(Glyph, { size: props.size ?? 24, color: props.color }) : null;
  };
  return { Icon, copyText: async () => {} };
});

vi.setConfig({ testTimeout: 90_000 });

const host = { id: "test-host", label: "Test computer" };
const NOW = 1_790_100_000_000;
const LONG_TITLE =
  "Quarterly investor update for the Northern European expansion, final draft v7 reviewed by legal and finance";

function pageHtml(heading: string, bg: string, fg: string, accent: string) {
  return `<!doctype html><html><head><meta charset="utf-8"><title>${heading}</title>
<style>body{margin:0;font-family:system-ui;background:${bg};color:${fg}}.hero{padding:56px 48px}
h1{font-size:42px;margin:0 0 12px}p{max-width:460px;opacity:.7}a{display:inline-block;margin-top:16px;padding:10px 18px;border-radius:10px;background:${accent};color:#fff}
.row{display:flex;gap:12px;padding:0 48px}.c{flex:1;height:90px;border-radius:14px;background:${accent}33}</style></head>
<body><div class="hero"><h1>${heading}</h1><p>Amble runs your project on your computer and streams it to any paired device.</p><a href="#">Get started</a></div>
<div class="row"><div class="c"></div><div class="c"></div><div class="c"></div></div></body></html>`;
}

const DECK_TITLES = ["Quarterly pitch", "Where we are", "The numbers", "Next steps"];
function deckHtml() {
  const slide = (title: string, body: string, attr = "") =>
    `<section class="slide"${attr}><h1>${title}</h1><p>${body}</p></section>`;
  return `<!doctype html><html><head><meta charset="utf-8"><title>Deck</title>
<style>body{margin:0;background:#1d1b16;font-family:Georgia,serif}
.slide{width:min(100%,1120px);aspect-ratio:16/9;margin:24px auto;padding:56px 64px;box-sizing:border-box;background:#f6f1e7;color:#2a2118}
h1{font-size:56px;margin:0 0 16px}p{font-size:22px;color:#6b5b47}</style></head>
<body>${[
    slide(
      DECK_TITLES[0]!,
      "Where we are, where we are going.",
      ' data-notes="Open with the customer story."',
    ),
    slide(DECK_TITLES[1]!, "Four launches shipped, thirty-one ideas retired."),
    slide(DECK_TITLES[2]!, "Revenue up 38 percent."),
    slide(DECK_TITLES[3]!, "Hire two engineers. Ship the beta."),
  ].join("")}</body></html>`;
}

interface Seed {
  id: string;
  title: string;
  kind: string;
  versions: string[];
}

const SEEDS: Seed[] = [
  {
    id: "landing-page",
    title: "Landing page",
    kind: "page",
    versions: [
      pageHtml("Build apps", "#fafafa", "#111", "#4f46e5"),
      pageHtml("Build apps from your phone", "#fafafa", "#111", "#4f46e5"),
      pageHtml("Build apps from your phone, anywhere", "#0f1115", "#f4f4f5", "#6366f1"),
    ],
  },
  { id: "pitch-deck", title: "Pitch deck", kind: "deck", versions: [deckHtml()] },
  { id: "long-title", title: LONG_TITLE, kind: "deck", versions: [deckHtml()] },
  {
    id: "pricing",
    title: "Pricing page",
    kind: "page",
    versions: [pageHtml("Simple pricing", "#ffffff", "#111827", "#0ea5e9")],
  },
  {
    id: "invoice",
    title: "Studio invoice",
    kind: "one-pager",
    versions: [pageHtml("Invoice 0042", "#fafaf9", "#292524", "#b45309")],
  },
  {
    id: "dashboard",
    title: "Ops dashboard",
    kind: "ui-kit",
    versions: [pageHtml("Operations", "#0b1220", "#e2e8f0", "#22c55e")],
  },
  {
    id: "onboarding",
    title: "Onboarding flow",
    kind: "page",
    versions: [pageHtml("Welcome aboard", "#fdf2f8", "#500724", "#db2777")],
  },
  { id: "q3-review", title: "Q3 review", kind: "deck", versions: [deckHtml()] },
  {
    id: "brand-kit",
    title: "Brand kit",
    kind: "ui-kit",
    versions: [pageHtml("Brand system", "#f0fdf4", "#14532d", "#16a34a")],
  },
];

const PRESETS = {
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

const COMMENTS = [
  {
    id: "c1",
    number: 1,
    text: "Make the headline shorter and move the call to action above the fold on small screens.",
    status: "open",
    author: "person",
    target: {
      selector: "h1",
      tag: "h1",
      snippet: "Build apps from your phone",
      point: { x: 0.4, y: 0.3 },
      rect: { left: 48, top: 56, width: 500, height: 52 },
    },
    artifactRevision: 3,
    createdAt: NOW - 3_600_000,
    updatedAt: NOW - 3_600_000,
    resolvedAt: null,
    resolution: null,
  },
  {
    id: "c2",
    number: 2,
    text: "Whole-design note: tone down the blue and check contrast on the cards.",
    status: "open",
    author: "person",
    target: null,
    artifactRevision: 3,
    createdAt: NOW - 1_800_000,
    updatedAt: NOW - 1_800_000,
    resolvedAt: null,
    resolution: null,
  },
  {
    id: "c3",
    number: 3,
    text: "Button radius feels off.",
    status: "resolved",
    author: "agent",
    target: {
      selector: "a",
      tag: "a",
      snippet: "Get started",
      point: { x: 0.2, y: 0.6 },
      rect: { left: 48, top: 160, width: 120, height: 40 },
    },
    artifactRevision: 2,
    createdAt: NOW - 7_200_000,
    updatedAt: NOW - 900_000,
    resolvedAt: NOW - 900_000,
    resolution: "Radius set to 10px.",
  },
];

interface Revision {
  revision: number;
  html: string;
  at: number;
  source?: string;
  from?: number;
}

function install(options: { empty?: boolean; failList?: boolean; withComments?: boolean } = {}) {
  const seeds = options.empty ? [] : SEEDS;
  const artifacts = seeds.map((seed, index) => ({
    id: seed.id,
    title: seed.title,
    kind: seed.kind,
    revision: seed.versions.length,
    bytes: seed.versions.at(-1)!.length,
    createdAt: NOW - 900_000,
    updatedAt: NOW - index * 3_600_000,
  }));
  const revisions: Record<string, Revision[]> = Object.fromEntries(
    seeds.map((seed) => [
      seed.id,
      seed.versions.map((html, index) => ({
        revision: index + 1,
        html,
        at: NOW - (seed.versions.length - index) * 1_800_000,
        source: index === 0 ? "create" : index === 2 ? "restore" : "edit",
        ...(index === 2 ? { from: 1 } : {}),
      })),
    ]),
  );
  const snapshot = () => ({
    revision: 9,
    artifacts: artifacts.map((item) => ({ ...item })),
    canUndo: true,
    canRedo: false,
  });
  fixture.handlers.list_design_artifacts = () => {
    if (options.failList)
      throw new Error("LYRE_DESIGN_STORE_UNAVAILABLE: could not read the design store");
    return snapshot();
  };
  fixture.handlers.list_design_presets = () => PRESETS;
  fixture.handlers.get_design_preset = (input) => ({
    preset: { ...PRESETS.systems[0], files: ["system/kit.html"] },
    file: {
      path: (input as { path?: string }).path ?? "DESIGN.md",
      mediaType: "text/html",
      content: pageHtml("Claude kit", "#faf9f5", "#141413", "#d97757"),
    },
  });
  fixture.handlers.read_design_artifact = (input) => {
    const { artifactId } = input as { artifactId: string };
    const artifact = artifacts.find((item) => item.id === artifactId);
    if (!artifact) throw new Error("LYRE_DESIGN_ARTIFACT_NOT_FOUND");
    return {
      artifact: { ...artifact },
      html: revisions[artifactId]!.find((item) => item.revision === artifact.revision)!.html,
    };
  };
  fixture.handlers.list_design_revisions = (input) => {
    const { artifactId } = input as { artifactId: string };
    const artifact = artifacts.find((item) => item.id === artifactId)!;
    return {
      artifactId,
      snapshotRevision: 9,
      currentRevision: artifact.revision,
      retained: 40,
      revisions: [...revisions[artifactId]!]
        .sort((left, right) => right.revision - left.revision)
        .map((item) =>
          Object.assign(
            { revision: item.revision, at: item.at, bytes: item.html.length },
            item.source ? { source: item.source } : {},
            item.from ? { from: item.from } : {},
            { current: item.revision === artifact.revision },
          ),
        ),
    };
  };
  fixture.handlers.read_design_revision = (input) => {
    const { artifactId, revision } = input as { artifactId: string; revision: number };
    const item = revisions[artifactId]!.find((candidate) => candidate.revision === revision)!;
    return {
      artifactId,
      info: { revision, at: item.at, bytes: item.html.length, current: false },
      html: item.html,
    };
  };
  fixture.handlers.list_design_comments = (input) => {
    const { artifactId } = input as { artifactId: string };
    return {
      artifactId,
      revision: 4,
      comments: options.withComments ? COMMENTS.map((item) => Object.assign({}, item)) : [],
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
});

const settle = (ms = 500) => new Promise((resolve) => setTimeout(resolve, ms));

async function mount(options: { dark: boolean; width: number; height?: number }) {
  const height = options.height ?? 800;
  await page.viewport(options.width, height);
  await settle(300);
  container = document.createElement("div");
  container.style.cssText = `width:${options.width}px;height:${height}px;display:flex;position:relative`;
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
        <div style={{ flex: 1, minWidth: 0, display: "flex", background: theme.colors.surface0 }}>
          <AmbleDesignPanel
            context="workspace"
            workspaceId="ws-1"
            host={host}
            openScreen={openScreen}
            theme={theme}
            layout={{ compact: options.width < 600, platform: "web" }}
          />
        </div>
      </QueryClientProvider>,
    );
  });
  await settle(1800);
  // A pointer left over from the previous test would leave a hover state in the picture.
  const title = [...container.querySelectorAll<HTMLElement>("*")].find(
    (element) => element.children.length === 0 && element.textContent === "Amble Design",
  );
  if (title) await userEvent.hover(title);
  await settle(200);
  window.removeEventListener("error", onError);
  return errors;
}

async function shot(name: string) {
  await page.screenshot({
    path: `.vitest-screenshots/design-screenshots/${name}.png`,
    element: container!,
  });
}

const escape = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/gu, "\\$&");

async function openDesign(title: string) {
  await page.getByRole("button", { name: new RegExp(`^${escape(title)}, `, "u") }).click();
  await settle(1200);
}

/** Opens a side panel from its toolbar toggle, or from the More menu when it is not inline. */
async function openPanel(name: string) {
  const inline = container!.querySelector(
    `button[aria-label="${name}"], [role="button"][aria-label="${name}"]`,
  );
  if (inline) {
    await page.getByRole("button", { name, exact: true }).first().click();
  } else {
    await page.getByRole("button", { name: "More", exact: true }).click();
    await settle(300);
    await page.getByRole("menuitem", { name, exact: true }).click();
  }
  await settle(900);
}

const THEMES = [
  { key: "dark", dark: true },
  { key: "light", dark: false },
] as const;

for (const theme of THEMES) {
  const name = (scene: string) => `${scene}-${theme.key}`;

  test(`gallery populated 1280 ${theme.key}`, async () => {
    install();
    const errors = await mount({ dark: theme.dark, width: 1280 });
    expect(errors).toEqual([]);
    expect(container!.textContent).toContain("Landing page");
    await shot(name("gallery-1280"));
    // The gallery scrolls: show the rest of the grid, including the long-title card.
    for (const element of container!.querySelectorAll<HTMLElement>("*")) {
      if (
        element.scrollHeight > element.clientHeight + 40 &&
        getComputedStyle(element).overflowY !== "visible"
      ) {
        element.scrollTop = element.scrollHeight;
      }
    }
    await settle(600);
    await shot(name("gallery-1280-scrolled"));
  });

  test(`gallery empty 1280 ${theme.key}`, async () => {
    install({ empty: true });
    await mount({ dark: theme.dark, width: 1280 });
    await shot(name("gallery-empty-1280"));
  });

  test(`gallery error 1280 ${theme.key}`, async () => {
    install({ failList: true });
    await mount({ dark: theme.dark, width: 1280 });
    await shot(name("gallery-error-1280"));
  });

  test(`stage 1216 ${theme.key}`, async () => {
    install();
    await mount({ dark: theme.dark, width: 1216 });
    await openDesign("Landing page");
    await shot(name("stage-1216"));
  });

  test(`stage 760 more menu ${theme.key}`, async () => {
    install();
    await mount({ dark: theme.dark, width: 760 });
    await openDesign("Landing page");
    await shot(name("stage-760"));
    await page.getByRole("button", { name: "More", exact: true }).click();
    await settle(500);
    await shot(name("stage-760-more"));
  });

  test(`stage 1700 ${theme.key}`, async () => {
    install();
    await mount({ dark: theme.dark, width: 1700 });
    await openDesign("Landing page");
    await shot(name("stage-1700"));
  });

  test(`deck comments 1216 ${theme.key}`, async () => {
    install({ withComments: true });
    await mount({ dark: theme.dark, width: 1216 });
    await openDesign("Pitch deck");
    await openPanel("Comments");
    await shot(name("deck-comments-1216"));
  });

  test(`deck comments drawer 760 ${theme.key}`, async () => {
    install({ withComments: true });
    await mount({ dark: theme.dark, width: 760 });
    await openDesign("Pitch deck");
    await openPanel("Comments");
    await shot(name("deck-comments-760"));
  });

  test(`page comments populated 1216 ${theme.key}`, async () => {
    install({ withComments: true });
    await mount({ dark: theme.dark, width: 1216 });
    await openDesign("Landing page");
    await openPanel("Comments");
    await shot(name("page-comments-1216"));
  });

  test(`long title deck 1216 ${theme.key}`, async () => {
    install();
    await mount({ dark: theme.dark, width: 1216 });
    await openDesign(LONG_TITLE);
    await shot(name("deck-long-title-1216"));
  });

  test(`revisions 1216 ${theme.key}`, async () => {
    install();
    await mount({ dark: theme.dark, width: 1216 });
    await openDesign("Landing page");
    await openPanel("Revisions");
    await shot(name("revisions-1216"));
  });

  test(`create dialog 1216 ${theme.key}`, async () => {
    install();
    await mount({ dark: theme.dark, width: 1216 });
    await page.getByRole("button", { name: "New design" }).first().click();
    await settle(800);
    await shot(name("create-1216"));
  });

  test(`system kit 1216 ${theme.key}`, async () => {
    install();
    await mount({ dark: theme.dark, width: 1216 });
    await page.getByRole("button", { name: "New design" }).first().click();
    await page.getByRole("button", { name: "Claude", exact: true }).click();
    await page.getByRole("button", { name: "View kit" }).click();
    await settle(1500);
    await shot(name("system-kit-1216"));
  });

  test(`compact gallery 390 ${theme.key}`, async () => {
    install();
    await mount({ dark: theme.dark, width: 390, height: 780 });
    await shot(name("gallery-390"));
  });

  test(`compact empty 390 ${theme.key}`, async () => {
    install({ empty: true });
    await mount({ dark: theme.dark, width: 390, height: 780 });
    await shot(name("gallery-empty-390"));
  });

  test(`compact stage 390 ${theme.key}`, async () => {
    install();
    await mount({ dark: theme.dark, width: 390, height: 780 });
    await openDesign("Landing page");
    await shot(name("stage-390"));
    await page.getByRole("button", { name: "More", exact: true }).click();
    await settle(500);
    await shot(name("stage-390-more"));
    // The menu scrolls: bring its last entry (the Export formats) into view.
    const items = [...document.querySelectorAll('[role="menuitem"]')];
    items.at(-1)?.scrollIntoView({ block: "end" });
    await settle(400);
    // The menu bottom must be hit-testable: not hidden under the footer or off screen.
    const lastRect = items.at(-1)!.getBoundingClientRect();
    let popover: HTMLElement | null = items[0]!.parentElement;
    while (popover && getComputedStyle(popover).position !== "fixed")
      popover = popover.parentElement;
    const hit = document.elementFromPoint(lastRect.left + lastRect.width / 2, lastRect.bottom - 2);
    expect({ fixed: popover !== null, covered: !(popover?.contains(hit) ?? false) }).toEqual({
      fixed: true,
      covered: false,
    });
    await shot(name("stage-390-more-end"));
  });

  test(`compact sheet 390 ${theme.key}`, async () => {
    install({ withComments: true });
    await mount({ dark: theme.dark, width: 390, height: 780 });
    await openDesign("Landing page");
    await openPanel("Comments");
    await shot(name("sheet-comments-390"));
  });
}
