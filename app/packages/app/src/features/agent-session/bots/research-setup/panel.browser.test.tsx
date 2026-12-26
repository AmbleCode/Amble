import React, { act } from "react";
import { createRegistriesRoot } from "@/core-actions/testing";
import { expect, test, vi } from "vitest";
import { page } from "vitest/browser";
import type {
  BotResearchRequest,
  BotResearchResult,
  BotResearchStatus,
} from "@getpaseo/protocol/bot-research";
import { RetainedPanelActivity } from "@/components/retained-panel";
import { BotsResearchSetup, type BotsResearchSetupPorts } from "./index";
vi.mock("react-i18next", () => ({
  initReactI18next: { type: "3rdParty", init: () => undefined },
  useTranslation: () => ({ t: (text: string) => text }),
}));
vi.mock("react-native-unistyles", async () => {
  const { lightTheme } = await import("@/styles/theme");
  return {
    useUnistyles: () => ({ theme: lightTheme, rt: {} }),
    UnistylesRuntime: { themeName: "light", setTheme: () => undefined },
    StyleSheet: {
      create: (
        styles: Record<string, unknown> | ((theme: typeof lightTheme) => Record<string, unknown>),
      ) => (typeof styles === "function" ? styles(lightTheme) : styles),
    },
    withUnistyles: (
      Component: React.ElementType,
      mapping?: (theme: typeof lightTheme, rt?: object) => object,
    ) =>
      function Themed({
        uniProps,
        ...props
      }: {
        uniProps?: (theme: typeof lightTheme, rt?: object) => object;
      }) {
        return React.createElement(Component, {
          ...props,
          ...mapping?.(lightTheme, { breakpoint: "md" }),
          ...uniProps?.(lightTheme, { breakpoint: "md" }),
        });
      },
  };
});
const target = { serverId: "host", agentId: "agent", dotId: "dot", workspaceId: "workspace" };
const localTarget = { ...target, draftId: "device-only-draft" };
const runId = "11111111-1111-4111-8111-111111111111";
const status: BotResearchStatus = {
  type: "status",
  target,
  stamp: {
    bindingRevision: 1,
    pageBindingRevision: 2,
    knowledgeGeneration: 0,
    configurationRevision: "config",
  },
  researchAllowed: true,
  memoryAllowed: false,
  models: [{ provider: "claude", model: "independent", label: "Independent research model" }],
  searchServers: [{ name: "Parallel saved service" }],
};
const completed: Extract<BotResearchResult, { type: "completed" }> = {
  type: "completed",
  runId,
  provider: "claude",
  model: "independent",
  capture: {
    id: "capture",
    requestId: runId,
    digest: "a".repeat(64),
    origin: {
      agentId: "agent",
      dotId: "dot",
      bindingRevision: 1,
      pageBindingRevision: 2,
      enrollmentId: "enroll",
      createdAt: 0,
      method: "explicit-save",
    },
    archived: false,
    learningEligible: false,
    draft: {
      title: "Actual research",
      query: "Question",
      brief: "Actual grounded result [1].",
      status: "partial",
      sources: [
        {
          title: "Real public source",
          url: "https://example.org/source",
          excerpt: "Actual source excerpt",
        },
      ],
      limitations: ["Some extraction was incomplete."],
      errorCode: null,
    },
  },
};
function fixturePorts(
  request: BotsResearchSetupPorts["request"],
  manageSearchService: BotsResearchSetupPorts["manageSearchService"] = () => {},
): BotsResearchSetupPorts {
  return { supports: () => true, request, createId: () => runId, manageSearchService };
}
async function chooseSetup() {
  await page.getByRole("button", { name: "Refresh research setup", exact: true }).click();
  await page.getByTestId("bot-research-model").click();
  await page
    .getByRole("option", { name: "Independent research model", exact: true })
    .or(page.getByRole("button", { name: "Independent research model", exact: true }))
    .click();
  await page.getByTestId("bot-research-server").click();
  await page
    .getByRole("option", { name: "Parallel saved service", exact: true })
    .or(page.getByRole("button", { name: "Parallel saved service", exact: true }))
    .click();
  await page.getByRole("textbox", { name: "Research question", exact: true }).fill("Question");
  await page
    .getByRole("textbox", { name: "Research topic queries", exact: true })
    .fill("topic facts\nsource evidence");
}
test.each([1440, 390])(
  "explicit independent model/search setup and grounded evidence at %ipx",
  async (width) => {
    await page.viewport(width, 1050);
    const container = document.createElement("div");
    document.body.append(container);
    const root = createRegistriesRoot(container);
    const captured = vi.fn();
    const manage = vi.fn();
    const request = vi.fn(
      async (_server: string, input: BotResearchRequest): Promise<BotResearchResult> =>
        input.action === "status" ? status : completed,
    );
    const ports = fixturePorts(request, manage);
    try {
      await act(async () =>
        root.render(<BotsResearchSetup target={localTarget} ports={ports} onCaptured={captured} />),
      );
      expect(request).not.toHaveBeenCalled();
      await page.getByRole("button", { name: "Manage search service", exact: true }).click();
      expect(manage).toHaveBeenCalledWith(target);
      await chooseSetup();
      expect(request).toHaveBeenCalledTimes(1);
      await page.getByRole("button", { name: "Run research", exact: true }).click();
      expect(request).toHaveBeenLastCalledWith(
        "host",
        expect.objectContaining({
          ...target,
          action: "run",
          runId,
          provider: "claude",
          model: "independent",
          searchServer: "Parallel saved service",
          stamp: status.stamp,
          input: {
            topic: "Question",
            queries: ["topic facts", "source evidence"],
            urls: [],
            includeMemories: false,
          },
        }),
      );
      await expect
        .element(page.getByText("Actual grounded result [1].", { exact: true }))
        .toBeVisible();
      await expect
        .element(page.getByRole("button", { name: "[1] Real public source", exact: true }))
        .toBeVisible();
      await expect
        .element(page.getByText("Some extraction was incomplete.", { exact: true }))
        .toBeVisible();
      expect(captured).toHaveBeenCalledOnce();
      expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(width);
      await page.screenshot({
        path: `../../../../../../../../output/bot-parity-team-20261019/computer/research-${width}.png`,
        save: true,
      });
    } finally {
      await act(async () => root.unmount());
      container.remove();
    }
  },
);
test("hidden retained research cancels exact run, ignores late reply and preserves question on return", async () => {
  const container = document.createElement("div");
  document.body.append(container);
  const root = createRegistriesRoot(container);
  let resolve!: (result: BotResearchResult) => void;
  const held = new Promise<BotResearchResult>((done) => {
    resolve = done;
  });
  const captured = vi.fn();
  const request = vi.fn(
    async (_server: string, input: BotResearchRequest): Promise<BotResearchResult> => {
      if (input.action === "status") return status;
      if (input.action === "cancel") return { type: "cancelled", runId };
      return held;
    },
  );
  const ports = fixturePorts(request);
  const render = (active: boolean) => (
    <RetainedPanelActivity active={active}>
      <BotsResearchSetup target={localTarget} ports={ports} onCaptured={captured} />
    </RetainedPanelActivity>
  );
  try {
    await act(async () => root.render(render(true)));
    await chooseSetup();
    await page.getByRole("button", { name: "Run research", exact: true }).click();
    await act(async () => root.render(render(false)));
    expect(request).toHaveBeenLastCalledWith("host", { ...target, action: "cancel", runId });
    await act(async () => resolve(completed));
    await act(async () => root.render(render(true)));
    await expect
      .element(page.getByRole("textbox", { name: "Research question", exact: true }))
      .toHaveValue("Question");
    expect(captured).not.toHaveBeenCalled();
    expect(container.textContent).not.toContain("Actual grounded result");
  } finally {
    await act(async () => root.unmount());
    container.remove();
  }
});
