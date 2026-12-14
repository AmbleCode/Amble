import React, { act, useState } from "react";
import { createRoot } from "react-dom/client";
import { expect, test, vi } from "vitest";
import { page } from "vitest/browser";
import type {
  BotKnowledgePolicy,
  BotKnowledgeRequest,
  BotKnowledgeResult,
  BotKnowledgeSnapshot,
} from "@getpaseo/protocol/bot-knowledge";
import { BotsKnowledgePanel } from "./panel";
import { emptyDotsData } from "../model";
import { BotsLearningSetup, BOT_DISTILLATION_TASK } from "./learning";
import type {
  BotLearningConfiguration,
  BotLearningRequest,
  BotLearningResult,
} from "@getpaseo/protocol/bot-learning";

const appearance = vi.hoisted(() => ({ mode: "light" }));

// The learning and publication cards read the host runtime only through these two hooks; the
// real module drags in the router and native sharing, which have no browser build.
vi.mock("@/runtime/host-runtime", () => ({
  useHostRuntimeClient: () => null,
  useHostRuntimeIsConnected: () => false,
}));

vi.mock("react-native-unistyles", async () => {
  const { darkTheme, lightTheme } = await import("@/styles/theme");
  const current = () => (appearance.mode === "dark" ? darkTheme : lightTheme);
  type Palette = ReturnType<typeof current>;
  return {
    useUnistyles: () => ({ theme: current(), rt: {} }),
    UnistylesRuntime: { themeName: "light", setTheme: () => undefined },
    StyleSheet: {
      create: (styles: Record<string, unknown> | ((theme: Palette) => Record<string, unknown>)) =>
        new Proxy(
          {},
          {
            get: (_target, key: string) =>
              typeof styles === "function" ? styles(current())[key] : styles[key],
          },
        ),
    },
    withUnistyles: (
      Component: React.ElementType,
      mapping?: (theme: Palette, rt?: object) => object,
    ) =>
      function Themed({
        uniProps,
        ...props
      }: {
        uniProps?: (theme: Palette, rt?: object) => object;
      }) {
        return React.createElement(Component, {
          ...props,
          ...mapping?.(current(), { breakpoint: "md" }),
          ...uniProps?.(current(), { breakpoint: "md" }),
        });
      },
  };
});

test("Bots retains exact-target drafts and uncertain payloads across picker changes and offline recovery", async () => {
  appearance.mode = "light";
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  await page.viewport(1440, 1000);
  let online = true;
  const dot = { id: "dot", name: "Specialist", instructions: "", spaceId: null };
  const chatA = {
    draftId: "draft-a",
    dotId: "dot",
    pageId: null,
    title: "Conversation A",
    createdAt: 1,
    serverId: "computer-a",
    workspaceId: "workspace-a",
    agentId: "agent-a",
  };
  const chatB = {
    ...chatA,
    draftId: "draft-b",
    title: "Conversation B",
    serverId: "computer-b",
    workspaceId: "workspace-b",
    agentId: "agent-b",
  };
  const data = { ...emptyDotsData(), dots: [dot], chats: [chatA, chatB] };
  const request = vi.fn(
    async (_server: string, input: BotKnowledgeRequest): Promise<BotKnowledgeResult> => {
      if (input.action === "snapshot")
        return {
          type: "snapshot",
          snapshot: {
            generation: 0,
            binding: {
              agentId: input.agentId,
              dotId: "dot",
              revision: 1,
              pageBindingRevision: 1,
              policy: { research: true, memory: true, learning: false, skillDelivery: false },
              enrollment: {
                id: `enrollment-${input.agentId}`,
                enabled: false,
                createdAt: 1,
                epoch: null,
                sequence: null,
              },
            },
            latestCapture: null,
            archive: [],
            memories: [],
            proposals: [],
          },
        };
      throw new Error("BOT_KNOWLEDGE_UNAVAILABLE");
    },
  );
  const prepareResearch = vi.fn(async () => undefined);
  let id = 0;
  const container = document.createElement("div");
  document.body.append(container);
  const root = createRoot(container);
  function Fixture() {
    const [panelProps] = useState<React.ComponentProps<typeof BotsKnowledgePanel>>(() => ({
      data,
      dot,
      chat: chatA,
      ports: {
        computerName: (serverId) => serverId,
        request,
        supports: () => online,
        createId: () => `retained-${++id}`,
        confirm: async () => true,
        prepareResearch,
      },
    }));
    return <BotsKnowledgePanel {...panelProps} />;
  }
  const render = () => root.render(<Fixture />);
  const click = (name: string) => page.getByRole("button", { name, exact: true }).click();
  try {
    await act(async () => render());
    await page
      .getByRole("textbox", { name: "Research question", exact: true })
      .fill("Question belonging to A");
    await click("Memories");
    const tab = page.getByRole("button", { name: "Memories", exact: true }).element();
    const label = tab.firstElementChild!;
    const center = (element: Element) => {
      const rect = element.getBoundingClientRect();
      return (rect.left + rect.right) / 2;
    };
    expect(Math.abs(center(tab) - center(label))).toBeLessThanOrEqual(1);
    await click("Add memory");
    await page.getByRole("textbox", { name: "Memory title", exact: true }).fill("Memory A");
    await page
      .getByRole("textbox", { name: "Memory text", exact: true })
      .fill("Original uncertain memory A");
    await click("Add memory");
    await expect
      .element(page.getByRole("button", { name: "Retry exact request", exact: true }))
      .toBeVisible();
    const original = structuredClone(
      request.mock.calls.find(([, input]) => input.action === "save_memory")![1],
    );
    await click("Conversation (Conversation A)");
    await click("Conversation B · computer-b");
    await page
      .getByRole("textbox", { name: "Research question", exact: true })
      .fill("Question belonging to B");
    await click("Prepare research task");
    expect(prepareResearch).toHaveBeenCalledWith(
      {
        serverId: "computer-b",
        workspaceId: "workspace-b",
        agentId: "agent-b",
        draftId: "draft-b",
        dotId: "dot",
      },
      dot,
      expect.stringContaining("Question belonging to B"),
    );
    await click("Conversation (Conversation B)");
    await click("Conversation A · computer-a");
    await expect
      .element(page.getByRole("textbox", { name: "Memory title", exact: true }))
      .toHaveValue("Memory A");
    online = false;
    await act(async () => render());
    await expect
      .element(page.getByRole("button", { name: "Retry exact request", exact: true }))
      .toBeDisabled();
    await page
      .getByRole("textbox", { name: "Memory text", exact: true })
      .fill("Keep my edited offline draft A");
    const bReads = request.mock.calls.filter(
      ([, input]) => input.action === "snapshot" && input.agentId === "agent-b",
    ).length;
    online = true;
    await act(async () => render());
    expect(request.mock.calls.filter(([, input]) => input.action === "save_memory")).toHaveLength(
      1,
    );
    await click("Retry exact request");
    expect(
      request.mock.calls
        .filter(([, input]) => input.action === "save_memory")
        .map(([, input]) => input),
    ).toEqual([original, original]);
    await expect
      .element(page.getByRole("textbox", { name: "Memory text", exact: true }))
      .toHaveValue("Keep my edited offline draft A");
    await click("Research");
    await expect
      .element(page.getByRole("textbox", { name: "Research question", exact: true }))
      .toHaveValue("Question belonging to A");
    expect(
      request.mock.calls.filter(
        ([, input]) => input.action === "snapshot" && input.agentId === "agent-b",
      ),
    ).toHaveLength(bReads);
  } finally {
    await act(async () => root.unmount());
    container.remove();
    vi.unstubAllGlobals();
  }
});
vi.mock("react-i18next", async (importOriginal) => ({
  ...(await importOriginal<typeof import("react-i18next")>()),
  useTranslation: () => ({
    t: (key: string, options?: { defaultValue?: string }) => options?.defaultValue ?? key,
  }),
}));

test.each([
  [1440, "light"],
  [390, "dark"],
] as const)(
  "Bots separate learning setup uses canonical agents/schedules and preserves drafts at %ipx in %s",
  async (width, mode) => {
    appearance.mode = mode;
    vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
    await page.viewport(width, 1100);
    const target = {
      serverId: "computer",
      workspaceId: "workspace",
      agentId: "source",
      draftId: "draft",
      dotId: "dot",
    };
    let configuration: BotLearningConfiguration = {
      dotId: "dot",
      revision: 0,
      learningAgentId: null,
      model: null,
      scheduleId: null,
    };
    const request = vi.fn(
      async (_server: string, input: BotLearningRequest): Promise<BotLearningResult> => {
        if (input.action === "status")
          return {
            type: "status",
            configuration,
            skills: [],
            schedule: configuration.scheduleId
              ? { id: "schedule", enabled: false, nextRunAt: null }
              : null,
          };
        if (input.action === "configure") {
          configuration = {
            dotId: "dot",
            revision: 1,
            learningAgentId: input.learningAgentId,
            model: input.model,
            scheduleId: input.scheduleId,
          };
          return { type: "configuration", configuration };
        }
        throw Error("unexpected request");
      },
    );
    const prepareAgent = vi.fn(async () => undefined);
    const reviewSchedule = vi.fn(async () => undefined);
    const notify = vi.fn();
    const ports = {
      request,
      supports: () => true,
      listAgents: async () => [
        {
          id: "learner",
          label: "Independent learner",
          model: { provider: "mock", model: "learning-model" },
        },
      ],
      listSchedules: async () => [{ id: "schedule", label: "Weekly learning review" }],
      prepareAgent,
      reviewSchedule,
    };
    const container = document.createElement("div");
    document.body.append(container);
    const root = createRoot(container);
    function Fixture({ active }: { active: boolean }) {
      const [props] = useState(() => ({ target, ports, confirm: async () => true, notify }));
      return <BotsLearningSetup {...props} active={active} />;
    }
    const render = (active: boolean) => root.render(<Fixture active={active} />);
    const click = (name: string) => page.getByRole("button", { name, exact: true }).click();
    try {
      await act(async () => render(true));
      await click("Prepare learning conversation");
      expect(prepareAgent).toHaveBeenCalledWith(target, BOT_DISTILLATION_TASK);
      expect(request.mock.calls.some(([, input]) => input.action === "configure")).toBe(false);
      await click("Learning conversation (No learning agent)");
      await click("Independent learner");
      await expect
        .element(page.getByText("Learning model: mock / learning-model", { exact: true }))
        .toBeVisible();
      await click("Learning schedule (No schedule)");
      await click("Weekly learning review");
      await act(async () => render(false));
      await act(async () => render(true));
      await expect
        .element(
          page.getByRole("button", {
            name: "Learning conversation (Independent learner)",
            exact: true,
          }),
        )
        .toBeVisible();
      await expect
        .element(
          page.getByRole("button", {
            name: "Learning schedule (Weekly learning review)",
            exact: true,
          }),
        )
        .toBeVisible();
      await click("Review learning schedule");
      expect(reviewSchedule).toHaveBeenCalledWith(target, "learner", BOT_DISTILLATION_TASK);
      await click("Save learning setup");
      await expect
        .poll(() => request.mock.calls.filter(([, input]) => input.action === "configure").length)
        .toBe(1);
      expect(request.mock.calls.find(([, input]) => input.action === "configure")?.[1]).toEqual({
        action: "configure",
        agentId: "source",
        expectedRevision: 0,
        learningAgentId: "learner",
        model: { provider: "mock", model: "learning-model" },
        scheduleId: "schedule",
      });
      await expect
        .element(page.getByText("Schedule paused · No next run", { exact: true }))
        .toBeVisible();
    } finally {
      await act(async () => root.unmount());
      container.remove();
      vi.unstubAllGlobals();
    }
  },
);

test.each([
  [1440, "light"],
  [390, "dark"],
  [320, "dark"],
] as const)(
  "Bots knowledge uses reviewed host records and retains drafts at %ipx in %s",
  async (width, mode) => {
    appearance.mode = mode;
    vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
    await page.viewport(width, 1000);
    const origin = {
      agentId: "agent",
      dotId: "dot",
      bindingRevision: 1,
      pageBindingRevision: 1,
      enrollmentId: "enrollment",
      createdAt: 100,
      method: "agent-reported" as const,
    };
    const state: BotKnowledgeSnapshot = {
      generation: 0,
      binding: {
        agentId: "agent",
        dotId: "dot",
        revision: 1,
        pageBindingRevision: 1,
        policy: { research: true, memory: true, learning: true, skillDelivery: false },
        enrollment: {
          id: "enrollment",
          enabled: true,
          createdAt: 100,
          epoch: "epoch",
          sequence: 0,
        },
      },
      latestCapture: {
        id: "capture",
        requestId: "capture-request",
        digest: "a".repeat(64),
        origin,
        archived: false,
        learningEligible: true,
        draft: {
          title: "Documented comparison with a deliberately long title",
          query: "Compare documented behavior",
          brief: "A bounded research brief with uncertainty retained.",
          status: "partial",
          sources: [
            {
              title: "Original documentation",
              url: "https://example.com/documentation",
              excerpt: "The actual source excerpt is retained.",
            },
          ],
          limitations: ["A second source was unavailable."],
          errorCode: "SOURCE_FAILED",
        },
      },
      archive: [],
      memories: [],
      proposals: [
        {
          id: "proposal",
          requestId: "proposal-request",
          digest: "b".repeat(64),
          origin,
          kind: "memory",
          title: "Prefer documented behavior",
          content: "Review original sources before changing a decision.",
          captureIds: ["capture"],
          decision: "pending",
          decidedAt: null,
          memoryId: null,
          appliedSkill: null,
        },
        {
          id: "skill-proposal",
          requestId: "skill-proposal-request",
          digest: "c".repeat(64),
          origin,
          kind: "skill",
          title: "Reviewed project skill",
          content:
            "---\nname: reviewed-project-skill\ndescription: Preserve reviewed sources\n---\nUse reviewed original evidence.",
          captureIds: ["capture"],
          decision: "approved",
          decidedAt: 150,
          memoryId: null,
          appliedSkill: null,
        },
      ],
    };
    const request = vi.fn(
      async (_serverId: string, input: BotKnowledgeRequest): Promise<BotKnowledgeResult> => {
        if (input.action === "snapshot")
          return { type: "snapshot", snapshot: structuredClone(state) };
        if (input.action === "read_capture")
          return { type: "capture", capture: structuredClone(state.latestCapture!) };
        if (input.action === "decide_proposal") {
          expect(input.expectedDigest).toBe("b".repeat(64));
          state.proposals[0].decision = input.decision === "approve" ? "approved" : "declined";
          state.proposals[0].decidedAt = 200;
          if (input.decision === "approve")
            state.memories.push({
              id: "saved-memory",
              title: state.proposals[0].title,
              text: state.proposals[0].content,
              revision: 1,
              enabled: true,
              deleted: false,
              origin,
              updatedAt: 200,
            });
          return { type: "proposal", proposal: structuredClone(state.proposals[0]) };
        }
        if (input.action === "recall_memories")
          return { type: "context", text: "Explicit reviewed memory context" };
        throw new Error("BOT_KNOWLEDGE_UNAVAILABLE");
      },
    );
    const prepareResearch = vi.fn(async () => undefined);
    const addContext = vi.fn(async () => undefined);
    const confirm = vi.fn(async () => true);
    const reviewProjectMemory = vi.fn(async () => undefined);
    const prepareNewSkill = vi.fn(async () => undefined);
    const dot = {
      id: "dot",
      name: "Research specialist with a long descriptive name",
      instructions: "",
      spaceId: "space",
    };
    const chat = {
      draftId: "draft",
      dotId: "dot",
      pageId: null,
      title: "Current research conversation",
      createdAt: 1,
      serverId: "computer",
      workspaceId: "workspace",
      agentId: "agent",
    };
    const data = {
      ...emptyDotsData(),
      spaces: [{ id: "space", name: "Explicitly linked Space", description: "" }],
      dots: [dot],
      chats: [chat],
    };
    const container = document.createElement("div");
    container.style.minHeight = "100vh";
    document.body.append(container);
    const root = createRoot(container);
    let next = 0;
    const click = async (name: string) => {
      await page.getByRole("button", { name, exact: true }).click();
    };
    function Fixture() {
      const [panelProps] = useState<React.ComponentProps<typeof BotsKnowledgePanel>>(() => ({
        data,
        dot,
        chat,
        ports: {
          request,
          supports: () => true,
          createId: () => `id-${++next}`,
          confirm,
          prepareResearch,
          addContext,
          reviewProjectMemory,
          prepareNewSkill,
        },
      }));
      return <BotsKnowledgePanel {...panelProps} />;
    }
    try {
      await act(async () => root.render(<Fixture />));
      await expect
        .element(
          page.getByText("A bounded research brief with uncertainty retained.", { exact: true }),
        )
        .toBeVisible();
      expect(prepareResearch).not.toHaveBeenCalled();
      expect(addContext).not.toHaveBeenCalled();
      expect(container.textContent).toContain("The actual source excerpt is retained.");
      expect(container.textContent).toContain("A source could not be read.");
      await page
        .getByRole("textbox", { name: "Research question", exact: true })
        .fill("Keep this unsent research draft.");
      await page.getByRole("button", { name: "Memories", exact: true }).click();
      await page.getByRole("button", { name: "Add memory", exact: true }).click();
      await page
        .getByRole("textbox", { name: "Memory title", exact: true })
        .fill("Keep this memory draft");
      await page.getByRole("button", { name: "Research", exact: true }).click();
      await expect
        .element(page.getByRole("textbox", { name: "Research question", exact: true }))
        .toHaveValue("Keep this unsent research draft.");
      await click("Prepare research task");
      expect(prepareResearch).toHaveBeenCalledWith(
        {
          serverId: "computer",
          workspaceId: "workspace",
          agentId: "agent",
          draftId: "draft",
          dotId: "dot",
        },
        dot,
        expect.stringContaining("Keep this unsent research draft."),
      );
      await page.getByRole("button", { name: "Learning", exact: true }).click();
      await expect.element(page.getByTestId("learning-status")).toHaveTextContent(/Enrolled/);
      await expect
        .element(page.getByTestId("learning-status"))
        .toHaveTextContent(/Waiting for your review: 1/);
      const reviewText = container.textContent ?? "";
      expect(reviewText.indexOf("Waiting for your review")).toBeGreaterThan(-1);
      expect(reviewText.indexOf("Waiting for your review")).toBeLessThan(
        reviewText.indexOf("History"),
      );
      expect(reviewText.indexOf("Prefer documented behavior")).toBeLessThan(
        reviewText.indexOf("Reviewed project skill"),
      );
      await page
        .getByRole("button", { name: "Review: Prefer documented behavior", exact: true })
        .click();
      await page
        .getByRole("button", { name: /^Review evidence/ })
        .first()
        .click();
      await expect
        .element(page.getByText("The actual source excerpt is retained.", { exact: false }).last())
        .toBeVisible();
      await page.getByRole("button", { name: /^Approve: Prefer documented behavior/ }).click();
      expect(confirm).toHaveBeenCalled();
      await page
        .getByRole("button", { name: "Details: Reviewed project skill", exact: true })
        .click();
      expect(request).toHaveBeenCalledWith(
        "computer",
        expect.objectContaining({
          action: "decide_proposal",
          expectedDigest: "b".repeat(64),
          decision: "approve",
        }),
      );
      await expect
        .element(page.getByRole("button", { name: "Review new project skill", exact: true }))
        .toBeDisabled();
      expect(prepareNewSkill).not.toHaveBeenCalled();
      state.binding!.policy.skillDelivery = true;
      await click("Refresh records");
      await click("Review new project skill");
      expect(prepareNewSkill).toHaveBeenCalledWith(
        {
          serverId: "computer",
          workspaceId: "workspace",
          agentId: "agent",
          draftId: "draft",
          dotId: "dot",
        },
        expect.objectContaining({
          id: "skill-proposal",
          digest: "c".repeat(64),
          content: state.proposals[1].content,
        }),
      );
      expect(request.mock.calls.some(([, input]) => input.action === "apply_skill")).toBe(false);
      await page.screenshot({
        path: `../../../../../../../../output/bot-knowledge-20261018/learning-${width}-${mode}.png`,
        element: container,
      });
      await page.getByRole("button", { name: "Memories", exact: true }).click();
      await expect
        .element(page.getByRole("textbox", { name: "Memory title", exact: true }))
        .toHaveValue("Keep this memory draft");
      await page.getByRole("button", { name: /^More: / }).click();
      await page.getByRole("button", { name: /^Add to request/ }).click();
      expect(addContext).toHaveBeenCalledWith(
        {
          serverId: "computer",
          workspaceId: "workspace",
          agentId: "agent",
          draftId: "draft",
          dotId: "dot",
        },
        "Explicit reviewed memory context",
      );
      await page.getByRole("button", { name: /^Review in project brief/ }).click();
      expect(reviewProjectMemory).toHaveBeenCalledWith(
        {
          serverId: "computer",
          workspaceId: "workspace",
          agentId: "agent",
          draftId: "draft",
          dotId: "dot",
        },
        expect.objectContaining({
          id: "saved-memory",
          revision: 1,
          text: "Review original sources before changing a decision.",
        }),
      );
      await page.screenshot({
        path: `../../../../../../../../output/bot-knowledge-20261018/memories-${width}-${mode}.png`,
        element: container,
      });
      expect(container.scrollWidth).toBeLessThanOrEqual(width);
    } finally {
      await act(async () => root.unmount());
      container.remove();
      vi.unstubAllGlobals();
    }
  },
);

test("the skill shortcut opens reviewed learning without enabling or recording anything", async () => {
  const dot = { id: "dot", name: "Writer", instructions: "", spaceId: null };
  const chat = {
    draftId: "draft",
    dotId: "dot",
    pageId: null,
    title: "Writer task",
    createdAt: 1,
    serverId: "computer",
    workspaceId: "workspace",
    agentId: "agent",
  };
  const request = vi.fn(
    async (): Promise<BotKnowledgeResult> => ({
      type: "snapshot",
      snapshot: {
        generation: 0,
        binding: null,
        latestCapture: null,
        archive: [],
        memories: [],
        proposals: [],
      },
    }),
  );
  const ports = {
    request,
    supports: () => true,
    createId: () => "id",
    confirm: vi.fn(async () => true),
  };
  const data = { ...emptyDotsData(), dots: [dot], chats: [chat] };
  function ShortcutFixture() {
    const [props] = useState<React.ComponentProps<typeof BotsKnowledgePanel>>(() => ({
      data,
      dot,
      chat,
      ports,
      initialTab: "learning",
    }));
    return <BotsKnowledgePanel {...props} />;
  }
  const container = document.createElement("div");
  document.body.append(container);
  const root = createRoot(container);
  try {
    await act(async () => root.render(<ShortcutFixture />));
    await expect.element(page.getByText(/No learning proposals yet/)).toBeVisible();
    await expect
      .element(page.getByRole("textbox", { name: "Research question", exact: true }))
      .not.toBeInTheDocument();
    expect(ports.confirm).not.toHaveBeenCalled();
    expect(request.mock.calls).toHaveLength(1);
  } finally {
    await act(async () => root.unmount());
    container.remove();
  }
});

test("Teach this Bot in the Learning tab stages into the unsent composer and issues no host change", async () => {
  const dot = { id: "dot", name: "Writer", instructions: "", spaceId: null };
  const chat = {
    draftId: "draft",
    dotId: "dot",
    pageId: null,
    title: "Writer task",
    createdAt: 1,
    serverId: "computer",
    workspaceId: "workspace",
    agentId: "agent",
  };
  const request = vi.fn(
    async (): Promise<BotKnowledgeResult> => ({
      type: "snapshot",
      snapshot: {
        generation: 0,
        binding: {
          agentId: "agent",
          dotId: "dot",
          revision: 1,
          pageBindingRevision: 1,
          policy: { research: true, learning: true, memory: true, skillDelivery: false },
          enrollment: { enabled: true, id: "enrollment", createdAt: 1, epoch: "e", sequence: 0 },
        },
        latestCapture: null,
        archive: [],
        memories: [],
        proposals: [],
      },
    }),
  );
  const addContext = vi.fn(async () => undefined);
  const ports = {
    request,
    supports: () => true,
    createId: () => "id",
    confirm: vi.fn(async () => true),
    addContext,
  };
  const data = { ...emptyDotsData(), dots: [dot], chats: [chat] };
  function TeachFixture({ withPort }: { withPort: boolean }) {
    const [props] = useState<React.ComponentProps<typeof BotsKnowledgePanel>>(() => ({
      data,
      dot,
      chat,
      ports: withPort ? ports : { ...ports, addContext: undefined },
      initialTab: "learning",
    }));
    return <BotsKnowledgePanel {...props} />;
  }
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  await page.viewport(390, 1000);
  const container = document.createElement("div");
  document.body.append(container);
  const root = createRoot(container);
  try {
    await act(async () => root.render(<TeachFixture withPort />));
    await expect.element(page.getByText("Teach this Bot", { exact: true })).toBeVisible();
    const box = page.getByRole("textbox", { name: "What should it learn?" });
    await box.fill("Reply in French to French customers.");
    await page.getByRole("button", { name: "Prepare teaching request" }).click();
    await expect.poll(() => addContext.mock.calls.length).toBe(1);
    expect(addContext).toHaveBeenCalledWith(
      {
        serverId: "computer",
        workspaceId: "workspace",
        agentId: "agent",
        draftId: "draft",
        dotId: "dot",
      },
      expect.stringContaining("Reply in French to French customers."),
    );
    // Only the snapshot read went to the host: the UI recorded, proposed and approved nothing.
    expect(request.mock.calls).toHaveLength(1);
    expect(ports.confirm).not.toHaveBeenCalled();
    await act(async () => root.unmount());
    container.remove();
    const second = document.createElement("div");
    document.body.append(second);
    const secondRoot = createRoot(second);
    try {
      await act(async () => secondRoot.render(<TeachFixture withPort={false} />));
      await expect.element(page.getByText(/No learning proposals yet/)).toBeVisible();
      await expect
        .element(page.getByText("Teach this Bot", { exact: true }))
        .not.toBeInTheDocument();
    } finally {
      await act(async () => secondRoot.unmount());
      second.remove();
    }
  } finally {
    vi.unstubAllGlobals();
  }
});

test("Memories shows a memory-off state, a plain empty state and filters long lists; Learning says it is not enrolled", async () => {
  appearance.mode = "dark";
  await page.viewport(320, 900);
  const dot = { id: "dot", name: "Writer", instructions: "", spaceId: null };
  const chat = {
    draftId: "draft",
    dotId: "dot",
    pageId: null,
    title: "Writer task",
    createdAt: 1,
    serverId: "computer",
    workspaceId: "workspace",
    agentId: "agent",
  };
  const origin = {
    agentId: "agent",
    dotId: "dot",
    bindingRevision: 1,
    pageBindingRevision: 1,
    enrollmentId: "e",
    createdAt: 1,
    method: "explicit-save",
  } as never;
  const memory = (n: number) => ({
    id: `m${n}`,
    title: n === 1 ? "Unique nickname fact" : `Memory ${n}`,
    text: `Standing fact number ${n} ${"with long content ".repeat(20)}`,
    revision: 1,
    enabled: true,
    deleted: false,
    origin,
    updatedAt: 5,
  });
  const snapshot = (memories: unknown[]): BotKnowledgeSnapshot =>
    ({
      generation: 0,
      binding: {
        agentId: "agent",
        dotId: "dot",
        revision: 1,
        pageBindingRevision: 1,
        policy: { research: false, memory: false, learning: true, skillDelivery: false },
        enrollment: { id: "e", enabled: false, createdAt: 1, epoch: "e1", sequence: 3 },
      },
      latestCapture: null,
      archive: [],
      memories,
      proposals: [],
    }) as never;
  let current = snapshot([]);
  const ports = {
    request: vi.fn(
      async (): Promise<BotKnowledgeResult> => ({ type: "snapshot", snapshot: current }),
    ),
    supports: () => true,
    createId: () => "id",
    confirm: async () => true,
  };
  const data = { ...emptyDotsData(), dots: [dot], chats: [chat] };
  const container = document.createElement("div");
  document.body.append(container);
  const root = createRoot(container);
  function F() {
    const [props] = useState<React.ComponentProps<typeof BotsKnowledgePanel>>(() => ({
      data,
      dot,
      chat,
      ports,
      initialTab: "memories",
    }));
    return <BotsKnowledgePanel {...props} />;
  }
  try {
    await act(async () => root.render(<F />));
    await expect.element(page.getByTestId("memory-off-notice")).toBeVisible();
    await expect.element(page.getByText(/No memories yet/)).toBeVisible();
    await expect
      .element(page.getByRole("textbox", { name: "Search memories" }))
      .not.toBeInTheDocument();
    await page.getByRole("button", { name: "Learning", exact: true }).click();
    await expect.element(page.getByTestId("learning-status")).toHaveTextContent(/Not enrolled/);
    await page.getByRole("button", { name: "Memories", exact: true }).click();
    current = snapshot([1, 2, 3, 4, 5, 6].map(memory));
    await page.getByRole("button", { name: "Refresh records" }).click();
    await page.getByRole("textbox", { name: "Search memories" }).fill("nickname");
    await expect.element(page.getByText("Unique nickname fact", { exact: false })).toBeVisible();
    expect(container.textContent).not.toContain("Memory 3");
    expect(container.scrollWidth).toBeLessThanOrEqual(320);
  } finally {
    await act(async () => root.unmount());
    container.remove();
    appearance.mode = "light";
  }
});

// ---- Presentation, states and learning fixes (2026-11-25) ----
interface Scenario {
  snapshot: Partial<BotKnowledgeSnapshot>;
  handler?: (input: BotKnowledgeRequest) => BotKnowledgeResult | undefined;
  ports?: Partial<React.ComponentProps<typeof BotsKnowledgePanel>["ports"]>;
  width?: number;
  mode?: "light" | "dark";
  failReads?: string;
}
const knowledgeOrigin = {
  agentId: "agent",
  dotId: "dot",
  bindingRevision: 1,
  pageBindingRevision: 1,
  enrollmentId: "enrollment",
  createdAt: 1_700_000_000_000,
  method: "agent-reported",
} as never;
const memoryOrigin = { ...(knowledgeOrigin as object), method: "explicit-save" } as never;
function bindingFor(
  policy: Partial<BotKnowledgePolicy>,
  enrollment: { enabled: boolean; epoch: string | null; sequence: number | null },
): BotKnowledgeSnapshot["binding"] {
  return {
    agentId: "agent",
    dotId: "dot",
    revision: 1,
    pageBindingRevision: 1,
    policy: { research: true, memory: true, learning: true, skillDelivery: false, ...policy },
    enrollment: { id: "enrollment", createdAt: 1, ...enrollment },
  };
}
async function mount(scenario: Scenario) {
  appearance.mode = scenario.mode ?? "light";
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  const width = scenario.width ?? 1100;
  await page.viewport(width, 1000);
  const dot = { id: "dot", name: "Specialist", instructions: "", spaceId: null };
  const chat = {
    draftId: "draft",
    dotId: "dot",
    pageId: null,
    title: "Conversation",
    createdAt: 1,
    serverId: "computer",
    workspaceId: "workspace",
    agentId: "agent",
  };
  const data = { ...emptyDotsData(), dots: [dot], chats: [chat] };
  const snapshot = {
    generation: 0,
    binding: null,
    latestCapture: null,
    archive: [],
    memories: [],
    proposals: [],
    ...scenario.snapshot,
  } as BotKnowledgeSnapshot;
  const request = vi.fn(async (_server: string, input: BotKnowledgeRequest) => {
    const custom = scenario.handler?.(input);
    if (custom) return custom;
    if (input.action === "snapshot") {
      if (scenario.failReads) throw new Error(scenario.failReads);
      return { type: "snapshot", snapshot: structuredClone(snapshot) } as BotKnowledgeResult;
    }
    throw new Error("BOT_KNOWLEDGE_UNAVAILABLE");
  });
  const ports = {
    request,
    supports: () => true,
    createId: (() => {
      let next = 0;
      return () => `new-${++next}`;
    })(),
    confirm: vi.fn(async () => true),
    prepareResearch: vi.fn(async () => undefined),
    ...scenario.ports,
  };
  const container = document.createElement("div");
  container.style.width = `${width}px`;
  document.body.append(container);
  const root = createRoot(container);
  function Fixture() {
    const [props] = useState<React.ComponentProps<typeof BotsKnowledgePanel>>(() => ({
      data,
      dot,
      chat,
      ports,
    }));
    return <BotsKnowledgePanel {...props} />;
  }
  await act(async () => root.render(<Fixture />));
  return {
    container,
    request,
    ports,
    tab: (name: string) => page.getByRole("button", { name, exact: true }).click(),
    async done() {
      await act(async () => root.unmount());
      container.remove();
      vi.unstubAllGlobals();
    },
  };
}
const policyBinding = (policy: Partial<BotKnowledgePolicy>) =>
  bindingFor(policy, { enabled: true, epoch: "e", sequence: 0 });
const startLearningButton = () =>
  page.getByRole("button", { name: "Start a new learning conversation", exact: true });

test("an existing conversation that never enrolled offers a new learning conversation and changes no enrollment", async () => {
  const startLearningConversation = vi.fn(async () => "started" as const);
  const ui = await mount({
    snapshot: { binding: bindingFor({}, { enabled: false, epoch: "e", sequence: 12 }) },
    ports: { startLearningConversation },
  });
  try {
    await ui.tab("Learning");
    await expect.element(page.getByTestId("learning-status")).toHaveTextContent(/Not enrolled/);
    await startLearningButton().click();
    expect(startLearningConversation).toHaveBeenCalledWith(
      expect.objectContaining({ agentId: "agent", draftId: "draft" }),
      expect.objectContaining({ id: "dot" }),
    );
    await expect.element(page.getByText(/new empty conversation is ready/)).toBeVisible();
    expect(ui.request.mock.calls.some(([, input]) => input.action === "bind_policy")).toBe(false);
  } finally {
    await ui.done();
  }
});

test("the start action says so plainly when the Bot's own learning permission is off", async () => {
  const ui = await mount({
    snapshot: {
      binding: bindingFor({ learning: false }, { enabled: false, epoch: "e", sequence: 3 }),
    },
    ports: { startLearningConversation: async () => "policy-off" as const },
  });
  try {
    await ui.tab("Learning");
    await expect.element(page.getByTestId("learning-status")).toHaveTextContent(/Learning is off/);
    await startLearningButton().click();
    await expect.element(page.getByText(/Learning is off for this Bot/)).toBeVisible();
  } finally {
    await ui.done();
  }
});

test("a computer that cannot read conversation state is reported as unavailable with its code and next step", async () => {
  const ui = await mount({
    snapshot: { binding: bindingFor({}, { enabled: false, epoch: null, sequence: null }) },
    ports: { startLearningConversation: async () => "started" as const },
  });
  try {
    await ui.tab("Learning");
    const status = page.getByTestId("learning-status");
    await expect.element(status).toHaveTextContent(/unavailable on this computer/);
    await expect.element(status).toHaveTextContent(/BOT_KNOWLEDGE_ENROLLMENT_UNAVAILABLE/);
    await expect.element(status).toHaveTextContent(/Update Amble on this computer or reconnect it/);
    expect(startLearningButton().elements()).toHaveLength(0);
  } finally {
    await ui.done();
  }
});

test("memory is visibly off by default and turns on only through the explicit consent action", async () => {
  const confirm = vi.fn(async () => true);
  const ui = await mount({
    snapshot: { binding: policyBinding({ memory: false }) },
    ports: { confirm },
    handler: (input) =>
      input.action === "bind_policy"
        ? ({
            type: "binding",
            binding: bindingFor(input.policy, { enabled: true, epoch: "e", sequence: 0 }),
          } as never)
        : undefined,
  });
  try {
    await ui.tab("Memories");
    await expect.element(page.getByTestId("memory-off-notice")).toHaveTextContent(/Memory is off/);
    expect(ui.request.mock.calls.some(([, input]) => input.action === "bind_policy")).toBe(false);
    await page.getByRole("button", { name: "Turn on memory", exact: true }).click();
    expect(confirm).toHaveBeenCalled();
    expect(
      ui.request.mock.calls.find(([, input]) => input.action === "bind_policy")?.[1],
    ).toMatchObject({ policy: { memory: true } });
  } finally {
    await ui.done();
  }
});

test("a lost memory save keeps the person's text and offers keep-mine or save-as-new", async () => {
  const memory = (revision: number, text: string) => ({
    id: "m1",
    title: "Units",
    text,
    revision,
    enabled: true,
    deleted: false,
    origin: memoryOrigin,
    updatedAt: 1_700_000_000_000,
  });
  let stored = memory(1, "Use metric units");
  const ui = await mount({
    snapshot: { binding: policyBinding({}) },
    handler: (input) => {
      if (input.action === "snapshot")
        return {
          type: "snapshot",
          snapshot: {
            generation: 0,
            binding: policyBinding({}),
            latestCapture: null,
            archive: [],
            memories: [stored],
            proposals: [],
          },
        } as never;
      if (input.action === "save_memory") {
        if (input.expectedRevision !== stored.revision) throw new Error("BOT_KNOWLEDGE_CONFLICT");
        stored = memory(stored.revision + 1, input.text);
        return { type: "memory", memory: stored } as never;
      }
      return undefined;
    },
  });
  try {
    await ui.tab("Memories");
    await page.getByRole("button", { name: "Edit: Units", exact: true }).click();
    stored = memory(4, "Use metric units, except for recipes");
    await page
      .getByRole("textbox", { name: "Memory text", exact: true })
      .fill("My careful rewrite");
    await page.getByRole("button", { name: "Save changes", exact: true }).click();
    const notice = page.getByTestId("memory-conflict");
    await expect.element(notice).toHaveTextContent(/changed while you were editing/);
    await expect.element(notice).toHaveTextContent(/revision 4/);
    await expect.element(notice).toHaveTextContent(/except for recipes/);
    await expect
      .element(page.getByRole("textbox", { name: "Memory text", exact: true }))
      .toHaveValue("My careful rewrite");
    await page.getByRole("button", { name: "Keep my text", exact: true }).click();
    await page.getByRole("button", { name: "Save changes", exact: true }).click();
    await expect.poll(() => stored.text).toBe("My careful rewrite");
    const saves = ui.request.mock.calls
      .map(([, input]) => input)
      .filter((input) => input.action === "save_memory");
    expect(saves.at(-1)).toMatchObject({ expectedRevision: 4, text: "My careful rewrite" });
  } finally {
    await ui.done();
  }
});

test("a denied read says what happened and the next step, with the code", async () => {
  const denied = await mount({ snapshot: {}, failReads: "BOT_KNOWLEDGE_DENIED" });
  try {
    await expect
      .element(page.getByTestId("knowledge-state"))
      .toHaveTextContent(/Access to these records was denied/);
    await expect
      .element(page.getByTestId("knowledge-state"))
      .toHaveTextContent(/BOT_KNOWLEDGE_DENIED/);
  } finally {
    await denied.done();
  }
});

for (const [width, mode] of [
  [320, "light"],
  [320, "dark"],
  [1100, "light"],
  [1100, "dark"],
] as const) {
  test(`representative and long-content states fit at ${width}px ${mode}`, async () => {
    const long = "A very long unbroken sentence about documented behaviour ".repeat(20);
    const capture = (id: string, status: "complete" | "partial" | "failed" | "cancelled") => ({
      id,
      requestId: id,
      digest: "a".repeat(64),
      origin: knowledgeOrigin,
      archived: true,
      learningEligible: true,
      draft: {
        title: `Title ${id}`,
        query: id === "c1" ? long : `Query ${id}`,
        brief: long,
        status,
        sources: [{ title: "Docs", url: `https://example.com/${"x".repeat(120)}`, excerpt: long }],
        limitations: [],
        errorCode: status === "failed" ? "SOURCE_FAILED" : null,
      },
    });
    const ui = await mount({
      width,
      mode,
      snapshot: {
        binding: policyBinding({}),
        latestCapture: capture("c1", "complete") as never,
        archive: (["partial", "failed", "cancelled"] as const).map((status, index) =>
          capture(`a${index}`, status),
        ) as never,
        memories: Array.from({ length: 6 }, (_v, index) => ({
          id: `m${index}`,
          title: `Memory ${index} ${"long title ".repeat(8)}`,
          text: long,
          revision: 1,
          enabled: index % 2 === 0,
          deleted: false,
          origin: memoryOrigin,
          updatedAt: 1_700_000_000_000,
        })) as never,
        proposals: [
          {
            id: "p1",
            requestId: "p1",
            kind: "memory",
            title: "Proposed memory",
            content: long,
            digest: "b".repeat(64),
            captureIds: ["c1"],
            origin: knowledgeOrigin,
            decision: "pending",
            decidedAt: null,
            memoryId: null,
            appliedSkill: null,
          },
        ] as never,
      },
    });
    try {
      const shot = (name: string) =>
        page.screenshot({
          path: `../../../../../../../../output/bot-knowledge-20261125/${name}-${width}-${mode}.png`,
          element: ui.container,
        });
      await expect.element(page.getByText("Saved research", { exact: true })).toBeVisible();
      await expect.element(page.getByText("Complete", { exact: true }).first()).toBeVisible();
      await shot("research");
      expect(ui.container.scrollWidth).toBeLessThanOrEqual(width);
      await ui.tab("Memories");
      await expect
        .element(page.getByRole("textbox", { name: "Search memories", exact: true }))
        .toBeVisible();
      await shot("memories");
      expect(ui.container.scrollWidth).toBeLessThanOrEqual(width);
      await ui.tab("Learning");
      await page.getByRole("button", { name: "Review: Proposed memory", exact: true }).click();
      await expect
        .element(page.getByRole("button", { name: /^Approve: Proposed memory/ }))
        .toBeVisible();
      await expect
        .element(page.getByRole("button", { name: /^Reject: Proposed memory/ }))
        .toBeVisible();
      await shot("learning");
      expect(ui.container.scrollWidth).toBeLessThanOrEqual(width);
    } finally {
      await ui.done();
    }
  });
}

test("empty states are plain and every tab shows one sentence", async () => {
  const ui = await mount({ snapshot: { binding: policyBinding({}) } });
  try {
    await expect.element(page.getByText(/No saved research yet/)).toBeVisible();
    await ui.tab("Memories");
    await expect
      .element(
        page.getByText(/standing fact applied at the start of new sessions\. You approve each one/),
      )
      .toBeVisible();
    await ui.tab("Learning");
    await expect.element(page.getByText(/No learning proposals yet/)).toBeVisible();
  } finally {
    await ui.done();
  }
});
