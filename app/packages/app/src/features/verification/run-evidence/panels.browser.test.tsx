import React, { act, createElement, type ElementType } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeAll, beforeEach, expect, it, vi } from "vitest";
import { page } from "vitest/browser";
import { darkTheme, lightTheme } from "@/styles/theme";
import { RunEvidencePanel, type RunEvidenceViewRecord } from "./index";
import {
  ProviderConformancePanel,
  type ProviderConformanceViewReport,
} from "@/features/providers/provider-conformance";
import {
  ProgressObserverPanel,
  type ProgressObserverViewSnapshot,
} from "@/features/verification/progress-observer";

const surface = vi.hoisted(() => ({ theme: "light", width: 1280, copied: "" }));
vi.mock("expo-clipboard", () => ({
  setStringAsync: async (value: string) => {
    surface.copied = value;
    return true;
  },
}));
// Actual product tokens, RN Web and buttons. Replace only the native theme registry.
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
vi.mock("@/constants/layout", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/constants/layout")>()),
  useIsCompactFormFactor: () => surface.width < 768,
}));

const scope = {
  computerId: "Work computer",
  projectId: "A project with a long translated name",
  workspaceId: "Selected workspace",
  agentId: "producer-agent",
  runId: `goal:${"actual-native-generation-".repeat(8)}`,
};
const run: RunEvidenceViewRecord = {
  scope,
  currentSource: { revision: "source-revision", policyRevision: "policy-v2" },
  observedAt: "2026-10-24T12:00:00Z",
  run: {
    requestId: "request",
    request: "Investigate the current project's reported failure",
    producer: {
      agentId: "producer-agent",
      provider: "codex",
      model: null,
      sessionId: "native-thread",
    },
    contextPlanId: "plan",
    settlement: "settled",
    goal: { id: "goal", authority: "native", status: "active" },
    freshness: "stale",
  },
  checks: [
    {
      receiptId: "check",
      label: "Project tests with a long descriptive name",
      kind: "test",
      status: "completed",
      structured: false,
      freshness: "stale",
    },
  ],
  reviews: [
    {
      receiptId: "review",
      reviewer: {
        agentId: "independent-reviewer",
        provider: "claude",
        model: null,
        sessionId: "review-thread",
      },
      outcome: "findings",
      independence: "qualified",
      freshness: "stale",
    },
  ],
  usage: {
    accounting: "native_unknown",
    reportedCostUsd: null,
    inputTokens: null,
    outputTokens: null,
    missingCoverage: true,
  },
  coverage: { run: "stale", checks: "stale", review: "stale", usage: "unknown" },
  blockers: [{ code: "RUN_EVIDENCE_CHECKS_STALE", message: "Check evidence is stale." }],
};
const provider: ProviderConformanceViewReport = {
  scope,
  runtime: {
    provider: "copilot",
    runtimeId: "installed-native-runtime",
    version: "fixture-version",
    sessionId: "native-thread",
    configurationRevision: "config",
  },
  observedAt: "2026-10-24T12:00:00Z",
  diagnostic: null,
  capabilities: [
    {
      capability: "instructions",
      configured: "supported",
      delivered: "unknown",
      observed: "unknown",
      freshness: "current",
      diagnosticAvailable: false,
      blocker: "PROVIDER_CONFORMANCE_OBSERVATION_MISSING",
      evidence: [
        {
          referenceId: "instruction-transport-v1",
          stage: "configured",
          origin: "instruction-transport",
          observedAt: null,
        },
      ],
    },
    {
      capability: "tools",
      configured: "supported",
      delivered: "unknown",
      observed: "unknown",
      freshness: "unknown",
      diagnosticAvailable: true,
      blocker: null,
      evidence: [],
    },
  ],
};
const progress: ProgressObserverViewSnapshot = {
  scope,
  coverage: "observed",
  waiting: "permission",
  ended: false,
  advisories: [
    {
      id: "warning",
      operation: "Run project check",
      reason: "repeated-failure",
      failureCode: "COMMAND_EXIT_NONZERO",
      attempts: 3,
      state: "resolved",
      recovery: "Inspect the failing command before retrying.",
    },
  ],
};

let root: Root | undefined, container: HTMLDivElement | undefined;
beforeAll(async () => {
  // Match the shipped font and RN Web alias from public/index.html.
  const url = new URL("../../../../public/fonts/source-sans-3.woff2", import.meta.url).href;
  for (const family of ["Source Sans 3", "System"]) {
    const font = new FontFace(family, `url("${url}")`, { weight: "200 900", style: "normal" });
    document.fonts.add(await font.load());
  }
  await document.fonts.ready;
});
beforeEach(() => {
  vi.stubGlobal("React", React);
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
});
afterEach(() => {
  act(() => root?.unmount());
  container?.remove();
  root = undefined;
  container = undefined;
  vi.unstubAllGlobals();
});
function mount(element: React.ReactNode) {
  const theme = surface.theme === "dark" ? darkTheme : lightTheme;
  Object.assign(document.body.style, {
    margin: "0",
    background: theme.colors.surface0,
    fontFamily: theme.fontFamily.ui,
  });
  container = document.createElement("div");
  Object.assign(container.style, {
    boxSizing: "border-box",
    width: "100%",
    maxWidth: "720px",
    padding: "16px",
    margin: "0 auto",
    background: theme.colors.surface1,
  });
  document.body.append(container);
  root = createRoot(container);
  act(() => root!.render(element));
}
it.each([
  { theme: "light", width: 1280 },
  { theme: "dark", width: 320 },
])(
  "keeps real evidence distinctions and actions readable at $theme $width",
  async ({ theme, width }) => {
    surface.theme = theme;
    surface.width = width;
    await page.viewport(width, 900);
    const refresh = vi.fn(),
      check = vi.fn(),
      review = vi.fn(),
      diagnose = vi.fn();
    mount(
      <>
        <RunEvidencePanel
          record={run}
          onRefresh={refresh}
          onOpenCheck={check}
          onOpenReview={review}
        />
        <ProviderConformancePanel report={provider} onDiagnose={diagnose} />
        <ProgressObserverPanel snapshot={progress} />
      </>,
    );
    await expect.element(page.getByText("Goal active · native authority")).toBeVisible();
    await expect
      .element(page.getByText("Process result; assertion coverage unavailable."))
      .toBeVisible();
    await expect.element(page.getByText("Reported cost unknown")).toBeVisible();
    await expect
      .element(
        page.getByText("Configured: supported · Delivered: unknown · Observed: unknown").first(),
      )
      .toBeVisible();
    await expect.element(page.getByText("Waiting for permission on Work computer.")).toBeVisible();
    await page.getByRole("button", { name: "Refresh run evidence" }).click();
    expect(refresh).toHaveBeenCalledOnce();
    await expect.element(page.getByLabelText(`Run ID ${scope.runId}`)).toBeVisible();
    await page.getByRole("button", { name: "Copy run ID" }).click();
    await expect.element(page.getByText("Run ID copied.")).toBeVisible();
    expect(surface.copied).toBe(scope.runId);
    await page
      .getByRole("button", { name: "Open check Project tests with a long descriptive name" })
      .click();
    expect(check).toHaveBeenCalledWith("check");
    await page.getByRole("button", { name: "Open review by independent-reviewer" }).click();
    expect(review).toHaveBeenCalledWith("review");
    await page.getByRole("button", { name: "Check installed Tools" }).click();
    expect(diagnose).toHaveBeenCalledWith("tools", provider.runtime);
    expect(container!.scrollWidth).toBeLessThanOrEqual(container!.clientWidth + 1);
    expect(container!.textContent).not.toContain(progress.advisories[0]!.recovery);
    await page.viewport(width, Math.max(1200, document.documentElement.scrollHeight));
    await page.screenshot({
      path: `../../../../../../../output/v020-ecc-20261024/runtime/panels-${theme}-${width}.png`,
    });
  },
);
it("shows honest old-host, empty and error states and hides retained panels", async () => {
  surface.theme = "light";
  surface.width = 390;
  await page.viewport(390, 900);
  mount(
    <>
      <RunEvidencePanel record={run} supported={false} />
      <ProviderConformancePanel report={null} error="The selected provider is unavailable." />
      <ProgressObserverPanel snapshot={null} />
    </>,
  );
  await expect
    .element(page.getByText("Update this computer to inspect run evidence."))
    .toBeVisible();
  expect(container!.textContent).not.toContain(run.run!.request);
  await expect
    .element(page.getByRole("alert"))
    .toHaveTextContent("The selected provider is unavailable.");
  await expect.element(page.getByText("Progress evidence is unavailable.")).toBeVisible();
  act(() =>
    root!.render(
      <>
        <RunEvidencePanel record={run} visible={false} />
        <ProviderConformancePanel report={provider} visible={false} />
        <ProgressObserverPanel snapshot={progress} visible={false} />
      </>,
    ),
  );
  expect(container!.textContent).toBe("");
});
