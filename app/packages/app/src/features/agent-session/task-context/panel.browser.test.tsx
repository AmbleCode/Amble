import React, { act, createElement, type ElementType } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeAll, expect, test, vi } from "vitest";
import { page } from "vitest/browser";
import { TaskContextPanel } from "./panel";
import { openTaskContext } from "./model";
import type { TaskContextPlan } from "./contracts";
import {
  WorkerRetrievalPanel,
  openWorkerRetrieval,
  type WorkerRetrievalReport,
} from "@/features/retrieval/worker-retrieval";
import type { Theme } from "@/styles/theme";
const fixture = vi.hoisted(() => ({ dark: false, width: 1280 }));
vi.mock("@/constants/layout", async (original) => ({
  ...(await original<typeof import("@/constants/layout")>()),
  useIsCompactFormFactor: () => fixture.width < 700,
}));
vi.mock("react-native-unistyles", async () => {
  const { lightTheme, darkTheme } = await import("@/styles/theme");
  const { StyleSheet: NativeStyleSheet } = await import("react-native");
  const theme = () => (fixture.dark ? darkTheme : lightTheme);
  return {
    useUnistyles: () => ({ theme: theme(), rt: {} }),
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
let root: Root | null = null;
let container: HTMLDivElement | null = null;
let fixtureFontsLoaded = false;
beforeAll(() => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
});
afterEach(() => {
  act(() => root?.unmount());
  container?.remove();
  root = null;
  container = null;
});
const scope = { projectId: "project", workspaceId: "workspace", agentId: "agent" };
async function mount(content: React.ReactNode) {
  const { lightTheme, darkTheme } = await import("@/styles/theme");
  const theme = fixture.dark ? darkTheme : lightTheme;
  document.body.style.backgroundColor = theme.colors.background;
  document.body.style.color = theme.colors.foreground;
  document.body.style.fontFamily = theme.fontFamily.ui;
  container = document.createElement("div");
  container.style.cssText = "box-sizing:border-box;max-width:680px;margin:auto;padding:16px";
  document.body.append(container);
  root = createRoot(container);
  act(() => root!.render(content));
  await loadFixtureFonts();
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
    "TASK_CONTEXT_CAPTURE_FONTS",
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
for (const width of [1280, 390, 320]) {
  test(`task context explicit use and stale recovery at ${width}px`, async () => {
    fixture.width = width;
    fixture.dark = width < 700;
    await page.viewport(width, 1200);
    const plan: TaskContextPlan = {
      id: "plan-revision-fixture",
      scope,
      objective: "Fix the reconnect regression",
      mode: "suggested",
      selected: [
        {
          id: "react",
          kind: "skill",
          title: "React project conventions for preserving drafts during reconnection",
          revision: "fixture-skill-revision-1",
          scope: "This project",
          reason: "Matches 2 objective terms in catalog metadata",
          bytes: 900,
        },
      ],
      available: [],
      excluded: [{ id: "deploy", reason: "Explicit exclusion" }],
      estimatedBytes: 1050,
      maxBytes: 24576,
      createdAt: "2026-10-24T12:00:00.000Z",
    };
    let stale = false;
    const used = vi.fn(async () => {
      if (stale) throw new Error("TASK_CONTEXT_PLAN_STALE");
      return { planId: plan.id, text: "Selected project conventions", estimatedBytes: 900 };
    });
    const memory = {
      load: async () => ({
        revision: "memory-fixture-r1",
        modifiedAt: "2026-10-24T12:00:00.000Z",
        scope: "worktree" as const,
        brief: {
          owner: "amble-project-brief" as const,
          version: 1 as const,
          recall: true,
          blockedConversations: [],
          documents: [],
          decisions: [
            {
              id: "draft-rule",
              kind: "decision" as const,
              title: "Preserve unsent drafts",
              text: "Keep current drafts during reconnection",
              recall: true,
              createdAt: "2026-10-24T12:00:00.000Z",
              updatedAt: "2026-10-24T12:00:00.000Z",
              origin: {
                conversationId: "original",
                provider: "claude",
                method: "explicit-save" as const,
              },
            },
          ],
        },
      }),
      save: vi.fn(),
    };
    const model = openTaskContext(
      scope,
      { prepareTaskContext: async () => plan, useTaskContext: used },
      memory,
    );
    const onUse = vi.fn(async () => {});
    await mount(<TaskContextPanel model={model} onUse={onUse} />);
    await page.getByRole("textbox", { name: "Task context objective" }).fill(plan.objective);
    await page.getByRole("button", { name: "Suggest context", exact: true }).click();
    await expect.element(page.getByText(plan.selected[0].title, { exact: true })).toBeVisible();
    await page
      .getByRole("button", { name: "Select decision Preserve unsent drafts", exact: true })
      .click();
    await expect
      .element(page.getByText(/worktree · read revision memory-fixture-r1/))
      .toBeVisible();
    expect(onUse).not.toHaveBeenCalled();
    expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(width + 1);
    await page.viewport(width, Math.max(1200, document.documentElement.scrollHeight));
    await settleCapture();
    await page.screenshot({
      path: `../../../../../../../output/v020-ecc-20261024/context/task-context-${width}.png`,
    });
    stale = true;
    await page.getByRole("button", { name: "Add plan to request", exact: true }).click();
    await expect.element(page.getByText(/TASK_CONTEXT_PLAN_STALE/)).toBeVisible();
    expect(onUse).not.toHaveBeenCalled();
    stale = false;
    await page.getByRole("button", { name: "Prepare selected context", exact: true }).click();
    await page.getByRole("button", { name: "Add plan to request", exact: true }).click();
    await vi.waitFor(() => expect(onUse).toHaveBeenCalledOnce());
  });
}
test.each([1280, 390])(
  "worker retrieval reports missing dependencies at its bound and inserts selected citations only at %ipx",
  async (width) => {
    fixture.width = width;
    fixture.dark = width < 700;
    await page.viewport(width, 1600);
    const report: WorkerRetrievalReport = {
      id: "worker",
      scope,
      packet: {
        objective: "Fix reconnect",
        ownedArea: "transport",
        knownFiles: ["src/transport.ts"],
        decisions: [],
        evidenceNeeded: ["current transport decision"],
      },
      rounds: [],
      results: [],
      missingDependencies: [],
      limitReached: false,
      limits: { rounds: 3, results: 30, bytes: 24576 },
    };
    const result = {
      ...report,
      rounds: [{ query: "reconnect", channels: ["lexical" as const], found: 1 }],
      results: [
        {
          path: "src/connection/retained-session/project-authorization.ts",
          line: 42,
          revision: "fixture-source-r1",
          text: "Retain current grants during reconnection",
          channel: "lexical" as const,
        },
      ],
      limitReached: true,
      missingDependencies: [
        { requirement: "docs/transport-decision.md", reason: "Source unavailable on this host" },
      ],
    };
    const model = openWorkerRetrieval(scope, {
      startWorkerRetrieval: async () => report,
      runWorkerRetrievalRound: async () => result,
      finishWorkerRetrieval: async () => result,
    });
    const onUse = vi.fn(async () => {});
    await mount(<WorkerRetrievalPanel model={model} onUse={onUse} />);
    await page.getByRole("textbox", { name: "Worker objective" }).fill("Fix reconnect");
    await page.getByRole("textbox", { name: "Owned area" }).fill("transport");
    await page
      .getByRole("textbox", { name: "Evidence needed, one dependency per line" })
      .fill("current transport decision");
    await page.getByRole("button", { name: "Prepare assignment", exact: true }).click();
    await page.getByRole("textbox", { name: "Refined retrieval query" }).fill("reconnect");
    await page.getByRole("button", { name: "Retrieve next round", exact: true }).click();
    await expect
      .element(page.getByRole("button", { name: "Retrieve next round", exact: true }))
      .toBeDisabled();
    await expect.element(page.getByText(/Missing: docs\/transport-decision.md/)).toBeVisible();
    expect(onUse).not.toHaveBeenCalled();
    await page
      .getByRole("button", {
        name: "Select passage src/connection/retained-session/project-authorization.ts line 42",
      })
      .click();
    expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(width + 1);
    await page.viewport(width, Math.max(1600, document.documentElement.scrollHeight));
    await settleCapture();
    await page.screenshot({
      path: `../../../../../../../output/v020-ecc-20261024/context/worker-retrieval-${width}.png`,
    });
    await page
      .getByRole("button", { name: "Add selected evidence to request", exact: true })
      .click();
    await vi.waitFor(() =>
      expect(onUse).toHaveBeenCalledWith(
        expect.objectContaining({
          text: expect.stringContaining("Missing dependency: docs/transport-decision.md"),
        }),
      ),
    );
  },
);
