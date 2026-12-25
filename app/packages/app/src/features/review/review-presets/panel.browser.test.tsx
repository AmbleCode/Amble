import React, { act, createElement, type ElementType } from "react";
import type { Root } from "react-dom/client";
import { createRegistriesRoot } from "@/core-actions/testing";
import { afterEach, beforeAll, expect, test, vi } from "vitest";
import { page } from "vitest/browser";
import { ReviewPresetsPanel } from "./panel";
import { newReviewPreset, type ProjectReviewClient } from "./model";
import type {
  ReviewCheckReceipt,
  ReviewPreview,
  ReviewPolicySource,
} from "@getpaseo/protocol/project-review";
import { i18n } from "@/i18n/i18next";
const fixture = vi.hoisted(() => ({ theme: "light", width: 1280 }));
vi.mock("@/constants/layout", async (original) => ({
  ...(await original<typeof import("@/constants/layout")>()),
  useIsCompactFormFactor: () => fixture.width < 700,
}));
// Real RN Web controls and shipped theme tokens; fixture host transport only.
vi.mock("react-native-unistyles", async () => {
  const { lightTheme, darkTheme } = await import("@/styles/theme");
  const { StyleSheet: NativeStyleSheet } = await import("react-native");
  const current = () => (fixture.theme === "dark" ? darkTheme : lightTheme);
  return {
    StyleSheet: {
      ...NativeStyleSheet,
      create: (
        styles:
          | Record<string, unknown>
          | ((theme: ReturnType<typeof current>) => Record<string, unknown>),
      ) =>
        new Proxy(
          {},
          {
            get: (_target, key: string) =>
              (typeof styles === "function" ? styles(current()) : styles)[key],
          },
        ),
    },
    withUnistyles: (
      Component: ElementType,
      mapping?: (theme: ReturnType<typeof current>) => object,
    ) =>
      function Themed({
        uniProps,
        ...props
      }: {
        uniProps?: (theme: ReturnType<typeof current>) => object;
      }) {
        return createElement(Component, {
          ...props,
          ...mapping?.(current()),
          ...uniProps?.(current()),
        });
      },
    UnistylesRuntime: { themeName: "light", setTheme: () => undefined },
    useUnistyles: () => ({ theme: current(), rt: {} }),
  };
});

const CAPTURES = "../../../../../../../output/kilo-next-20261024/context";
let root: Root | null = null;
let container: HTMLDivElement | null = null;
beforeAll(async () => {
  await i18n.changeLanguage("en");
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
});
afterEach(() => {
  act(() => root?.unmount());
  container?.remove();
  root = null;
  container = null;
});
function gateway(source: "worktree" | "base") {
  let preset = {
    ...newReviewPreset("project"),
    title: "Reviewed project release rules",
    instructions:
      "Preserve drafts, current workspace authorization and independent Agent/App lifecycles.",
    instructionFiles: ["AGENTS.md"],
    documents: ["docs/design.md"],
    decisions: ["gateway-policy"],
    checks: [
      { kind: "lint" as const, scriptName: "lint" },
      { kind: "type" as const, scriptName: "types" },
      { kind: "build" as const, scriptName: "build" },
      { kind: "test" as const, scriptName: "test" },
    ],
  };
  let policy: ReviewPolicySource = {
    kind: source,
    revision: "policy-1",
    commit: source === "base" ? "a".repeat(40) : null,
    ref: source === "base" ? "refs/remotes/origin/main" : null,
  };
  const preview = (): ReviewPreview => ({
    presetId: preset.id,
    presetVersion: preset.version,
    policy,
    digest: "b".repeat(64),
    text: `Review preset: ${preset.title} v${preset.version}\n${source === "base" ? "Default remote base: refs/remotes/origin/main @ " + policy.commit : "Current worktree policy (editable)"}\n\n${preset.instructions}\n\nReference: AGENTS.md (d9b35a)\nUse the existing project gateway.\n\nSaved decision: Gateway policy [gateway-policy]\nDo not create a second executor.`,
    files: [],
    checks: preset.checks.map((check) => ({
      ...check,
      availability: "ready",
      definitionRevision: "script-1",
    })),
  });
  const receipts = new Map<string, ReviewCheckReceipt>();
  let sequence = 0;
  const projectReview = vi.fn<ProjectReviewClient["projectReview"]>(async ({ input }) => {
    if (input.action === "save") {
      preset = input.document.presets[0] as typeof preset;
      policy = { ...policy, revision: "policy-2" };
    }
    if (input.action === "preview") return { preview: preview() };
    if (input.action === "checkStart") {
      const receipt: ReviewCheckReceipt = {
        runId: `11111111-1111-4111-8111-${String(++sequence).padStart(12, "0")}`,
        executionId: "22222222-2222-4222-8222-222222222222",
        presetId: preset.id,
        presetVersion: preset.version,
        policy,
        kind: input.kind,
        scriptName: input.kind,
        terminalId: "existing-terminal",
        status: "running",
        startedAt: Date.parse("2026-10-24T12:00:00Z"),
        finishedAt: null,
        exitCode: null,
        before: { revision: "c".repeat(40), content: "d".repeat(64) },
        after: null,
        freshness: "unknown",
        checkedAt: "2026-10-24T12:00:00Z",
      };
      receipts.set(receipt.runId, receipt);
      return { receipt };
    }
    if (input.action === "checkRead") {
      const receipt = receipts.get(input.runId)!;
      return {
        receipt: {
          ...receipt,
          status: receipt.kind === "test" ? "completed" : "passed",
          finishedAt: Date.parse("2026-10-24T12:00:10Z"),
          exitCode: 0,
          after: receipt.before,
          freshness: "current",
          checkedAt: "2026-10-24T12:00:10Z",
        },
      };
    }
    return { policy, document: { owner: "amble-review-presets", version: 1, presets: [preset] } };
  });
  return { client: { projectReview }, projectReview };
}
function mount(client: ProjectReviewClient | null, source: "worktree" | "base") {
  container = document.createElement("div");
  container.style.padding = "16px";
  container.style.boxSizing = "border-box";
  container.style.background = fixture.theme === "dark" ? "#18181b" : "#ffffff";
  document.body.style.margin = "0";
  document.body.append(container);
  root = createRegistriesRoot(container);
  const onUse = vi.fn(async () => undefined);
  act(() =>
    root!.render(
      <ReviewPresetsPanel
        client={client}
        source={source}
        cwd="project"
        workspaceId="workspace"
        active
        onUse={onUse}
      />,
    ),
  );
  return onUse;
}
async function capture(name: string) {
  window.scrollTo(0, 0);
  const height = Math.ceil(
    Math.max(
      900,
      document.documentElement.scrollHeight,
      document.body.scrollHeight,
      container?.getBoundingClientRect().bottom ?? 0,
    ),
  );
  try {
    await page.viewport(fixture.width, height);
    await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
    console.info(
      "review-presets-capture",
      JSON.stringify({
        name,
        cssWidth: fixture.width,
        cssHeight: height,
        devicePixelRatio: window.devicePixelRatio,
        frameWidth: window.frameElement?.getBoundingClientRect().width,
      }),
    );
    await page.screenshot({ path: `${CAPTURES}/${name}.png` });
  } finally {
    await page.viewport(fixture.width, 900);
  }
}
for (const [theme, width] of [
  ["light", 1280],
  ["dark", 390],
  ["dark", 320],
] as const) {
  test(`explicit versioned worktree preset save and unsent use ${theme} ${width}`, async () => {
    fixture.theme = theme;
    fixture.width = width;
    await page.viewport(width, 900);
    const f = gateway("worktree");
    const use = mount(f.client, "worktree");
    expect(f.projectReview).not.toHaveBeenCalled();
    await page.getByRole("button", { name: "Read saved presets", exact: true }).click();
    await page
      .getByRole("textbox", { name: "Reviewed instructions", exact: true })
      .fill("Review current authorization and preserve the edited draft.");
    expect(f.projectReview).toHaveBeenCalledTimes(1);
    await expect.element(page.getByText(/Unsaved edits/)).toBeVisible();
    await capture(`review-preset-edit-${theme}-${width}`);
    await page.getByRole("button", { name: "Save presets", exact: true }).click();
    await expect
      .poll(() => f.projectReview.mock.calls.some((call) => call[0].input.action === "save"))
      .toBe(true);
    await page.getByRole("button", { name: "Preview saved policy", exact: true }).click();
    await expect.element(page.getByText("Exact review request", { exact: true })).toBeVisible();
    expect(use).not.toHaveBeenCalled();
    await page.getByRole("button", { name: "Add policy to request", exact: true }).click();
    expect(use).toHaveBeenCalledExactlyOnceWith({
      text: expect.stringContaining("Review current authorization"),
      files: [],
    });
    expect(container!.scrollWidth).toBeLessThanOrEqual(width);
    await capture(`review-preset-preview-${theme}-${width}`);
  });
  test(`default base checklist uses real port boundaries and truthful outcomes ${theme} ${width}`, async () => {
    fixture.theme = theme;
    fixture.width = width;
    await page.viewport(width, 900);
    const f = gateway("base");
    mount(f.client, "base");
    await page.getByRole("button", { name: "Read saved presets", exact: true }).click();
    await page.getByRole("button", { name: "Preview saved policy", exact: true }).click();
    await expect.element(page.getByText(/not the selected PR/)).toBeVisible();
    const lint = page.getByTestId("verification-lint");
    await lint.getByRole("button", { name: "Run check", exact: true }).click();
    await lint.getByRole("button", { name: "Check evidence", exact: true }).click();
    await expect.element(lint.getByText(/Command passed/)).toBeVisible();
    const tests = page.getByTestId("verification-test");
    await tests.getByRole("button", { name: "Run check", exact: true }).click();
    await tests.getByRole("button", { name: "Check evidence", exact: true }).click();
    await expect
      .element(tests.getByText(/Process completed; test outcome unavailable/))
      .toBeVisible();
    await expect
      .element(
        page.getByTestId("verification-browser").getByText("No check configured", { exact: true }),
      )
      .toBeVisible();
    expect(container!.scrollWidth).toBeLessThanOrEqual(width);
    await capture(`review-checklist-base-${theme}-${width}`);
  });
}
test("unavailable and denied policy stay honest without source details", async () => {
  fixture.theme = "dark";
  fixture.width = 390;
  await page.viewport(390, 900);
  mount(
    {
      projectReview: async () => {
        throw new Error("secret host path and credential");
      },
    },
    "base",
  );
  await page.getByRole("button", { name: "Read saved presets", exact: true }).click();
  await expect.element(page.getByRole("alert")).toBeVisible();
  expect(container?.textContent).not.toContain("secret host path");
  await capture("review-presets-denied-dark-390");
});
