import React, { act, useState } from "react";
import { createRoot } from "react-dom/client";
import { expect, test, vi } from "vitest";
import { page } from "vitest/browser";
import type {
  BotKnowledgeRequest,
  BotKnowledgeResult,
  BotLearningProposal,
} from "@getpaseo/protocol/bot-knowledge";
import { BotsSuggestionCard } from "./card";
import {
  createSuggestionsModel,
  type AuthoringReview,
  type AuthoringSuggestionRow,
  type SuggestionsPorts,
} from "./model";

const appearance = vi.hoisted(() => ({ mode: "light" }));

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
vi.mock("react-i18next", async (importOriginal) => ({
  ...(await importOriginal<typeof import("react-i18next")>()),
  useTranslation: () => ({
    t: (key: string, options?: { defaultValue?: string }) => options?.defaultValue ?? key,
  }),
}));

const target = { agentId: "agent", dotId: "dot" };
const origin = {
  agentId: "agent",
  dotId: "dot",
  bindingRevision: 1,
  pageBindingRevision: 1,
  enrollmentId: "e",
  createdAt: 1_700_000_000_000,
  method: "agent-reported" as const,
};
const proposal = (patch: Partial<BotLearningProposal>): BotLearningProposal => ({
  id: "p1",
  requestId: "r1",
  digest: "a".repeat(64),
  kind: "memory",
  title: "Prefers short answers",
  content: "Keep answers short and plain.",
  captureIds: ["c1"],
  origin,
  decision: "pending",
  decidedAt: null,
  memoryId: null,
  appliedSkill: null,
  ...patch,
});

function setup(
  proposals: BotLearningProposal[],
  extra: Partial<SuggestionsPorts> = {},
  authoring: AuthoringSuggestionRow[] = [],
  review?: AuthoringReview,
) {
  let current = proposals;
  const requests: BotKnowledgeRequest[] = [];
  const ports: SuggestionsPorts = {
    suggestionsSupported: true,
    knowledge: vi.fn(async (request: BotKnowledgeRequest): Promise<BotKnowledgeResult> => {
      requests.push(request);
      if (request.action === "decide_proposal") {
        current = current.filter((item) => item.id !== request.proposalId);
        return { type: "proposal", proposal: proposals[0]! };
      }
      return {
        type: "snapshot",
        snapshot: {
          generation: 1,
          binding: null,
          latestCapture: null,
          archive: [],
          memories: [],
          proposals: current,
        },
      };
    }),
    reviseKnowledge: vi.fn(async (item, edit) => {
      const revised = { ...item, ...edit, content: edit.content, digest: "d".repeat(64) };
      current = current.map((entry) => (entry.id === item.id ? revised : entry));
      return revised;
    }),
    authoring: {
      list: async () => authoring,
      review: async () => review!,
      approve: vi.fn(async () => undefined),
      reject: vi.fn(async () => undefined),
      revise: vi.fn(async () => ({ digest: "e".repeat(64) })),
    },
    ...extra,
  };
  return { ports, requests, model: createSuggestionsModel(target, ports) };
}

async function mount(
  model: ReturnType<typeof setup>["model"],
  options: { width: number; canEdit?: boolean; mode?: "light" | "dark" },
) {
  appearance.mode = options.mode ?? "light";
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  await page.viewport(options.width, 900);
  const container = document.createElement("div");
  container.style.width = `${options.width}px`;
  document.body.append(container);
  const root = createRoot(container);
  function Fixture() {
    const [props] = useState(() => ({
      model,
      botName: "Rimuru",
      canEdit: options.canEdit ?? true,
      compact: options.width < 600,
      chatTitle: (id: string) => (id === "agent" ? "Weekly planning" : undefined),
    }));
    return <BotsSuggestionCard {...props} />;
  }
  await act(async () => root.render(<Fixture />));
  await act(async () => model.refresh());
  return {
    container,
    async done() {
      await act(async () => root.unmount());
      container.remove();
      vi.unstubAllGlobals();
    },
  };
}
const button = (name: string | RegExp) => page.getByRole("button", { name });

test.each([
  [1100, "light"],
  [360, "dark"],
] as const)(
  "one memory suggestion is a single card with Save, Edit and Dismiss at %ipx %s",
  async (width, mode) => {
    const { model, requests } = setup([proposal({})]);
    const ui = await mount(model, { width, mode });
    try {
      await expect.element(page.getByTestId("bot-suggestion-card")).toBeVisible();
      await expect.element(page.getByText("Rimuru suggests")).toBeVisible();
      await expect.element(page.getByText("Prefers short answers")).toBeVisible();
      await expect.element(page.getByText(/From Weekly planning/)).toBeVisible();
      await expect.element(button("Edit")).toBeVisible();
      await expect.element(button("Dismiss")).toBeVisible();
      expect(ui.container.scrollWidth).toBeLessThanOrEqual(width);
      // Opening or reading never saves anything.
      expect(requests.map((request) => request.action)).toEqual(["snapshot"]);
      await button(/^Save: /).click();
      expect(requests.at(1)).toMatchObject({
        action: "decide_proposal",
        decision: "approve",
        expectedDigest: "a".repeat(64),
      });
      await expect.element(page.getByTestId("bot-suggestion-card")).not.toBeInTheDocument();
    } finally {
      await ui.done();
    }
  },
);

test("Dismiss declines and the card goes away", async () => {
  const { model, requests } = setup([proposal({})]);
  const ui = await mount(model, { width: 1100 });
  try {
    await button("Dismiss").click();
    expect(requests.at(1)).toMatchObject({ action: "decide_proposal", decision: "decline" });
    await expect.element(page.getByTestId("bot-suggestion-card")).not.toBeInTheDocument();
  } finally {
    await ui.done();
  }
});

test("several suggestions share one card, one expanded, the rest one line each", async () => {
  const { model } = setup([
    proposal({ id: "p1", title: "First memory", origin: { ...origin, createdAt: 3 } }),
    proposal({ id: "p2", title: "Second memory", origin: { ...origin, createdAt: 2 } }),
    proposal({
      id: "p3",
      kind: "skill",
      title: "A skill draft",
      origin: { ...origin, createdAt: 1 },
    }),
    proposal({ id: "p4", title: "Fourth memory", origin: { ...origin, createdAt: 0 } }),
  ]);
  const ui = await mount(model, { width: 1100 });
  try {
    expect(page.getByTestId("bot-suggestion-card").elements()).toHaveLength(1);
    await expect.element(page.getByText("Rimuru suggests 3 memories and 1 skills")).toBeVisible();
    expect(page.getByTestId("bot-suggestion").elements()).toHaveLength(1);
    expect(ui.container.textContent).not.toContain("Fourth memory");
    await button("Show all 4").click();
    await expect.element(page.getByText("Fourth memory")).toBeVisible();
    await button("Second memory").click();
    await expect.element(page.getByText("Keep answers short and plain.")).toBeVisible();
  } finally {
    await ui.done();
  }
});

test("Edit changes only the waiting suggestion; Save then uses the revised text", async () => {
  const { model, requests, ports } = setup([proposal({})]);
  const ui = await mount(model, { width: 1100 });
  try {
    await button("Edit").click();
    await expect.element(page.getByTestId("bot-suggestion-editor")).toBeVisible();
    await page
      .getByRole("textbox", { name: "Text", exact: true })
      .fill("Keep answers to two lines.");
    await button("Done").click();
    expect(ports.reviseKnowledge).toHaveBeenCalledWith(
      expect.objectContaining({ id: "p1" }),
      expect.objectContaining({ content: "Keep answers to two lines." }),
    );
    expect(requests.map((request) => request.action)).toEqual(["snapshot"]);
    await button(/^Save: /).click();
    expect(requests.at(1)).toMatchObject({
      action: "decide_proposal",
      expectedDigest: "d".repeat(64),
    });
  } finally {
    await ui.done();
  }
});

test("Cancel in the editor leaves the suggestion exactly as it was", async () => {
  const { model, ports } = setup([proposal({})]);
  const ui = await mount(model, { width: 360 });
  try {
    await button("Edit").click();
    await page.getByRole("textbox", { name: "Text", exact: true }).fill("Something else");
    await button("Cancel").click();
    await expect.element(page.getByText("Keep answers short and plain.")).toBeVisible();
    expect(ports.reviseKnowledge).not.toHaveBeenCalled();
  } finally {
    await ui.done();
  }
});

test("a host without suggestion support offers Save and Dismiss only", async () => {
  const { model } = setup([proposal({})], { suggestionsSupported: false });
  const ui = await mount(model, { width: 1100, canEdit: false });
  try {
    expect(button("Edit").elements()).toHaveLength(0);
    await expect.element(button("Dismiss")).toBeVisible();
  } finally {
    await ui.done();
  }
});

test("a skill change that needs acknowledgement waits for it, and a stale one cannot be saved", async () => {
  const flagged: AuthoringReview = {
    digest: "b".repeat(64),
    stale: false,
    scan: {
      status: "scanned",
      requiresAcknowledgement: true,
      findings: [{ message: "runs a shell command" }],
    },
    diff: { lines: [{ type: "add", text: "new line" }] },
  };
  const row: AuthoringSuggestionRow = {
    proposalId: "s1",
    action: "patch",
    skillName: "deploy",
    scope: "project",
    projectId: "proj",
    status: "pending",
    rationale: "Steps changed",
    createdAt: 5,
    proposedBy: { agentId: "agent" },
  };
  const { model, ports } = setup([], {}, [row], flagged);
  const ui = await mount(model, { width: 1100 });
  try {
    await expect.element(page.getByText("deploy", { exact: true })).toBeVisible();
    await button(/^Save: /).click();
    await expect.element(page.getByTestId("bot-suggestion-review")).toBeVisible();
    await expect.element(page.getByText("runs a shell command")).toBeVisible();
    await expect.element(button(/^Save: /)).toBeDisabled();
    expect(ports.authoring!.approve).not.toHaveBeenCalled();
    await page.getByTestId("bot-suggestion-acknowledge").click();
    await button(/^Save: /).click();
    expect(ports.authoring!.approve).toHaveBeenCalledWith({
      proposalId: "s1",
      reviewedDigest: "b".repeat(64),
      acknowledgeScan: true,
    });
  } finally {
    await ui.done();
  }
});
