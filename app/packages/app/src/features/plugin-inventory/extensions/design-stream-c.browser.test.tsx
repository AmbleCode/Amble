import React, { act } from "react";
import { createRoot } from "react-dom/client";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, expect, test, vi } from "vitest";
import { page, userEvent } from "vitest/browser";
import { AmbleDesignPanel } from "../../../../../../extensions/amble-design/client/panel";
import { forgetSessions } from "../../../../../../extensions/amble-design/client/state/session";
import { darkTheme, lightTheme } from "@/styles/theme";
import { toPluginTheme } from "@/plugins/theme";

const openScreen = () => undefined;

// Stream C of the Amble Design upgrade: revisions, tabs and gallery order, deck mode.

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

// --- Fixture store ----------------------------------------------------------------------------

interface Revision {
  revision: number;
  html: string;
  at: number;
  source?: string;
  from?: number;
}

interface Artifact {
  id: string;
  title: string;
  kind: string;
  revision: number;
  bytes: number;
  createdAt: number;
  updatedAt: number;
  order?: number;
}

interface Store {
  revision: number;
  artifacts: Artifact[];
  revisions: Record<string, Revision[]>;
  calls: { name: string; input: Record<string, unknown> }[];
}

function pageHtml(heading: string, accent: string) {
  return `<!doctype html><html><head><meta charset="utf-8"><title>${heading}</title>
<style>body{margin:0;font-family:system-ui;background:#fafafa;color:#111}
.hero{padding:56px 48px}h1{font-size:42px;margin:0 0 12px}a{display:inline-block;padding:10px 18px;border-radius:8px;background:${accent};color:#fff}
.row{display:flex;gap:12px;padding:0 48px}.c{flex:1;height:80px;border-radius:12px;background:${accent}33}</style></head>
<body><div class="hero"><h1>${heading}</h1><a href="#">Get started</a></div>
<div class="row"><div class="c"></div><div class="c"></div><div class="c"></div></div></body></html>`;
}

const DECK_TITLES = ["Quarterly pitch", "Where we are", "The numbers", "Next steps"];

function deckHtml() {
  const slide = (title: string, body: string, extra = "") =>
    `<section class="slide"${extra.startsWith(" data-") ? extra : ""}><h1>${title}</h1><p>${body}</p>${extra.startsWith("<") ? extra : ""}</section>`;
  return `<!doctype html><html><head><meta charset="utf-8"><title>Deck</title>
<style>body{margin:0;background:#1d1b16;font-family:Georgia,serif}
.slide{width:min(100%,1120px);aspect-ratio:16/9;margin:24px auto;padding:56px 64px;box-sizing:border-box;background:#f6f1e7;color:#2a2118}
h1{font-size:56px;margin:0 0 16px}p{font-size:22px;color:#6b5b47}</style></head>
<body>${[
    slide(
      DECK_TITLES[0]!,
      "Where we are, where we are going.",
      ' data-notes="Open with the customer story. Keep it under two minutes."',
    ),
    slide(DECK_TITLES[1]!, "Four launches shipped, thirty-one ideas retired."),
    slide(
      DECK_TITLES[2]!,
      "Revenue up 38 percent.",
      '<aside class="notes">Mention churn is flat.</aside>',
    ),
    slide(DECK_TITLES[3]!, "Hire two engineers. Ship the beta."),
  ].join("")}</body></html>`;
}

let store: Store;

function listing(): Artifact[] {
  const placed = store.artifacts.filter((item) => item.order !== undefined);
  const free = store.artifacts.filter((item) => item.order === undefined);
  free.sort((left, right) => right.updatedAt - left.updatedAt);
  placed.sort((left, right) => (left.order as number) - (right.order as number));
  return [...free, ...placed].map((item) => Object.assign({}, item));
}

function snapshot() {
  return { revision: store.revision, artifacts: listing(), canUndo: true, canRedo: false };
}

function current(id: string): Revision {
  const artifact = store.artifacts.find((item) => item.id === id)!;
  return store.revisions[id]!.find((item) => item.revision === artifact.revision)!;
}

function install(options: { count?: number } = {}) {
  const now = 1_790_100_000_000;
  const seeds: { id: string; title: string; kind: string; versions: string[] }[] = [
    {
      id: "landing-page",
      title: "Landing page",
      kind: "page",
      versions: [
        pageHtml("Build apps", "#4f46e5"),
        pageHtml("Build apps from your phone", "#4f46e5"),
        pageHtml("Build apps from your phone, anywhere", "#0ea5e9"),
      ],
    },
    { id: "pitch-deck", title: "Pitch deck", kind: "deck", versions: [deckHtml()] },
    {
      id: "pricing",
      title: "Pricing page",
      kind: "page",
      versions: [pageHtml("Simple pricing", "#0ea5e9")],
    },
    {
      id: "invoice",
      title: "Studio invoice",
      kind: "one-pager",
      versions: [pageHtml("Invoice 0042", "#b45309")],
    },
    {
      id: "dashboard",
      title: "Ops dashboard",
      kind: "ui-kit",
      versions: [pageHtml("Operations", "#16a34a")],
    },
  ].slice(0, options.count ?? 5);
  store = {
    revision: 9,
    artifacts: seeds.map((seed, index) => ({
      id: seed.id,
      title: seed.title,
      kind: seed.kind,
      revision: seed.versions.length,
      bytes: seed.versions.at(-1)!.length,
      createdAt: now - 900_000,
      updatedAt: now - index * 60_000,
    })),
    revisions: Object.fromEntries(
      seeds.map((seed) => [
        seed.id,
        seed.versions.map((html, index) => ({
          revision: index + 1,
          html,
          at: now - (seed.versions.length - index) * 600_000,
          source: index === 0 ? "create" : "edit",
        })),
      ]),
    ),
    calls: [],
  };
  const record = (name: string, input: unknown) =>
    store.calls.push({ name, input: input as Record<string, unknown> });

  fixture.handlers.list_design_artifacts = () => snapshot();
  fixture.handlers.list_design_presets = () => ({ systems: [], skills: [], templates: [] });
  fixture.handlers.read_design_artifact = (input) => {
    const { artifactId } = input as { artifactId: string };
    const artifact = store.artifacts.find((item) => item.id === artifactId);
    if (!artifact) throw new Error("LYRE_DESIGN_ARTIFACT_NOT_FOUND");
    return { artifact: { ...artifact }, html: current(artifactId).html };
  };
  fixture.handlers.list_design_revisions = (input) => {
    const { artifactId } = input as { artifactId: string };
    const artifact = store.artifacts.find((item) => item.id === artifactId)!;
    return {
      artifactId,
      snapshotRevision: store.revision,
      currentRevision: artifact.revision,
      retained: 40,
      revisions: [...store.revisions[artifactId]!]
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
    const item = store.revisions[artifactId]!.find((candidate) => candidate.revision === revision);
    if (!item) throw new Error("LYRE_DESIGN_REVISION_UNAVAILABLE");
    return {
      artifactId,
      info: { revision, at: item.at, bytes: item.html.length, current: false },
      html: item.html,
    };
  };
  fixture.handlers.restore_design_revision = (input) => {
    record("restore_design_revision", input);
    const { artifactId, revision, expectedRevision } = input as {
      artifactId: string;
      revision: number;
      expectedRevision: number;
    };
    if (expectedRevision !== store.revision) throw new Error("LYRE_DESIGN_REVISION_CONFLICT");
    const artifact = store.artifacts.find((item) => item.id === artifactId)!;
    const source = store.revisions[artifactId]!.find((item) => item.revision === revision)!;
    artifact.revision += 1;
    artifact.updatedAt += 1000;
    store.revisions[artifactId]!.push({
      revision: artifact.revision,
      html: source.html,
      at: Date.now(),
      source: "restore",
      from: revision,
    });
    store.revision += 1;
    return { snapshot: snapshot(), document: { artifact: { ...artifact }, html: source.html } };
  };
  fixture.handlers.duplicate_design_artifact = (input) => {
    record("duplicate_design_artifact", input);
    const { artifactId } = input as { artifactId: string };
    const source = store.artifacts.find((item) => item.id === artifactId)!;
    const copy: Artifact = {
      ...source,
      id: `${source.id}-copy`,
      title: `${source.title} copy`,
      revision: 1,
      createdAt: source.updatedAt + 5000,
      updatedAt: source.updatedAt + 5000,
    };
    delete copy.order;
    store.artifacts.push(copy);
    store.revisions[copy.id] = [
      { revision: 1, html: current(artifactId).html, at: Date.now(), source: "duplicate" },
    ];
    store.revision += 1;
    return {
      snapshot: snapshot(),
      document: { artifact: { ...copy }, html: current(artifactId).html },
    };
  };
  fixture.handlers.reorder_design_artifacts = (input) => {
    record("reorder_design_artifacts", input);
    const { artifactIds } = input as { artifactIds: string[] };
    artifactIds.forEach((id, index) => {
      store.artifacts.find((item) => item.id === id)!.order = index;
    });
    store.revision += 1;
    return { snapshot: snapshot(), document: null };
  };
  fixture.handlers.set_design_slide_notes = (input) => {
    record("set_design_slide_notes", input);
    const { artifactId, slide, notes } = input as {
      artifactId: string;
      slide: number;
      notes: string;
    };
    const artifact = store.artifacts.find((item) => item.id === artifactId)!;
    const html = current(artifactId).html.replace(
      /<section class="slide"([^>]*)>/gu,
      (match: string, rest: string, offset: number, whole: string) => {
        const index = whole.slice(0, offset).split('<section class="slide"').length - 1;
        return index === slide ? `<section class="slide" data-notes="${notes}">` : match;
      },
    );
    artifact.revision += 1;
    store.revisions[artifactId]!.push({
      revision: artifact.revision,
      html,
      at: Date.now(),
      source: "edit",
    });
    store.revision += 1;
    return { snapshot: snapshot(), document: { artifact: { ...artifact }, html } };
  };
}

// --- Harness ----------------------------------------------------------------------------------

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

async function mount(options: { dark: boolean; compact?: boolean }) {
  const width = options.compact ? 420 : 1280;
  await page.viewport(width, 800);
  await new Promise((resolve) => setTimeout(resolve, 400));
  container = document.createElement("div");
  container.style.cssText = `width:${width}px;height:800px;display:flex;position:relative`;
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

async function shot(name: string, whole = false) {
  await page.screenshot({
    path: `.vitest-screenshots/design-stream-c/${name}.png`,
    ...(whole ? {} : { element: container! }),
  });
}

async function openDesign(title: string) {
  await page.getByRole("button", { name: new RegExp(`^${title}, `, "u") }).click();
  await settle(700);
}

function iframeSource(title: string): string {
  return document.querySelector(`iframe[title="${title}"]`)?.getAttribute("srcdoc") ?? "";
}

async function openRevisionsPanel() {
  await page.getByRole("button", { name: "Revisions", exact: true }).click();
  await settle(500);
}

// --- Revisions --------------------------------------------------------------------------------

test("Revisions panel lists stored revisions with time, size and origin", async () => {
  install();
  const errors = await mount({ dark: true });
  await openDesign("Landing page");
  await openRevisionsPanel();
  expect(errors).toEqual([]);
  const text = container!.textContent ?? "";
  expect(text).toContain("3 revisions stored");
  expect(text).toContain("r3");
  expect(text).toContain("r1");
  expect(text).toContain("Created");
  expect(text).toContain("Edited");
  expect(text).toContain("Current");
  expect(document.querySelectorAll('[aria-label^="Revision "]').length).toBe(3);
  await shot("revisions-list-dark");
});

test("Preview shows an earlier revision read-only and Back returns to the live design", async () => {
  install();
  await mount({ dark: true });
  await openDesign("Landing page");
  await openRevisionsPanel();
  await page.getByRole("button", { name: "Preview revision 1" }).click();
  await settle(800);
  expect(container!.textContent).toContain("Viewing revision 1 (read-only)");
  expect(iframeSource("Landing page revision 1")).toContain("<h1>Build apps</h1>");
  expect(container!.textContent).not.toContain("Save revision revision");
  await shot("revisions-preview-dark");
  await page.getByRole("button", { name: "Back to current" }).click();
  await settle(500);
  expect(container!.textContent).not.toContain("Viewing revision");
  expect(iframeSource("Landing page")).toContain("anywhere");
});

test("Diff compares a revision with the current one and with any other", async () => {
  install();
  await mount({ dark: false });
  await openDesign("Landing page");
  await openRevisionsPanel();
  await page.getByRole("button", { name: "Compare revision 1 with the current one" }).click();
  await settle(800);
  let text = container!.textContent ?? "";
  expect(text).toContain("added");
  expect(text).toContain("removed");
  expect(text).toContain("Build apps from your phone, anywhere");
  expect(document.querySelectorAll('[aria-label="Revision diff"]').length).toBe(1);
  await shot("revisions-diff-light");

  await page.getByRole("button", { name: /Compare with:/u }).click();
  await page.getByRole("menuitem", { name: "Revision 2" }).click();
  await settle(700);
  text = container!.textContent ?? "";
  expect(text).toContain("Compare with: Revision 2");
  expect(text).toContain("Build apps from your phone");
  await shot("revisions-diff-vs-2-light");
});

test("Restore adds a new revision, keeps the old ones and reports it", async () => {
  install();
  await mount({ dark: true });
  await openDesign("Landing page");
  await openRevisionsPanel();
  await page.getByRole("button", { name: "Restore revision 1" }).click();
  await settle(900);
  const call = store.calls.find((item) => item.name === "restore_design_revision");
  expect(call?.input).toMatchObject({
    artifactId: "landing-page",
    revision: 1,
    expectedRevision: 9,
  });
  expect(store.revisions["landing-page"]).toHaveLength(4);
  expect(container!.textContent).toContain("Restored revision 1 as revision 4.");
  expect(iframeSource("Landing page")).toContain("<h1>Build apps</h1>");
  expect(container!.textContent).toContain("4 revisions stored");
  await shot("revisions-restored-dark");
});

test("Restore with unsaved source edits asks before replacing them", async () => {
  install();
  await mount({ dark: true });
  await openDesign("Landing page");
  await page.getByRole("button", { name: "Code", exact: true }).click();
  await settle(300);
  await page.getByLabelText("Design HTML source").fill("<p>my unsaved edit</p>");
  await openRevisionsPanel();
  await page.getByRole("button", { name: "Restore revision 2" }).click();
  await settle(400);
  expect(store.calls.some((item) => item.name === "restore_design_revision")).toBe(false);
  await page
    .getByRole("button", { name: /Restore revision 2 and replace my unsaved edits/u })
    .click();
  await settle(800);
  expect(store.calls.some((item) => item.name === "restore_design_revision")).toBe(true);
});

test("Revisions panel works in a compact layout", async () => {
  install();
  await mount({ dark: false, compact: true });
  await openDesign("Landing page");
  await page.getByRole("button", { name: "More" }).click();
  await page.getByRole("menuitem", { name: "Revisions" }).click();
  await settle(600);
  expect(container!.textContent).toContain("3 revisions stored");
  await shot("revisions-compact-light");
});

// --- Tabs, duplicate and order ----------------------------------------------------------------

test("Gallery cards duplicate a design without opening it", async () => {
  install({ count: 3 });
  const errors = await mount({ dark: true });
  await page.getByRole("button", { name: "Duplicate Pricing page" }).click();
  await settle(800);
  expect(errors).toEqual([]);
  const call = store.calls.find((item) => item.name === "duplicate_design_artifact");
  expect(call?.input).toMatchObject({ artifactId: "pricing", expectedRevision: 9 });
  expect(container!.textContent).toContain("Pricing page copy");
  expect(container!.textContent).toContain("Duplicated as Pricing page copy.");
  expect(document.querySelectorAll('[role="tab"]').length).toBeLessThanOrEqual(1);
  await shot("gallery-duplicate-dark");
});

test("Gallery cards move earlier and later and the order persists", async () => {
  install({ count: 3 });
  await mount({ dark: false });
  await page.getByRole("button", { name: "Move Pricing page earlier" }).click();
  await settle(800);
  const call = store.calls.find((item) => item.name === "reorder_design_artifacts");
  expect(call?.input).toMatchObject({
    artifactIds: ["landing-page", "pricing", "pitch-deck"],
    expectedRevision: 9,
  });
  const titles = [...container!.querySelectorAll('[aria-label$="thumbnail"]')].map((node) =>
    node.getAttribute("aria-label"),
  );
  expect(titles).toEqual([
    "Landing page thumbnail",
    "Pricing page thumbnail",
    "Pitch deck thumbnail",
  ]);
  await shot("gallery-reordered-light");
});

test("Many tabs get an all-tabs menu, a tab menu and keyboard switching", async () => {
  install({ count: 5 });
  const errors = await mount({ dark: true });
  for (const title of [
    "Landing page",
    "Pitch deck",
    "Pricing page",
    "Studio invoice",
    "Ops dashboard",
  ]) {
    await page.getByRole("tab", { name: "Designs", exact: true }).click();
    await openDesign(title);
  }
  expect(errors).toEqual([]);
  expect(container!.textContent).toContain("All tabs (5)");

  await page.getByRole("button", { name: "All tabs (5)" }).click();
  await shot("tabs-all-menu-dark");
  await page.getByRole("menuitem", { name: "Landing page" }).click();
  await settle(600);
  expect(iframeSource("Landing page")).toContain("Build apps");

  await userEvent.keyboard("{Control>}{Alt>}{ArrowRight}{/Alt}{/Control}");
  await settle(600);
  expect(document.querySelector('[aria-label="Slides"]')).not.toBeNull();
  await userEvent.keyboard("{Control>}{Alt>}{ArrowLeft}{/Alt}{/Control}");
  await settle(600);
  expect(document.querySelector('[aria-label="Slides"]')).toBeNull();
  expect(iframeSource("Landing page")).toContain("Build apps");

  await page.getByRole("button", { name: "Tab", exact: true }).click();
  await shot("tabs-tab-menu-dark");
  await page.getByRole("menuitem", { name: "Move tab right" }).click();
  await settle(400);
  const order = [...document.querySelectorAll('[role="tab"]')]
    .map((node) => node.getAttribute("aria-label"))
    .filter((label) => label && label !== "Designs");
  expect(order.slice(0, 2)).toEqual(["Pitch deck", "Landing page"]);

  await page.getByRole("button", { name: "Tab", exact: true }).click();
  await page.getByRole("menuitem", { name: "Duplicate" }).click();
  await settle(900);
  expect(store.calls.some((item) => item.name === "duplicate_design_artifact")).toBe(true);
  expect(iframeSource("Landing page copy")).toContain("Build apps");
});

// --- Deck mode --------------------------------------------------------------------------------

test("A deck shows a numbered thumbnail rail and one slide at a time", async () => {
  install();
  const errors = await mount({ dark: true });
  await openDesign("Pitch deck");
  expect(errors).toEqual([]);
  const rail = document.querySelector('[aria-label="Slides"]')!;
  const buttons = [...rail.querySelectorAll('[role="button"]')];
  expect(buttons.map((node) => node.getAttribute("aria-label"))).toEqual(
    DECK_TITLES.map((title, index) => `Slide ${index + 1}: ${title}`),
  );
  const thumbnails = [...rail.querySelectorAll("iframe")];
  expect(thumbnails).toHaveLength(4);
  expect(thumbnails.every((frame) => frame.getAttribute("sandbox") === "")).toBe(true);
  // Each thumbnail carries only its own slide.
  expect(thumbnails[1]!.getAttribute("srcdoc")).toContain("Where we are");
  expect(thumbnails[1]!.getAttribute("srcdoc")).not.toContain("The numbers");

  const stage = iframeSource("Pitch deck, slide 1");
  expect(
    document.querySelector('iframe[title="Pitch deck, slide 1"]')?.getAttribute("sandbox"),
  ).toBe("allow-scripts");
  expect(stage).toContain('[data-amble-slide]:not([data-amble-slide="0"])');
  expect(container!.textContent).toContain("1 / 4");
  await shot("deck-stage-dark");
});

test("Deck navigation: buttons, keyboard and the rail move between slides", async () => {
  install();
  await mount({ dark: false });
  await openDesign("Pitch deck");
  await page.getByRole("button", { name: "Next slide" }).click();
  await settle(500);
  expect(container!.textContent).toContain("2 / 4");
  expect(iframeSource("Pitch deck, slide 2")).toContain(
    '[data-amble-slide]:not([data-amble-slide="1"])',
  );

  await page.getByRole("button", { name: /^Slide 4:/u }).click();
  await settle(500);
  expect(container!.textContent).toContain("4 / 4");
  expect(
    container!.querySelector('[aria-label="Next slide"][aria-disabled="true"]'),
  ).not.toBeNull();

  await page.getByLabelText("Deck", { exact: true }).click();
  await userEvent.keyboard("{ArrowLeft}");
  await settle(400);
  expect(container!.textContent).toContain("3 / 4");
  await userEvent.keyboard("{Home}");
  await settle(400);
  expect(container!.textContent).toContain("1 / 4");
  await userEvent.keyboard("{End}");
  await settle(400);
  expect(container!.textContent).toContain("4 / 4");
  await shot("deck-navigated-light");
});

test("Speaker notes come from data-notes and aside.notes and save as a new revision", async () => {
  install();
  await mount({ dark: true });
  await openDesign("Pitch deck");
  await page.getByRole("button", { name: "Notes", exact: true }).click();
  await settle(500);
  const field = () =>
    document.querySelector('[aria-label="Speaker notes text"]') as HTMLTextAreaElement;
  expect(field().value).toBe("Open with the customer story. Keep it under two minutes.");
  await page.getByRole("button", { name: "Next slide" }).click();
  await settle(400);
  expect(field().value).toBe("");
  await page.getByRole("button", { name: "Next slide" }).click();
  await settle(400);
  expect(field().value).toBe("Mention churn is flat.");
  expect(container!.textContent).toContain("Speaker notes, slide 3 of 4");
  await shot("deck-notes-dark");

  await page.getByRole("button", { name: "Next slide" }).click();
  await settle(400);
  await page.getByLabelText("Speaker notes text").fill("Ask for the intro.");
  await page.getByRole("button", { name: "Save notes" }).click();
  await settle(900);
  const call = store.calls.find((item) => item.name === "set_design_slide_notes");
  expect(call?.input).toMatchObject({
    artifactId: "pitch-deck",
    slide: 3,
    notes: "Ask for the intro.",
  });
  expect(container!.textContent).toContain("Saved the notes for slide 4.");
});

test("Presenter opens full viewport with a counter, keys and notes, and Esc leaves", async () => {
  install();
  await mount({ dark: true });
  await openDesign("Pitch deck");
  await page.getByRole("button", { name: "Present", exact: true }).click();
  await settle(900);
  const presenter = () => document.querySelector('[aria-label="Presenter"]');
  expect(presenter()).not.toBeNull();
  expect(presenter()!.textContent).toContain("1 / 4");
  await shot("deck-presenter-dark", true);

  await userEvent.keyboard("{ArrowRight}");
  await userEvent.keyboard(" ");
  await settle(500);
  expect(presenter()!.textContent).toContain("3 / 4");
  await userEvent.keyboard("n");
  await settle(400);
  expect(presenter()!.textContent).toContain("Mention churn is flat.");
  await shot("deck-presenter-notes-dark", true);

  await userEvent.keyboard("{Escape}");
  await settle(600);
  expect(presenter()).toBeNull();
  // The stage keeps the slide the presentation ended on.
  expect(container!.textContent).toContain("3 / 4");
});

test("Deck stage fits a compact layout with the rail below the slide", async () => {
  install();
  await mount({ dark: false, compact: true });
  await openDesign("Pitch deck");
  expect(container!.textContent).toContain("1 / 4");
  const railTop = document.querySelector('[aria-label="Slides"]')!.getBoundingClientRect().top;
  const stageTop = document
    .querySelector('iframe[title="Pitch deck, slide 1"]')!
    .getBoundingClientRect().top;
  expect(railTop).toBeGreaterThan(stageTop);
  await shot("deck-compact-light");
});

test("A design that is not a deck keeps the plain preview", async () => {
  install();
  await mount({ dark: true });
  await openDesign("Pricing page");
  expect(document.querySelector('[aria-label="Slides"]')).toBeNull();
  expect(iframeSource("Pricing page")).toContain("Simple pricing");
});
