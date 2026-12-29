import React, { act } from "react";
import { View } from "react-native";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, expect, test, vi } from "vitest";
import { page, userEvent } from "vitest/browser";
import type {
  BotCorrectionsRequest,
  BotCorrectionsResult,
} from "@getpaseo/protocol/bot-corrections";
import {
  BotSkillCompareRequestSchema,
  type BotSkillCompareRequest,
  type BotSkillCompareResult,
} from "@getpaseo/protocol/bot-skill-compare";
import { SkillCompare } from "@/features/agent-learning/skill-compare/compare";
import { botsCorrectionsResources } from "@/i18n/resources/bots-corrections";
import { BotCorrectionsSection } from "./corrections";

vi.mock("expo-router", () => ({
  router: {},
  useRouter: () => ({}),
  useLocalSearchParams: () => ({}),
  useGlobalSearchParams: () => ({}),
  usePathname: () => "/",
}));
const locale = vi.hoisted(() => ({ current: "en" }));
vi.mock("react-i18next", async (importOriginal) => ({
  ...(await importOriginal<typeof import("react-i18next")>()),
  useTranslation: () => ({
    t: (key: string) => {
      const [namespace, name] = key.split(".");
      const table = botsCorrectionsResources[locale.current as "en"] as Record<string, string>;
      return namespace === "botsCorrections" ? table[name!]! : key;
    },
  }),
}));
vi.mock("react-native-unistyles", async () => {
  const { lightTheme } = await import("@/styles/theme");
  const { StyleSheet: nativeStyles } = await import("react-native");
  return {
    useUnistyles: () => ({ theme: lightTheme, rt: {} }),
    UnistylesRuntime: { themeName: "light", setTheme: () => undefined },
    StyleSheet: {
      ...nativeStyles,
      create: (styles: unknown) =>
        typeof styles === "function"
          ? (styles as (theme: typeof lightTheme) => unknown)(lightTheme)
          : styles,
    },
    withUnistyles: (
      Component: React.ElementType,
      mapping?: (theme: typeof lightTheme, rt: object) => object,
    ) =>
      function Themed({
        uniProps,
        ...props
      }: {
        uniProps?: (theme: typeof lightTheme, rt: object) => object;
      }) {
        return React.createElement(Component, {
          ...props,
          ...mapping?.(lightTheme, { breakpoint: "md" }),
          ...uniProps?.(lightTheme, { breakpoint: "md" }),
        });
      },
  };
});

const rowStyle = { flexDirection: "row" } as const;
const SHOTS = "../../../../../.vitest-screenshots/shots";
const SIZES = [
  ["desktop", 1100],
  ["phone", 390],
] as const;

let root: Root | null = null;
let host: HTMLDivElement | null = null;

async function render(width: number, node: React.ReactNode) {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  await page.viewport(width, 1100);
  host = document.createElement("div");
  host.dataset.testid = "frame";
  host.style.cssText = `background:#fff;padding:16px;width:${Math.min(width, 720) - 32}px`;
  document.body.style.margin = "0";
  document.body.appendChild(host);
  root = createRoot(host);
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  await act(async () =>
    root!.render(<QueryClientProvider client={client}>{node}</QueryClientProvider>),
  );
}

afterEach(() => {
  act(() => root?.unmount());
  host?.remove();
  root = null;
});

const shot = async (name: string) => {
  await page.screenshot({
    element: page.getByTestId("frame"),
    path: `${SHOTS}/${name}.png`,
  });
};
const settle = () => act(() => new Promise<void>((resolve) => setTimeout(resolve, 80)));
const click = async (testId: string) => {
  await act(async () => {
    await userEvent.click(page.getByTestId(testId).first());
  });
  await settle();
};

const suggestion = {
  id: "s1",
  dotId: "dot",
  rule: "Keep status reports to five short lines unless more detail is asked for.",
  evidence: [
    { quote: "Way too long. I only need the headlines.", at: Date.UTC(2026, 11, 20, 12) },
    { quote: "Again, this is a wall of text. Shorter please.", at: Date.UTC(2026, 11, 27, 12) },
  ],
  revision: 0,
  createdAt: 1,
};

function correctionsPort(initial: Partial<BotCorrectionsResult>) {
  let data: BotCorrectionsResult = {
    enabled: false,
    problem: null,
    suggestions: [],
    rules: [],
    ...initial,
  };
  const request = vi.fn(async (_server: string, input: BotCorrectionsRequest) => {
    if (input.action === "set") data = { ...data, enabled: input.enabled };
    if (input.action === "approve")
      data = {
        ...data,
        suggestions: [],
        rules: [{ ...suggestion, rule: input.rule ?? suggestion.rule }],
      };
    return data;
  });
  return { serverIds: ["host"], request };
}

test.each(SIZES)("suggested rules at %s width", async (size, width) => {
  const off = correctionsPort({});
  await render(width, <BotCorrectionsSection dotId="dot" port={off} active />);
  await settle();
  await shot(`${size}-rules-1-off`);
  await click("bot-corrections-switch");
  expect(off.request).toHaveBeenCalledWith("host", { action: "set", dotId: "dot", enabled: true });
  await shot(`${size}-rules-2-on-nothing-waiting`);
  act(() => root?.unmount());
  host?.remove();

  const waiting = correctionsPort({ enabled: true, suggestions: [suggestion] });
  await render(width, <BotCorrectionsSection dotId="dot" port={waiting} active />);
  await settle();
  await expect.element(page.getByTestId("bot-correction-suggestion")).toBeVisible();
  await shot(`${size}-rules-3-waiting`);
  await act(async () => {
    await userEvent.click(page.getByRole("button", { name: "Edit" }));
  });
  await settle();
  await shot(`${size}-rules-4-editing`);
  await click("bot-correction-approve");
  await expect.element(page.getByTestId("bot-correction-rule")).toBeVisible();
  await shot(`${size}-rules-5-approved`);
  act(() => root?.unmount());
  host?.remove();

  const problem = correctionsPort({ enabled: true, problem: "model" });
  await render(width, <BotCorrectionsSection dotId="dot" port={problem} active />);
  await settle();
  await shot(`${size}-rules-6-model-cannot-check`);
});

function comparePort(tasks: string[]) {
  let answered = 0;
  let hold: (() => void) | null = null;
  const request = vi.fn(async (input: BotSkillCompareRequest): Promise<BotSkillCompareResult> => {
    // As the client does before sending.
    BotSkillCompareRequestSchema.parse(input);
    if (input.action === "tasks")
      return { type: "tasks", tasks: tasks.map((text, at) => ({ text, at })) };
    if (input.action === "estimate")
      return {
        type: "estimate",
        provider: "test-provider",
        model: "standard-model",
        calls: input.tasks.length * 2,
        inputTokens: 1840,
      };
    if (input.action !== "answer") throw new Error("unexpected");
    // Hold the first reply so the running state can be captured.
    if (answered++ === 0) await new Promise<void>((resolve) => (hold = resolve));
    return {
      type: "answer",
      text: input.skill?.includes("five")
        ? "Done: 3 items.\nBlocked: supplier reply.\nNext: send the invoice draft."
        : "Here is a detailed overview of everything that happened this week, starting with the first item and continuing through each of the others in turn, with background for every one.",
      inputTokens: 400,
      outputTokens: 120,
    };
  });
  return { request, release: () => hold?.() };
}
// A loaded proposal carries more than the three texts, as the settings review's does.
const load = async () => ({
  type: "proposal",
  agentId: "agent",
  before: "Write a thorough report.",
  after: "Write five short lines.",
});

test.each(SIZES)("try before approving at %s width", async (size, width) => {
  const port = comparePort([
    "Give me this week's status report",
    "Summarise the supplier thread and tell me what is still open",
  ]);
  await render(width, <SkillCompare load={load} port={port} random={() => 0.9} />);
  await shot(`${size}-compare-1-closed`);
  await click("skill-compare-open");
  expect(port.request.mock.calls.some(([r]) => r.action === "answer")).toBe(false);
  await act(async () => {
    await userEvent.click(page.getByRole("checkbox").first());
  });
  await settle();
  await expect.element(page.getByTestId("skill-compare-cost")).toBeVisible();
  expect(port.request.mock.calls.some(([r]) => r.action === "answer")).toBe(false);
  await shot(`${size}-compare-2-choose-and-cost`);
  await click("skill-compare-run");
  await shot(`${size}-compare-3-running`);
  await act(async () => port.release());
  await settle();
  await expect.element(page.getByTestId("skill-compare-results")).toBeVisible();
  expect(document.body.textContent).not.toContain("New version");
  await shot(`${size}-compare-4-blind`);
  await click("skill-compare-b");
  expect(document.body.textContent).toContain("New version");
  await shot(`${size}-compare-5-revealed`);
});

test.each(SIZES)("no past requests and a model that cannot, at %s width", async (size, width) => {
  await render(width, <SkillCompare load={load} port={comparePort([])} />);
  await click("skill-compare-open");
  await shot(`${size}-compare-6-no-past-requests`);
  act(() => root?.unmount());
  host?.remove();
  const port = {
    request: async (): Promise<BotSkillCompareResult> => {
      throw new Error("BOT_SKILL_COMPARE_MODEL");
    },
  };
  await render(width, <SkillCompare load={load} port={port} />);
  await click("skill-compare-open");
  await shot(`${size}-compare-7-model-cannot`);
});

// The review screen puts the comparison in a row, where a child is otherwise as wide as its text.
test.each(SIZES)("long replies wrap inside a row at %s width", async (size, width) => {
  const long = "Nothing in this request says where hiring, the supplier or the rewrite stand. ";
  const port = comparePort(["Summarise for my manager where hiring and the supplier stand"]);
  const answer = port.request.getMockImplementation()!;
  port.request.mockImplementation(async (input) =>
    input.action === "answer" ? { type: "answer", text: long.repeat(6) } : answer(input),
  );
  await render(
    width,
    <View style={rowStyle}>
      <SkillCompare load={load} port={port} random={() => 0.9} />
    </View>,
  );
  await click("skill-compare-open");
  await act(async () => {
    await userEvent.click(page.getByRole("checkbox").first());
  });
  await settle();
  await click("skill-compare-run");
  await expect.element(page.getByTestId("skill-compare-results")).toBeVisible();
  const right = host!.getBoundingClientRect().right;
  const texts = [...host!.querySelectorAll("*")].filter((node) => !node.children.length);
  expect(Math.max(...texts.map((node) => node.getBoundingClientRect().right))).toBeLessThanOrEqual(
    right,
  );
  await shot(`${size}-compare-8-long-replies`);
});

test.each(["ar", "ja", "ru"])("fits a phone in %s", async (language) => {
  locale.current = language;
  await render(
    390,
    <BotCorrectionsSection
      dotId="dot"
      port={correctionsPort({ enabled: true, suggestions: [suggestion] })}
      active
    />,
  );
  await settle();
  expect(host!.scrollWidth).toBeLessThanOrEqual(host!.clientWidth);
  await shot(`phone-rules-${language}`);
  locale.current = "en";
});
