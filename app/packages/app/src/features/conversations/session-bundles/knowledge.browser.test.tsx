import React, { act, createElement, type ElementType } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeAll, expect, test, vi } from "vitest";
import { page, userEvent } from "vitest/browser";
import { SessionBundleSheet } from "./sheet";
import type { BundleKnowledgeDependencies } from "./knowledge";
import { sealKnowledgeRecord, type PortableKnowledgeRecord } from "./knowledge-format";
import { serializeSessionBundle, parseSessionBundle } from "./format";
import type { Theme } from "@/styles/theme";
const fixture = vi.hoisted(() => ({ copied: "", dark: false, width: 1280 }));
vi.mock("expo-clipboard", () => ({
  setStringAsync: async (raw: string) => {
    fixture.copied = raw;
    return true;
  },
}));
vi.mock("@/constants/layout", async (original) => ({
  ...(await original<typeof import("@/constants/layout")>()),
  useIsCompactFormFactor: () => fixture.width < 700,
}));
vi.mock("@/constants/platform", async (original) => ({
  ...(await original<typeof import("@/constants/platform")>()),
  isWeb: true,
  isNative: false,
  getIsElectron: () => true,
}));
vi.mock("react-native-unistyles", async () => {
  const { lightTheme, darkTheme } = await import("@/styles/theme");
  const { StyleSheet: NativeStyleSheet } = await import("react-native");
  const theme = () => (fixture.dark ? darkTheme : lightTheme);
  return {
    useUnistyles: () => ({ theme: theme(), rt: { breakpoint: fixture.width < 700 ? "xs" : "lg" } }),
    UnistylesRuntime: { themeName: "light", setTheme() {} },
    StyleSheet: {
      ...NativeStyleSheet,
      create: (styles: object | ((value: Theme) => object)) =>
        new Proxy(
          {},
          {
            get: (_target, key) =>
              (typeof styles === "function" ? styles(theme()) : styles)[key as keyof object],
          },
        ),
    },
    withUnistyles: (Component: ElementType, mapping?: (value: Theme) => object) =>
      function Themed({ uniProps, ...props }: { uniProps?: (value: Theme) => object }) {
        return createElement(Component, {
          ...props,
          ...mapping?.(theme()),
          ...uniProps?.(theme()),
        });
      },
  };
});
const now = "2026-10-24T12:00:00.000Z";
const brief = {
  owner: "amble-project-brief",
  version: 1,
  recall: true,
  blockedConversations: [],
  decisions: [
    {
      id: "d",
      kind: "decision",
      title: "Keep drafts",
      text: "Preserve unsent work during reconnection",
      recall: true,
      createdAt: now,
      updatedAt: now,
      origin: { conversationId: "original", provider: "claude", method: "explicit-save" },
    },
  ],
  documents: [],
};
const host = {
  fetchAgents: async () => ({
    entries: [{ agent: { id: "a", workspaceId: "w", title: "Current task" } }],
    pageInfo: { hasMore: false, nextCursor: null },
  }),
  fetchAgentTimeline: async () => ({
    agent: {
      id: "a",
      workspaceId: "w",
      cwd: "C:/fixture",
      title: "Current task",
      provider: "codex",
      model: null,
    },
    entries: [{ item: { type: "user_message", text: "Retain project decisions" }, timestamp: now }],
    hasOlder: false,
    hasNewer: false,
  }),
  getCheckoutDiff: vi.fn(),
  listDirectory: async (_cwd: string, path: string) => ({
    entries:
      path === "."
        ? [{ name: ".lyre", kind: "directory" }]
        : [{ name: "project-brief.json", kind: "file" }],
  }),
  readFile: async () => {
    const bytes = new TextEncoder().encode(JSON.stringify(brief));
    return { bytes, size: bytes.length, kind: "text", revision: "brief-r1", modifiedAt: now };
  },
};
const knowledge = {
  computerId: "computer",
  projectId: "project",
  workspaceId: "w",
  cwd: "C:/fixture",
  client: host,
  isCurrent: () => true,
} as unknown as BundleKnowledgeDependencies;
let root: Root | null = null;
let container: HTMLDivElement | null = null;
let fixtureFontsLoaded = false;
beforeAll(() => vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true));
afterEach(() => {
  act(() => root?.unmount());
  container?.remove();
  root = null;
  container = null;
});
async function mount(dependencies: BundleKnowledgeDependencies = knowledge) {
  const { lightTheme, darkTheme } = await import("@/styles/theme");
  const theme = fixture.dark ? darkTheme : lightTheme;
  document.body.style.backgroundColor = theme.colors.background;
  document.body.style.color = theme.colors.foreground;
  document.body.style.fontFamily = theme.fontFamily.ui;
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
  const render = (next: BundleKnowledgeDependencies = dependencies) =>
    act(() =>
      root!.render(
        <SessionBundleSheet
          client={next.client}
          workspaceId="w"
          knowledge={next}
          onClose={closeFixture}
        />,
      ),
    );
  render();
  await loadFixtureFonts();
  return render;
}
function closeFixture() {}
function portableReference(record: PortableKnowledgeRecord) {
  return serializeSessionBundle({
    format: "amble-session-reference",
    version: 2,
    purpose: "human-review-only",
    exportedAt: now,
    title: "Selected reference",
    provider: "claude",
    model: null,
    transcript: [],
    selection: { partial: true, description: "Selected decisions only" },
    workingTreeDiff: null,
    verification: [],
    redactions: 0,
    knowledge: { records: [record], omissions: ["Native history omitted"] },
  });
}
function writableKnowledge() {
  let current = true;
  let content = JSON.stringify(brief);
  let revision = "brief-r1";
  let nextRead: { entered(): void; completion: Promise<void> } | null = null;
  const originalRead = knowledge.client.readFile;
  if (!originalRead) throw new Error("Missing fixture read");
  const readFile = vi.fn(async () => {
    if (!current) throw new Error("DENIED");
    const original = await originalRead(knowledge.cwd, ".lyre/project-brief.json");
    const bytes = new TextEncoder().encode(content);
    const pause = nextRead;
    nextRead = null;
    if (pause) {
      pause.entered();
      await pause.completion;
    }
    return { ...original, bytes, size: bytes.length, revision };
  });
  const writeFile = vi.fn<NonNullable<BundleKnowledgeDependencies["client"]["writeFile"]>>(
    async (input) => {
      if (
        input.cwd !== knowledge.cwd ||
        input.path !== ".lyre/project-brief.json" ||
        input.expectedRevision !== revision ||
        input.expectedModifiedAt !== now
      )
        throw new Error("PROJECT_BRIEF_CONFLICT");
      content = input.content;
      revision += "-saved";
      return {
        status: "written",
        revision,
        modifiedAt: now,
        size: new TextEncoder().encode(content).length,
      };
    },
  );
  const timeline = vi.fn(knowledge.client.fetchAgentTimeline);
  const client: BundleKnowledgeDependencies["client"] = {
    ...knowledge.client,
    fetchAgentTimeline: timeline,
    readFile,
    writeFile,
    createFileEntry: vi.fn(async () => {
      throw new Error("Unexpected fixture creation");
    }),
  };
  return {
    deps: { ...knowledge, client, isCurrent: () => current },
    timeline,
    writeFile,
    holdNextRead() {
      let entered!: () => void;
      let release!: () => void;
      const started = new Promise<void>((resolve) => {
        entered = resolve;
      });
      const completion = new Promise<void>((resolve) => {
        release = resolve;
      });
      nextRead = { entered, completion };
      return { started, release };
    },
    revoke: () => {
      current = false;
    },
  };
}
async function reviewImportedDecision(record: PortableKnowledgeRecord) {
  await page
    .getByRole("textbox", { name: "Session bundle JSON", exact: true })
    .fill(portableReference(record));
  await page.getByRole("button", { name: "Preview reference", exact: true }).click();
  await page.getByRole("button", { name: "Open reference", exact: true }).click();
  await page.getByRole("button", { name: "Current task", exact: true }).click();
  await page.getByRole("button", { name: "Review in Memory", exact: true }).click();
  await expect
    .element(page.getByRole("button", { name: "Save reviewed contribution", exact: true }))
    .toBeEnabled();
}
async function loadFixtureFonts() {
  if (fixtureFontsLoaded) return;
  await reportCaptureFonts("before-font-load");
  // Match the shipped Source Sans 3 and RN Web System aliases in public/index.html.
  const url = new URL("../../../../public/fonts/source-sans-3.woff2", import.meta.url).href;
  for (const family of ["Source Sans 3", "System"]) {
    const font = new FontFace(family, `url("${url}")`, { weight: "200 900", style: "normal" });
    document.fonts.add(await font.load());
  }
  await document.fonts.ready;
  await new Promise<void>((resolve) =>
    requestAnimationFrame(() => requestAnimationFrame(() => resolve())),
  );
  fixtureFontsLoaded = true;
  await reportCaptureFonts("after-font-load");
}
async function settleCapture() {
  await document.fonts.ready;
  await new Promise<void>((resolve) =>
    requestAnimationFrame(() => requestAnimationFrame(() => resolve())),
  );
  await reportCaptureFonts("settled");
}
async function reportCaptureFonts(phase: string) {
  const { lightTheme, darkTheme } = await import("@/styles/theme");
  const theme = fixture.dark ? darkTheme : lightTheme;
  const text = container?.querySelector('[dir="auto"]');
  const textStyle = text ? getComputedStyle(text) : null;
  const faces: { family: string; status: FontFaceLoadStatus }[] = [];
  document.fonts.forEach((face) => faces.push({ family: face.family, status: face.status }));
  console.info(
    "PORTABLE_KNOWLEDGE_CAPTURE_FONTS",
    JSON.stringify({
      phase,
      width: fixture.width,
      theme: fixture.dark ? "dark" : "light",
      themeFontFamily: theme.fontFamily.ui,
      bodyFontFamily: getComputedStyle(document.body).fontFamily,
      representativeText: text
        ? {
            text: text.textContent?.slice(0, 100),
            font: textStyle?.font,
            fontFamily: textStyle?.fontFamily,
          }
        : null,
      fonts: {
        status: document.fonts.status,
        faces,
        system: document.fonts.check('14px "System"'),
        sourceSans3: document.fonts.check('14px "Source Sans 3"'),
      },
    }),
  );
}
for (const width of [1280, 390]) {
  test(`selected knowledge exports exact v2 and keeps transcript controls at ${width}px`, async () => {
    fixture.width = width;
    fixture.dark = width < 700;
    fixture.copied = "";
    await page.viewport(width, 1000);
    await mount();
    await page.getByRole("radio", { name: "Current task", exact: true }).click();
    await page.getByRole("radio", { name: "Transcript reference", exact: true }).click();
    await page.getByRole("button", { name: "Preview export", exact: true }).click();
    await page.getByRole("button", { name: "Load available knowledge", exact: true }).click();
    await page.getByRole("button", { name: "Include knowledge Keep drafts", exact: true }).click();
    await page.getByRole("button", { name: "Include selected knowledge", exact: true }).click();
    await expect.element(page.getByText(/1 selected records included/)).toBeVisible();
    expect(fixture.copied).toBe("");
    expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(width + 1);
    await settleCapture();
    await page.screenshot({
      path: `../../../../../../../output/v020-ecc-20261024/context/portable-knowledge-${width}.png`,
    });
    await page.getByRole("button", { name: "Copy to clipboard", exact: true }).click();
    const exported = parseSessionBundle(fixture.copied);
    expect(exported.version).toBe(2);
    expect(exported.transcript).toHaveLength(1);
    expect(exported.version === 2 && exported.knowledge.records[0].origin.provider).toBe("claude");
    await page.getByRole("button", { name: "Remove knowledge for v1 export", exact: true }).click();
    await page.getByRole("button", { name: "Copy to clipboard", exact: true }).click();
    expect(parseSessionBundle(fixture.copied).version).toBe(1);
  });
}
test("import previews foreign and withdrawn decisions without silently contributing to Memory", async () => {
  fixture.width = 390;
  fixture.dark = true;
  await page.viewport(390, 1000);
  await mount();
  await page.getByRole("button", { name: "Import reference", exact: true }).click();
  const record = sealKnowledgeRecord({
    kind: "decision",
    sourceId: "withdrawn",
    title: "Old transport decision",
    text: "Historical guidance",
    revision: "r-old",
    scope: "worktree",
    trust: "unreviewed-reference",
    status: "withdrawn",
    supersededBy: null,
    origin: {
      computerId: "other-computer",
      projectId: "project",
      workspaceId: "w",
      conversationId: "original",
      provider: "claude",
      savedAt: now,
      sourceWorktree: null,
    },
    path: null,
    line: null,
  });
  const raw = portableReference(record);
  await page.getByRole("textbox", { name: "Session bundle JSON", exact: true }).fill(raw);
  await page.getByRole("button", { name: "Preview reference", exact: true }).click();
  await expect
    .element(page.getByText("Old transport decision · withdrawn", { exact: true }))
    .toBeVisible();
  await page.getByRole("button", { name: "Open reference", exact: true }).click();
  await page.getByRole("button", { name: "Current task", exact: true }).click();
  await page.getByRole("button", { name: "Review in Memory", exact: true }).click();
  await expect.element(page.getByText(/Original source: foreign/)).toBeVisible();
  expect(
    page.getByRole("button", { name: "Save reviewed contribution", exact: true }).query(),
  ).toBeNull();
});

test("same-record review and dependency refresh preserve the exact visible draft through canonical save", async () => {
  fixture.width = 1280;
  fixture.dark = false;
  await page.viewport(1280, 1000);
  const f = writableKnowledge();
  const render = await mount(f.deps);
  const record = sealKnowledgeRecord({
    kind: "decision",
    sourceId: "imported",
    title: "Original imported title",
    text: "Original imported text",
    revision: "foreign-r1",
    scope: "worktree",
    trust: "unreviewed-reference",
    status: "active",
    supersededBy: null,
    path: null,
    line: null,
    origin: {
      computerId: "other-computer",
      projectId: "project",
      workspaceId: "w",
      conversationId: "original",
      provider: "claude",
      savedAt: now,
      sourceWorktree: null,
    },
  });
  await page.getByRole("button", { name: "Import reference", exact: true }).click();
  await reviewImportedDecision(record);
  const title = page.getByRole("textbox", { name: "Imported Memory decision title", exact: true });
  const text = page.getByRole("textbox", { name: "Imported Memory contribution", exact: true });
  const save = page.getByRole("button", { name: "Save reviewed contribution", exact: true });
  const editedTitle = "Reviewed title with deliberate edits";
  const editedText = "Exact edited contribution.\nPreserve every displayed byte.";
  await title.fill(editedTitle);
  await text.fill(editedText);
  const beforeReview = f.timeline.mock.calls.length;
  await page.getByRole("button", { name: "Review in Memory", exact: true }).click();
  await vi.waitFor(() =>
    expect(f.timeline.mock.calls.length).toBeGreaterThanOrEqual(beforeReview + 3),
  );
  await expect.element(save).toBeEnabled();
  await expect.element(title).toHaveValue(editedTitle);
  await expect.element(text).toHaveValue(editedText);
  const beforeRefresh = f.timeline.mock.calls.length;
  const reload = f.holdNextRead();
  render({ ...f.deps });
  try {
    await reload.started;
    await expect
      .element(page.getByText("Loading destination Memory. Editing is paused.", { exact: true }))
      .toBeVisible();
    for (const input of [title.query(), text.query()]) {
      if (!(input instanceof HTMLInputElement || input instanceof HTMLTextAreaElement))
        throw new Error("Missing contribution input");
      expect(input.readOnly).toBe(true);
      input.focus();
      await userEvent.keyboard("attempted edit during reload");
    }
    await expect.element(title).toHaveValue(editedTitle);
    await expect.element(text).toHaveValue(editedText);
    expect(f.timeline.mock.calls.length).toBeGreaterThan(beforeRefresh);
  } finally {
    reload.release();
  }
  await expect.element(save).toBeEnabled();
  await expect.element(title).toHaveValue(editedTitle);
  await expect.element(text).toHaveValue(editedText);
  expect(f.writeFile).not.toHaveBeenCalled();
  await save.click();
  await expect
    .element(
      page.getByText("Saved in destination Memory. Recall remains explicit.", { exact: true }),
    )
    .toBeVisible();
  expect(f.writeFile).toHaveBeenCalledOnce();
  const written = f.writeFile.mock.calls[0][0];
  expect(written).toMatchObject({
    cwd: knowledge.cwd,
    path: ".lyre/project-brief.json",
    expectedRevision: "brief-r1",
    expectedModifiedAt: now,
  });
  expect(JSON.parse(written.content).decisions.at(-1)).toMatchObject({
    title: editedTitle,
    text: editedText,
    origin: { conversationId: "a", provider: null, method: "explicit-save" },
  });

  await page.getByRole("button", { name: "Open another", exact: true }).click();
  await reviewImportedDecision(record);
  await title.fill("Retained after revocation");
  await text.fill("These edits must not be written after access changes.");
  f.revoke();
  await save.click();
  expect(f.writeFile).toHaveBeenCalledOnce();
  await expect.element(title).toHaveValue("Retained after revocation");
  await expect.element(text).toHaveValue("These edits must not be written after access changes.");
  await expect
    .element(
      page.getByText("Saved in destination Memory. Recall remains explicit.", { exact: true }),
    )
    .not.toBeInTheDocument();
});
