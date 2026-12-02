import React, { act, createElement, type ElementType } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { page } from "vitest/browser";
import type { NativeReviewReport } from "@getpaseo/protocol/provider-workbench";
import { darkTheme, lightTheme } from "@/styles/theme";
import { NativeReviewFindingsPanel, type NativeReviewFindingsProps } from "./findings";

const surface = vi.hoisted(() => ({ theme: "light", width: 1280 }));

// Use the real Review result modal fixture's theme adapter. Only the native
// Unistyles registry is replaced; the shipped theme, panel and buttons render.
vi.mock("react-native-unistyles", async () => {
  const themes = await import("@/styles/theme");
  const { StyleSheet: NativeStyleSheet } = await import("react-native");
  const current = () => (surface.theme === "dark" ? themes.darkTheme : themes.lightTheme);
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
    useUnistyles: () => ({
      theme: current(),
      rt: { breakpoint: surface.width < 768 ? "xs" : "lg" },
    }),
    UnistylesRuntime: { themeName: "light", setTheme: () => undefined },
  };
});

const report: NativeReviewReport = {
  version: 1,
  id: "themed-review",
  sessionId: "native-review-session",
  provider: "codex",
  target: { type: "uncommittedChanges" },
  startedAt: "2026-10-23T12:00:00.000Z",
  state: "reported",
  source: {
    revision: "a".repeat(64),
    branch: "preserve-project-access",
    files: [{ path: "src/workspace/authorization.ts", revision: "b".repeat(64) }],
  },
  findings: [
    {
      id: "review-access",
      path: "src/workspace/authorization.ts",
      line: 42,
      endLine: 46,
      summary: "Recheck project access before returning a pending result",
      detail:
        "If access changes while the source read is pending, withhold the result and preserve the person's current draft.",
      severity: "high",
    },
  ],
};
const isCurrent = () => true;
function fixture() {
  const getCheckoutDiff = vi.fn(async () => ({
    requestId: "themed-diff",
    cwd: "/project",
    files: [{ path: "src/workspace/authorization.ts", contentRevision: "b".repeat(64) }],
    reviewContext: { revision: "a".repeat(64), branch: "preserve-project-access" },
    error: null,
  }));
  const onOpenFinding = vi.fn();
  const onDraftFix = vi.fn(async () => {});
  const props: NativeReviewFindingsProps = {
    report,
    client: { getCheckoutDiff } as unknown as NativeReviewFindingsProps["client"],
    cwd: "/project",
    active: true,
    isCurrent,
    onOpenFinding,
    onDraftFix,
    size: "md",
  };
  return { props, getCheckoutDiff, onOpenFinding, onDraftFix };
}

let root: Root | undefined;
let container: HTMLDivElement | undefined;
let bodyStyle = "";
beforeEach(() => {
  vi.stubGlobal("React", React);
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  bodyStyle = document.body.style.cssText;
});
afterEach(() => {
  act(() => root?.unmount());
  container?.remove();
  document.body.style.cssText = bodyStyle;
  vi.unstubAllGlobals();
});

function mount(props: NativeReviewFindingsProps) {
  const theme = surface.theme === "dark" ? darkTheme : lightTheme;
  Object.assign(document.body.style, {
    margin: "0",
    minHeight: "100vh",
    background: theme.colors.surface0,
    fontFamily: theme.fontFamily.ui,
  });
  container = document.createElement("div");
  container.dataset.testid = "native-review-themed-surface";
  Object.assign(container.style, {
    boxSizing: "border-box",
    width: "100%",
    maxWidth: `${Math.min(surface.width, 620)}px`,
    margin: `${theme.spacing[4]}px auto`,
    padding: `${theme.spacing[4]}px`,
    background: theme.colors.surface1,
    color: theme.colors.foreground,
    borderRadius: `${theme.borderRadius.xl}px`,
  });
  document.body.append(container);
  root = createRoot(container);
  act(() => root!.render(createElement(NativeReviewFindingsPanel, props)));
}

test.each([
  { width: 1280, theme: "light" },
  { width: 390, theme: "dark" },
])(
  "native review findings use the shipped $theme theme at $width with explicit unsent actions",
  async ({ width, theme }) => {
    surface.width = width;
    surface.theme = theme;
    await page.viewport(width, 844);
    const f = fixture();
    mount(f.props);
    await expect.element(page.getByText(report.findings[0]!.summary)).toBeVisible();
    await expect.element(page.getByRole("button", { name: "Open finding" })).toBeDisabled();
    await expect
      .element(page.getByRole("button", { name: "Add findings to draft" }))
      .toBeDisabled();
    expect(f.onDraftFix).not.toHaveBeenCalled();
    await page.getByRole("button", { name: "Check reviewed changes" }).click();
    await expect
      .element(
        page.getByText("The current diff matches the source snapshot captured at review start."),
      )
      .toBeVisible();
    await page.getByRole("button", { name: "Open finding" }).click();
    await expect.poll(() => f.onOpenFinding.mock.calls.length).toBe(1);
    expect(f.onOpenFinding).toHaveBeenCalledWith(report.findings[0], report);
    await page.getByRole("button", { name: "Add findings to draft" }).click();
    await expect.element(page.getByRole("button", { name: "Added to draft" })).toBeDisabled();
    expect(f.onDraftFix).toHaveBeenCalledExactlyOnceWith(
      expect.stringContaining(`Reviewed snapshot: ${report.source!.revision}`),
    );
    expect(f.onDraftFix).toHaveBeenCalledWith(
      expect.stringContaining("Do not post comments or publish."),
    );
    expect(f.getCheckoutDiff).toHaveBeenCalledTimes(3);
    expect(f.getCheckoutDiff).toHaveBeenCalledWith("/project", { mode: "uncommitted" });
    const bounds = container!.getBoundingClientRect();
    expect(container!.scrollWidth).toBeLessThanOrEqual(container!.clientWidth);
    expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(width);
    for (const button of container!.querySelectorAll("button")) {
      const rect = button.getBoundingClientRect();
      expect(rect.left).toBeGreaterThanOrEqual(bounds.left);
      expect(rect.right).toBeLessThanOrEqual(bounds.right);
      // Control geometry: 44 below the md breakpoint, 32 at desktop widths.
      expect(rect.height).toBeGreaterThanOrEqual(width >= 768 ? 32 : 44);
    }
    await document.fonts.ready;
    await page.screenshot({
      path: `../../../../../../../output/kilo-features-20261023/native/native-review-findings-${theme}-${width}.png`,
    });
  },
);
