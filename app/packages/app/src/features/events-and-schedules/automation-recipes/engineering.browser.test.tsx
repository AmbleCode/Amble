import React from "react";
import { act, cleanup } from "@testing-library/react";
import { renderWithRegistries as renderPanel } from "@/core-actions/testing";
import { afterEach, beforeAll, expect, test, vi } from "vitest";
import { page } from "vitest/browser";
import { BottomSheetModalProvider } from "@gorhom/bottom-sheet";
import { GestureHandlerRootView } from "react-native-gesture-handler";
import { SafeAreaFrameContext, SafeAreaInsetsContext } from "react-native-safe-area-context";
import { ReduceMotion, ReducedMotionConfig } from "react-native-reanimated";
const PADDED_FIXTURE = { padding: 16 };
const WIDE_FIXTURE = { maxWidth: 760, padding: 16 };
const SAFE_INSETS = { top: 0, right: 0, bottom: 0, left: 0 };
const noNavigation = () => undefined;
const STATIC_CONFIGURATION = {
  kind: "mcp" as const,
  source: "selected-draft",
  version: "v1",
  inventoryComplete: false,
  files: [{ path: "mcp.json", content: '{"secret":"private-value"}' }],
};
const fixture = vi.hoisted(() => ({ compact: false, dark: false }));
// The global native presenter stub renders no compact picker; use the shipped sheet owner.
vi.mock("@gorhom/bottom-sheet", async () => import("@gorhom/bottom-sheet/lib/module/index.js"));
// Public feature entries also expose host wrappers; navigation stays outside these panel fixtures.
vi.mock("expo-router", () => {
  const router = { push: vi.fn(), replace: vi.fn(), dismissTo: vi.fn(), back: vi.fn() };
  return {
    router,
    useRouter: () => router,
    useLocalSearchParams: () => ({}),
    useGlobalSearchParams: () => ({}),
    usePathname: () => "/",
  };
});
vi.mock("@/constants/layout", async (original) => ({
  ...(await original<object>()),
  useIsCompactFormFactor: () => fixture.compact,
}));
vi.mock("react-native-unistyles", async () => {
  const { darkTheme, lightTheme } = await import("@/styles/theme");
  const current = () => (fixture.dark ? darkTheme : lightTheme);
  return {
    useUnistyles: () => ({
      theme: current(),
      rt: { breakpoint: fixture.compact ? "xs" : "lg" },
    }),
    UnistylesRuntime: { themeName: "light", setTheme: () => undefined },
    StyleSheet: {
      absoluteFillObject: { position: "absolute", inset: 0 },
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
      Component: React.ElementType,
      mapping?: (theme: ReturnType<typeof current>) => object,
    ) =>
      function Themed({
        uniProps,
        ...props
      }: {
        uniProps?: (theme: ReturnType<typeof current>) => object;
      }) {
        return React.createElement(Component, {
          ...props,
          ...mapping?.(current()),
          ...uniProps?.(current()),
        });
      },
  };
});
import { i18n } from "@/i18n/i18next";
import { AutomationRecipesPanel } from "./panel";
import { openAutomationRecipes } from "./model";
import {
  ProjectLessonsPanel,
  openProjectLessons,
  type ProjectLessonsPort,
  type ProjectLesson,
} from "@/features/knowledge-and-memory/project-lessons";
import {
  ConfigurationPreflightReview,
  type ConfigurationPreflightPort,
} from "@/features/safety/configuration-preflight";
import {
  SkillEffectivenessPanel,
  openSkillEffectiveness,
  type SkillEffectivenessPort,
} from "@/features/agent-learning/skill-effectiveness";
import { comparisonPreviewFixture } from "@/features/agent-learning/skill-effectiveness/test-fixtures";
function createPreflightPort(
  inspect: ConfigurationPreflightPort["inspect"],
): ConfigurationPreflightPort {
  return { inspect };
}
function SheetFixtureFrame({ children }: { children: React.ReactNode }) {
  const frame = React.useMemo(
    () => ({ x: 0, y: 0, width: window.innerWidth, height: window.innerHeight }),
    [],
  );
  const rootStyle = React.useMemo(() => ({ height: frame.height }), [frame.height]);
  return (
    <SafeAreaFrameContext.Provider value={frame}>
      <SafeAreaInsetsContext.Provider value={SAFE_INSETS}>
        <GestureHandlerRootView style={rootStyle}>
          <BottomSheetModalProvider>
            <ReducedMotionConfig mode={ReduceMotion.Always} />
            {children}
          </BottomSheetModalProvider>
        </GestureHandlerRootView>
      </SafeAreaInsetsContext.Provider>
    </SafeAreaFrameContext.Provider>
  );
}
function render(element: React.ReactElement) {
  return renderPanel(element, { wrapper: SheetFixtureFrame });
}
beforeAll(async () => {
  await i18n.changeLanguage("en");
  // Match public/index.html: RN Web Text uses System; product styles use Source Sans 3.
  const url = new URL("../../../../public/fonts/source-sans-3.woff2", import.meta.url).href;
  for (const family of ["Source Sans 3", "System"]) {
    const font = new FontFace(family, `url("${url}")`, { weight: "200 900", style: "normal" });
    document.fonts.add(await font.load());
  }
  await document.fonts.ready;
});
afterEach(cleanup);

/** Synthetic browser fixtures; actual themed components with injected feature-owner evidence. */
async function captureLearningFixture(name: string, width: number) {
  const { darkTheme, lightTheme } = await import("@/styles/theme");
  const theme = fixture.dark ? darkTheme : lightTheme;
  document.body.style.backgroundColor = theme.colors.background;
  document.body.style.color = theme.colors.foreground;
  await document.fonts.ready;
  await new Promise<void>((resolve) =>
    requestAnimationFrame(() => requestAnimationFrame(() => resolve())),
  );
  await page.screenshot({
    path: `../../../../../../../output/v020-ecc-20261024/learning/${name}-browser-fixture-${width}.png`,
    fullPage: true,
  });
}

test("a copied canonical run ID records only the exact displayed publication and preserves the draft", async () => {
  fixture.compact = true;
  fixture.dark = true;
  await page.viewport(390, 1200);
  const model = openSkillEffectiveness("project");
  const execute = vi.fn<SkillEffectivenessPort["execute"]>(async () => ({
    type: "outcomes",
    outcomes: [],
  }));
  const port = { execute };
  model.configure({ port, active: true });
  render(
    <div style={PADDED_FIXTURE}>
      <SkillEffectivenessPanel
        model={model}
        versions={[]}
        currentSkill={comparisonPreviewFixture.baseline}
      />
    </div>,
  );
  await expect
    .element(page.getByRole("button", { name: "Record run evidence", exact: true }))
    .toBeDisabled();
  await page.getByRole("textbox", { name: "Run ID", exact: true }).fill("actual-canonical-run");
  act(() => {
    model.configure({ port: null, active: false });
    model.configure({ port, active: true });
  });
  await expect
    .element(page.getByRole("textbox", { name: "Run ID", exact: true }))
    .toHaveValue("actual-canonical-run");
  expect(execute).not.toHaveBeenCalled();
  await page.getByRole("button", { name: "Record run evidence", exact: true }).click();
  expect(execute).toHaveBeenCalledExactlyOnceWith({
    action: "record",
    runId: "actual-canonical-run",
    skill: comparisonPreviewFixture.baseline,
  });
});

for (const width of [1280, 390])
  test(`skill comparison inspects actual source profiles and bounds before explicit execution at ${width}`, async () => {
    fixture.compact = width < 700;
    fixture.dark = width < 700;
    await page.viewport(width, 1200);
    const model = openSkillEffectiveness("project");
    const execute = vi.fn<SkillEffectivenessPort["execute"]>(async (request) => {
      if (request.action === "previewComparison") return comparisonPreviewFixture;
      throw new Error("SKILL_EFFECTIVENESS_COMPARISON_UNAVAILABLE");
    });
    model.configure({ port: { execute }, active: true });
    model.setSources([
      {
        id: "selected-chat",
        label: "Project conversation",
        provider: "codex",
        model: "selected-model",
      },
    ]);
    model.selectBaseline(comparisonPreviewFixture.baseline);
    model.selectCandidate(comparisonPreviewFixture.candidate);
    const view = render(
      <div style={WIDE_FIXTURE}>
        <SkillEffectivenessPanel
          model={model}
          versions={[
            { skill: comparisonPreviewFixture.baseline, label: "Baseline publication" },
            { skill: comparisonPreviewFixture.candidate, label: "Candidate publication" },
          ]}
        />
      </div>,
    );
    await expect
      .element(page.getByRole("button", { name: "Preview version comparison", exact: true }))
      .toBeDisabled();
    await page
      .getByRole("button", {
        name: "Evaluation source conversation (Choose a project conversation)",
        exact: true,
      })
      .click();
    // The desktop picker is a listbox of options; the compact sheet lists buttons.
    const sourceChoice = page.getByRole(width < 700 ? "button" : "option", {
      name: "Project conversation · codex / selected-model",
      exact: true,
    });
    await expect.element(sourceChoice).toBeVisible();
    await sourceChoice.click();
    await page.getByRole("button", { name: "Preview version comparison", exact: true }).click();
    expect(execute).toHaveBeenCalledOnce();
    await expect.element(page.getByText("codex / selected-model", { exact: true })).toBeVisible();
    await expect
      .element(
        page.getByText(
          "Limits: 1500 model calls · 300 seconds. Cost limit: unavailable; provider charges may apply. Existing project experiment consent is enabled.",
          { exact: true },
        ),
      )
      .toBeVisible();
    await expect
      .element(
        page.getByText(
          `Profile digests: ${comparisonPreviewFixture.profiles.baselineDigest} / ${comparisonPreviewFixture.profiles.candidateDigest}`,
          { exact: true },
        ),
      )
      .toBeVisible();
    expect(view.container.scrollWidth).toBeLessThanOrEqual(width);
    await captureLearningFixture("skill-comparison-preview", width);
    await page.getByRole("button", { name: "Run reviewed comparison", exact: true }).click();
    expect(execute.mock.calls[1][0]).toMatchObject({
      action: "compare",
      evaluationAgentId: "selected-chat",
      expectedPreviewId: comparisonPreviewFixture.previewId,
    });
    act(() => model.selectCandidate(null));
    await expect
      .element(page.getByRole("button", { name: "Run reviewed comparison", exact: true }))
      .not.toBeInTheDocument();
  });

for (const width of [1280, 390])
  test(`engineering pack request and selected check stay unsent at ${width}`, async () => {
    fixture.compact = width < 700;
    fixture.dark = width < 700;
    await page.viewport(width, 900);
    const model = openAutomationRecipes();
    model.select("fix-bug");
    model.setChecks([
      {
        id: "affected-check",
        label: "Affected feature verification",
        owner: "project-review",
        definitionRevision: "definition-v1",
        availability: "available",
      },
    ]);
    const onUse = vi.fn(async (_selection: { text: string; files: unknown[] }) => undefined);
    const view = render(
      <div style={WIDE_FIXTURE}>
        <AutomationRecipesPanel
          model={model}
          active
          applying={false}
          evidence={null}
          onUse={onUse}
          onOpenAgentSoftware={noNavigation}
          onOpenTools={noNavigation}
          onOpenSkills={noNavigation}
          onOpenPlugins={noNavigation}
        />
      </div>,
    );
    await page
      .getByRole("textbox", { name: "Recipe request", exact: true })
      .fill("Reproduce the current bug and report actual evidence.");
    await page
      .getByRole("button", { name: "Select check Affected feature verification", exact: true })
      .click();
    expect(onUse).not.toHaveBeenCalled();
    act(() => {
      model.select("prepare-release");
      model.select("fix-bug");
    });
    await expect
      .element(page.getByRole("textbox", { name: "Recipe request", exact: true }))
      .toHaveValue("Reproduce the current bug and report actual evidence.");
    expect(model.getState().selectedChecks["fix-bug"]).toContain("affected-check");
    await captureLearningFixture("engineering-pack-check-draft", width);
    await page.getByRole("button", { name: "Add recipe to request", exact: true }).click();
    expect(onUse).toHaveBeenCalledOnce();
    expect(onUse.mock.calls[0][0]).toMatchObject({
      files: [],
      text: expect.stringContaining("definition-v1"),
    });
    expect(view.container.scrollWidth).toBeLessThanOrEqual(width);
  });

test("retained selected lesson evidence stays visible with empty candidates after hide and port changes", async () => {
  fixture.compact = true;
  fixture.dark = true;
  await page.viewport(390, 1200);
  const reference = {
    id: "selected-correction",
    projectId: "project",
    conversationId: "original-chat",
    provider: "provider",
    messageId: "original-message",
    revision: "a".repeat(64),
    sourceRevision: "s1",
    resultRevision: null,
    kind: "user-correction" as const,
  };
  const execute = vi.fn<ProjectLessonsPort["execute"]>(async (request) => {
    if (request.action === "list") return { type: "lessons", lessons: [], memoryEnabled: true };
    throw new Error("PROJECT_LESSONS_EVIDENCE_CHANGED");
  });
  const model = openProjectLessons("scope", "project");
  model.configure({ scopeKey: "scope", port: { execute }, active: true });
  await model.load();
  const onUse = vi.fn();
  const view = render(
    <div style={PADDED_FIXTURE}>
      <ProjectLessonsPanel
        model={model}
        evidence={[{ reference, label: "Original correction" }]}
        onUse={onUse}
      />
    </div>,
  );
  await page
    .getByRole("textbox", { name: "Lesson title", exact: true })
    .fill("Retained lesson draft");
  await page
    .getByRole("textbox", { name: "Correction to remember", exact: true })
    .fill("Keep the exact selected source visible.");
  await page
    .getByRole("textbox", { name: "Applies when", exact: true })
    .fill("Reviewing project lessons");
  await page
    .getByRole("button", { name: "Select evidence Original correction", exact: true })
    .click();
  act(() => model.configure({ scopeKey: "scope", port: null, active: false }));
  view.rerender(
    <div hidden>
      <ProjectLessonsPanel model={model} evidence={[]} onUse={onUse} />
    </div>,
  );
  expect(model.getState().evidence).toEqual([reference]);
  await act(async () => {
    model.configure({ scopeKey: "scope", port: { execute }, active: true });
    await model.load();
  });
  view.rerender(
    <div style={PADDED_FIXTURE}>
      <ProjectLessonsPanel model={model} evidence={[]} onUse={onUse} />
    </div>,
  );
  await expect
    .element(
      page.getByText(`user-correction · selected-correction · Revision: ${reference.revision}`, {
        exact: true,
      }),
    )
    .toBeVisible();
  await expect
    .element(page.getByText("Conversation: original-chat · provider", { exact: true }))
    .toBeVisible();
  await expect
    .element(page.getByRole("textbox", { name: "Lesson title", exact: true }))
    .toHaveValue("Retained lesson draft");
  await expect
    .element(page.getByRole("button", { name: "Propose lesson", exact: true }))
    .toBeEnabled();
  expect(view.container.scrollWidth).toBeLessThanOrEqual(390);
  await captureLearningFixture("retained-lesson-evidence", 390);
  await page.getByRole("button", { name: "Propose lesson", exact: true }).click();
  await expect
    .element(page.getByText("PROJECT_LESSONS_EVIDENCE_CHANGED", { exact: true }))
    .toBeVisible();
  expect(execute.mock.calls.find(([request]) => request.action === "propose")?.[0]).toMatchObject({
    evidence: [reference],
  });
  await page
    .getByRole("button", {
      name: `Remove evidence user-correction selected-correction at ${reference.revision}`,
      exact: true,
    })
    .click();
  expect(model.getState().evidence).toEqual([]);
  await expect
    .element(page.getByRole("button", { name: "Propose lesson", exact: true }))
    .toBeDisabled();
  await expect
    .element(
      page.getByText(`user-correction · selected-correction · Revision: ${reference.revision}`, {
        exact: true,
      }),
    )
    .not.toBeInTheDocument();
  expect(onUse).not.toHaveBeenCalled();
});

for (const width of [1280, 390])
  test(`lesson evidence is explicitly selected, reviewed and recalled; static summary redacts details at ${width}`, async () => {
    fixture.compact = width < 700;
    fixture.dark = width < 700;
    await page.viewport(width, 1200);
    const evidence = {
      id: "correction",
      projectId: "project",
      conversationId: "chat",
      provider: "provider",
      messageId: "message",
      revision: "r1",
      sourceRevision: "s1",
      resultRevision: null,
      kind: "user-correction" as const,
    };
    const lessons: ProjectLesson[] = [];
    const execute = vi.fn<ProjectLessonsPort["execute"]>(async (request) => {
      if (request.action === "list") return { type: "lessons", lessons: [], memoryEnabled: true };
      if (request.action === "propose") {
        const lesson: ProjectLesson = {
          id: "lesson",
          projectId: "project",
          revision: 1,
          title: request.title,
          text: request.text,
          applicability: request.applicability,
          evidence: request.evidence,
          status: "proposed",
          createdAt: "2026-10-24T00:00:00.000Z",
          reviewedAt: null,
          decisionId: null,
          decisionRevision: null,
          conflicts: [],
          supersedes: null,
          supersededBy: null,
        };
        lessons.push(lesson);
        return { type: "proposed", lesson, suggestedDecisionId: null };
      }
      if (request.action === "review")
        return {
          type: "reviewed",
          lesson: {
            ...lessons[0],
            status: "reviewed",
            revision: 2,
            decisionId: "decision",
            decisionRevision: "d1",
          },
        };
      if (request.action === "recall")
        return { type: "recall", lessons, text: "Reviewed lesson reference" };
      throw new Error("PROJECT_LESSONS_UNAVAILABLE");
    });
    const model = openProjectLessons("scope", "project");
    model.configure({ scopeKey: "scope", port: { execute }, active: true });
    await model.load();
    const onUse = vi.fn();
    const inspect = vi.fn<ConfigurationPreflightPort["inspect"]>(async () => ({
      version: 1,
      status: "incomplete",
      diagnostic: "CONFIGURATION_PREFLIGHT_INCOMPLETE",
      binding: "a".repeat(64),
      sourceDigest: "b".repeat(64),
      findings: [
        { code: "KNOWN_SECRET", severity: "risk", file: 0 },
        { code: "SCAN_INCOMPLETE", severity: "review", file: null },
      ],
      filesScanned: 1,
      bytesScanned: 40,
      staticOnly: true,
      executionAuthorized: false,
    }));
    const preflightPort = createPreflightPort(inspect);
    const evidenceOptions = [{ reference: evidence, label: "Selected correction" }];
    render(
      <div style={PADDED_FIXTURE}>
        <ProjectLessonsPanel model={model} evidence={evidenceOptions} onUse={onUse} />
        <ConfigurationPreflightReview port={preflightPort} snapshot={STATIC_CONFIGURATION} />
      </div>,
    );
    await page
      .getByRole("textbox", { name: "Lesson title", exact: true })
      .fill("Use the authorized gateway");
    await page
      .getByRole("textbox", { name: "Correction to remember", exact: true })
      .fill("Keep source reads inside the approved project.");
    await page
      .getByRole("textbox", { name: "Applies when", exact: true })
      .fill("Reading project files");
    await expect
      .element(page.getByRole("button", { name: "Propose lesson", exact: true }))
      .toBeDisabled();
    await page
      .getByRole("button", { name: "Select evidence Selected correction", exact: true })
      .click();
    await page.getByRole("button", { name: "Propose lesson", exact: true }).click();
    expect(execute.mock.calls.filter(([request]) => request.action === "review")).toHaveLength(0);
    await page.getByRole("button", { name: "Save reviewed decision", exact: true }).click();
    await page.getByRole("button", { name: "Select for request", exact: true }).click();
    expect(onUse).not.toHaveBeenCalled();
    await page
      .getByRole("button", { name: "Add selected lessons to request", exact: true })
      .click();
    expect(onUse).toHaveBeenCalledWith("Reviewed lesson reference");
    await page.getByRole("button", { name: "Check configuration risks", exact: true }).click();
    await expect
      .element(
        page.getByText("risk: Known credential pattern (value redacted) · selected file 1", {
          exact: true,
        }),
      )
      .toBeVisible();
    expect(document.body.textContent).not.toContain("private-value");
    await captureLearningFixture("reviewed-lesson-redacted-preflight", width);
  });
