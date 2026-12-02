import React, { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeAll, beforeEach, expect, test, vi } from "vitest";
import { page } from "vitest/browser";
import { i18n } from "@/i18n/i18next";
import type { UserComposerAttachment } from "@/attachments/types";
import { createWorkspaceFileAttachment } from "@/attachments/workspace-file";
import { normalizeComposerAttachment } from "@/stores/draft-store/state";
import { useDraftStore } from "@/stores/draft-store";
import { splitComposerAttachmentsForSubmit } from "@/composer/attachments/submit";
import { FileFreshnessPanel } from "./panel";

const themeState = vi.hoisted(() => ({ dark: false }));
vi.mock("react-native-unistyles", async () => {
  const { darkTheme, lightTheme } = await import("@/styles/theme");
  return {
    StyleSheet: {
      create: (factory: unknown) =>
        typeof factory === "function"
          ? new Proxy(
              {},
              { get: (_target, key) => factory(themeState.dark ? darkTheme : lightTheme)[key] },
            )
          : factory,
    },
    withUnistyles: (component: unknown) => component,
    useUnistyles: () => ({
      theme: themeState.dark ? darkTheme : lightTheme,
      rt: { breakpoint: window.innerWidth < 720 ? "xs" : "md" },
    }),
    UnistylesRuntime: { setTheme: () => {}, themeName: "light" },
  };
});

let container: HTMLDivElement;
let root: Root | null = null;
let attachments: UserComposerAttachment[];
let host = "host";
let conversation = "chat";
let draftOwner: object;
let enabled = true;
let disk = "const value = 1;\n";
let unsentText = "Keep my in-progress prompt edits";
const draftKey = "file-freshness-browser";
const readFile = vi.fn(async () => ({
  bytes: new TextEncoder().encode(disk),
  kind: "text" as const,
  path: "src/long-file-name.ts",
  size: disk.length,
  mime: "text/plain",
  modifiedAt: "2026-10-03",
}));
const client = { readFile };

beforeAll(async () => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  await i18n.changeLanguage("en");
});
beforeEach(() => {
  themeState.dark = false;
  attachments = [
    createWorkspaceFileAttachment({ path: "src/a-long-file-name-with-source-content.ts" }),
  ];
  host = "host";
  conversation = "chat";
  draftOwner = {};
  enabled = true;
  disk = "const value = 1;\n";
  unsentText = "Keep my in-progress prompt edits";
  useDraftStore.getState().saveDraftInput({ draftKey, draft: { text: unsentText, attachments } });
  readFile.mockReset();
  readFile.mockImplementation(async () => ({
    bytes: new TextEncoder().encode(disk),
    kind: "text" as const,
    path: "src/long-file-name.ts",
    size: disk.length,
    mime: "text/plain",
    modifiedAt: "2026-10-03",
  }));
});
afterEach(async () => {
  if (root) await act(async () => root?.unmount());
  root = null;
  container?.remove();
});

const onChangeAttachments = (
  updater: (items: UserComposerAttachment[]) => UserComposerAttachment[],
) => {
  const store = useDraftStore.getState();
  const current = store.getDraftInput(draftKey)!;
  attachments = updater(current.attachments.map(normalizeComposerAttachment));
  store.saveDraftInput({ draftKey, draft: { text: current.text, attachments } });
  render();
};
function render() {
  root!.render(
    <React.StrictMode>
      <FileFreshnessPanel
        serverId={host}
        workspaceId="workspace"
        cwd="/approved"
        conversationId={conversation}
        draftOwner={draftOwner}
        client={client}
        attachments={attachments}
        onChangeAttachments={onChangeAttachments}
        enabled={enabled}
        compact={window.innerWidth < 720}
      />
    </React.StrictMode>,
  );
}
async function mount(width: number) {
  await page.viewport(width, 844);
  container = document.createElement("div");
  container.style.width = `${width - 32}px`;
  container.style.padding = "16px";
  container.style.background = themeState.dark ? "#09090b" : "#ffffff";
  document.body.append(container);
  root = createRoot(container);
  await act(async () => render());
}
async function click(id: string) {
  await act(async () => {
    container.querySelector<HTMLElement>(`[data-testid="${id}"]`)?.click();
  });
}

test.each([960, 390])(
  "explicit capture, review and refresh keep the prompt and sent snapshot at %ipx",
  async (width) => {
    await mount(width);
    expect(container.textContent).toContain("Path only");
    await click("file-freshness-check");
    expect(attachments[0]).toMatchObject({
      capture: { content: "const value = 1;\n", serverId: "host", workspaceId: "workspace" },
    });
    const previouslySent = splitComposerAttachmentsForSubmit(attachments);
    disk = "const value = 2;\n";
    await click("file-freshness-check");
    await vi.waitFor(() => expect(container.textContent).toContain("Changed since capture"));
    expect(container.textContent).toContain("until you attach the latest version");
    expect(attachments[0]).toMatchObject({ capture: { content: "const value = 1;\n" } });
    await click("file-freshness-review");
    expect(
      container.querySelector('[data-testid="file-freshness-comparison"]')?.textContent,
    ).toContain("const value = 1;");
    expect(
      container.querySelector('[data-testid="file-freshness-comparison"]')?.textContent,
    ).toContain("const value = 2;");
    const row = container.querySelector<HTMLElement>('[data-testid="file-freshness-row"]')!;
    expect(row.scrollWidth).toBeLessThanOrEqual(row.clientWidth);
    await click("file-freshness-view-latest");
    expect(
      container.querySelector('[data-testid="file-freshness-version-latest"]')?.textContent,
    ).toContain("const value = 2;");
    await click("file-freshness-refresh");
    expect(attachments[0]).toMatchObject({ capture: { content: "const value = 2;\n" } });
    expect(useDraftStore.getState().getDraftInput(draftKey)?.text).toBe(
      "Keep my in-progress prompt edits",
    );
    expect(previouslySent.attachments[0]).toMatchObject({
      text: expect.stringContaining("const value = 1;"),
    });
    expect(readFile).toHaveBeenLastCalledWith(
      "/approved",
      "src/a-long-file-name-with-source-content.ts",
      undefined,
      262144,
    );
  },
);

test("denied source reads give safe recovery and do not capture bytes", async () => {
  readFile.mockRejectedValue(new Error("denied /secret/project credential=secret"));
  await mount(390);
  await click("file-freshness-check");
  expect(container.textContent).toContain("Check the connection and your access");
  expect(container.textContent).toContain("Only the file path is sent");
  expect(container.textContent).not.toContain("credential");
  expect(attachments[0]).not.toHaveProperty("capture");
  expect(container.querySelector('[data-testid="file-freshness-refresh"]')).toBeNull();
});

test.each(["host", "conversation", "draft", "remove"])(
  "pending captures do not update a switched %s",
  async (change) => {
    let finish!: (file: Awaited<ReturnType<typeof readFile>>) => void;
    readFile.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          finish = resolve;
        }),
    );
    await mount(390);
    await click("file-freshness-check");
    await act(async () => {
      if (change === "host") host = "other";
      if (change === "conversation") conversation = "other";
      if (change === "draft") draftOwner = {};
      if (change === "remove") attachments = [];
      render();
    });
    await act(async () => {
      finish({
        bytes: new TextEncoder().encode("late"),
        kind: "text",
        path: "src/long-file-name.ts",
        size: 4,
        mime: "text/plain",
        modifiedAt: "2026-10-03",
      });
    });
    expect(attachments.every((item) => item.kind !== "workspace_file" || !item.capture)).toBe(true);
  },
);

test("offline or locked composer explains disabled check without changing its capture", async () => {
  enabled = false;
  await mount(390);
  expect(container.textContent).toContain("Connect to the computer");
  await click("file-freshness-check");
  expect(readFile).not.toHaveBeenCalled();
});

test("typing during a source read preserves the actual draft store text and captured attachment", async () => {
  let finish!: (file: Awaited<ReturnType<typeof readFile>>) => void;
  readFile.mockImplementationOnce(
    () =>
      new Promise((resolve) => {
        finish = resolve;
      }),
  );
  await mount(960);
  await click("file-freshness-check");
  useDraftStore.getState().editDraftText({ draftKey, text: "New edits typed while reading" });
  await act(async () => {
    finish({
      bytes: new TextEncoder().encode("captured"),
      kind: "text",
      path: "source.ts",
      size: 8,
      mime: "text/plain",
      modifiedAt: "2026-10-03",
    });
  });
  expect(useDraftStore.getState().getDraftInput(draftKey)).toMatchObject({
    text: "New edits typed while reading",
    attachments: [{ capture: { content: "captured" } }],
  });
});

test("dark compact comparison keeps both source versions readable", async () => {
  themeState.dark = true;
  await mount(390);
  await click("file-freshness-check");
  disk = "const value = 2;\n";
  await click("file-freshness-check");
  await click("file-freshness-review");
  expect(container.querySelector('[data-testid="file-freshness-diff"]')?.textContent).toContain(
    "const value = 2;",
  );
});

test("check again from an open review updates the latest read without replacing the capture", async () => {
  await mount(960);
  await click("file-freshness-check");
  const previouslySent = splitComposerAttachmentsForSubmit(attachments);
  disk = "const value = 2;\n";
  await click("file-freshness-check");
  await click("file-freshness-review");
  await click("file-freshness-view-latest");
  disk = "const value = 3;\n";
  await click("file-freshness-review-check");
  await vi.waitFor(() =>
    expect(
      container.querySelector('[data-testid="file-freshness-version-latest"]')?.textContent,
    ).toContain("const value = 3;"),
  );
  expect(readFile).toHaveBeenCalledTimes(3);
  expect(attachments[0]).toMatchObject({ capture: { content: "const value = 1;\n" } });
  expect(useDraftStore.getState().getDraftInput(draftKey)?.text).toBe(unsentText);
  expect(previouslySent.attachments[0]).toMatchObject({
    text: expect.stringContaining("const value = 1;"),
  });
  disk = "const value = 1;\n";
  await click("file-freshness-review-check");
  await vi.waitFor(() => expect(container.textContent).toContain("Unchanged at last check"));
  expect(container.querySelector('[data-testid="file-freshness-comparison"]')).toBeNull();
});

test("a newline-heavy source opens on bounded exact versions instead of 100k rows", async () => {
  await mount(390);
  await click("file-freshness-check");
  disk = `start${"\n".repeat(100_000)}end`;
  await click("file-freshness-check");
  await click("file-freshness-review");
  const comparison = container.querySelector<HTMLElement>(
    '[data-testid="file-freshness-comparison"]',
  )!;
  expect(comparison.textContent).toContain("Too large to compare line by line");
  expect(comparison.querySelector('[data-testid="file-freshness-diff"]')).toBeNull();
  expect(comparison.querySelectorAll("*").length).toBeLessThan(400);
  await click("file-freshness-view-latest");
  const latest = comparison.querySelector('[data-testid="file-freshness-version-latest"]')!;
  expect(latest.textContent).toBe(disk);
  expect(comparison.querySelectorAll("*").length).toBeLessThan(400);
});
