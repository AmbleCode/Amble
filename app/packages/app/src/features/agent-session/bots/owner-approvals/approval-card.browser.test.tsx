import React, { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, expect, test, vi } from "vitest";
import { page } from "vitest/browser";
import type {
  BotOwnerApprovalRow,
  BotOwnerApprovalsRequest,
  BotOwnerApprovalsResult,
} from "@getpaseo/protocol/bot-owner-approvals";
import { botsApprovalCardResources } from "../../../../i18n/resources/bots-approval-card";
import { OwnerApprovalCard } from "./approval-card";
import { APPROVAL_ARRIVAL_GUARD_MS } from "@/features/safety/approval-arrival";

const host = vi.hoisted(() => ({
  rows: [] as BotOwnerApprovalRow[],
  requests: [] as BotOwnerApprovalsRequest[],
  outcome: "approved" as "approved" | "declined",
  refuse: false,
}));
vi.mock("../host-capabilities", () => ({
  supportsBotsOwnerApprovals: () => true,
  requestBotsOwnerApprovals: async (
    _serverId: string,
    request: BotOwnerApprovalsRequest,
  ): Promise<BotOwnerApprovalsResult> => {
    host.requests.push(request);
    if (request.action === "decide") {
      if (host.refuse) throw new Error("BOT_OWNER_APPROVAL_DENIED");
      return { outcome: host.outcome, approvals: [] } as unknown as BotOwnerApprovalsResult;
    }
    return { approvals: host.rows } as unknown as BotOwnerApprovalsResult;
  },
}));
vi.mock("@/runtime/host-runtime", () => ({
  getHostRuntimeStore: () => ({ getClient: () => null }),
}));
vi.mock("react-i18next", () => ({
  useTranslation: () => ({
    t: (key: string) => {
      let value: unknown = { botsApprovalCard: botsApprovalCardResources.en };
      for (const part of key.split("."))
        value = (value as Record<string, unknown> | undefined)?.[part];
      return typeof value === "string" ? value : key;
    },
  }),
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

const row = (patch: Partial<BotOwnerApprovalRow> = {}): BotOwnerApprovalRow =>
  ({
    id: "ap1",
    kind: "assign_bot",
    targetBotId: null,
    summary: "Let Nova read the shared calendar",
    createdAt: 1,
    expiresAt: Date.now() + 3_600_000,
    answers: ["once", "conversation", "always"],
    ...patch,
  }) as BotOwnerApprovalRow;

const REQUEST = { approvalId: "ap1", expiresAt: Date.now() + 3_600_000 };

// The card shares one read per computer for a few seconds, so each test gets its own computer.
let counter = 0;
const mounted: Array<() => Promise<void>> = [];
afterEach(async () => {
  for (const cleanup of mounted.splice(0)) await cleanup();
  host.rows = [];
  host.requests = [];
  host.refuse = false;
  host.outcome = "approved";
});

async function mount(width: number, ready = "Allow once") {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  await page.viewport(width, 900);
  const container = document.createElement("div");
  document.body.append(container);
  const root = createRoot(container);
  await act(async () =>
    root.render(
      <OwnerApprovalCard
        serverId={`host-${(counter += 1)}`}
        agentId="agent"
        request={REQUEST}
        intent={null}
      />,
    ),
  );
  mounted.push(async () => {
    await act(async () => root.unmount());
    container.remove();
  });
  await vi.waitFor(() => expect(container.textContent).toContain(ready));
  // A card that has just appeared ignores taps (the arrival guard).
  await act(() => new Promise((resolve) => setTimeout(resolve, APPROVAL_ARRIVAL_GUARD_MS + 50)));
  return container;
}

const prefix = "owner-approval-answer-";
const answers = () =>
  [...document.querySelectorAll(`[data-testid^="${prefix}"]`)]
    .map((node) => node.getAttribute("data-testid")!.replace(prefix, ""))
    .filter((name) => ["once", "conversation", "always", "deny"].includes(name));
const decisions = () => host.requests.filter((request) => request.action === "decide");
const more = () => document.querySelector<HTMLElement>(`[data-testid="${prefix}more"]`);
async function openMore() {
  await act(async () => {
    await page.getByTestId(`${prefix}more`).click();
  });
}

test.each([1200, 390])(
  "Allow once and Deny first; the standing allows wait under More choices at %ipx",
  async (width) => {
    host.rows = [row()];
    const container = await mount(width);
    expect(answers()).toEqual(["once", "deny"]);
    expect(more()?.getAttribute("aria-expanded")).toBe("false");
    expect(document.activeElement).toBe(document.body);
    expect(container.textContent).not.toContain("Always allow here");
    await openMore();
    expect(answers()).toEqual(["once", "deny", "conversation", "always"]);
    expect(more()?.getAttribute("aria-expanded")).toBe("true");
    await expect.element(page.getByText("Always allow here")).toBeVisible();
    expect(decisions()).toHaveLength(0);
    expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(width);
  },
);

test.each([1200, 390])("Allow once is a plain approve at %ipx", async (width) => {
  host.rows = [row()];
  await mount(width);
  await act(async () => {
    await page.getByTestId(`${prefix}once`).click();
  });
  expect(decisions()).toHaveLength(1);
  expect(decisions()[0]).toMatchObject({ approvalId: "ap1", decision: "approve" });
  expect(decisions()[0]).not.toHaveProperty("answer");
  await vi.waitFor(() => expect(document.body.textContent).not.toContain(`${prefix}once`));
});

test.each([1200, 390])("Deny declines without an answer at %ipx", async (width) => {
  host.rows = [row()];
  host.outcome = "declined";
  await mount(width);
  await act(async () => {
    await page.getByTestId(`${prefix}deny`).click();
  });
  expect(decisions()).toHaveLength(1);
  expect(decisions()[0]).toMatchObject({ approvalId: "ap1", decision: "decline" });
  expect(decisions()[0]).not.toHaveProperty("answer");
  await vi.waitFor(() => expect(document.body.textContent).toContain("Declined"));
});

test.each([
  ["conversation", "Allowed for this conversation"],
  ["always", "Always allowed"],
] as const)("%s allow sends its standing answer and says so", async (choice, said) => {
  host.rows = [row()];
  await mount(390);
  await openMore();
  await act(async () => {
    await page.getByTestId(`${prefix}${choice}`).click();
  });
  expect(decisions()).toHaveLength(1);
  expect(decisions()[0]).toMatchObject({
    approvalId: "ap1",
    decision: "approve",
    answer: choice,
  });
  await vi.waitFor(() => expect(document.body.textContent).toContain(said));
});

test("a host refusal is shown and every answer stays available", async () => {
  host.rows = [row()];
  host.refuse = true;
  await mount(1200);
  await openMore();
  await act(async () => {
    await page.getByTestId(`${prefix}always`).click();
  });
  await expect.element(page.getByRole("alert")).toHaveTextContent("BOT_OWNER_APPROVAL_DENIED");
  expect(answers()).toEqual(["once", "deny", "conversation", "always"]);
});

test("a host that sends no answers keeps its plain Approve and Decline", async () => {
  host.rows = [row({ answers: undefined })];
  const container = await mount(1200, "botsActions.approve");
  expect(answers()).toEqual([]);
  expect(more()).toBeNull();
  await act(async () => {
    await page.getByText("botsActions.approve").click();
  });
  expect(decisions()).toHaveLength(1);
  expect(decisions()[0]).toMatchObject({ approvalId: "ap1", decision: "approve" });
  expect(decisions()[0]).not.toHaveProperty("answer");
  expect(container.textContent).not.toContain("Always allow here");
});

test.each([1200, 390])(
  "a host that offers no Allow once stacks its standing allows, each with what it keeps, at %ipx",
  async (width) => {
    host.rows = [row({ answers: ["conversation", "always"] })];
    const container = await mount(width, "Allow for this conversation");
    expect(answers()).toEqual(["conversation", "always", "deny"]);
    expect(more()).toBeNull();
    // What each one persists is said before the person chooses.
    expect(container.textContent).toContain("does the same action again in this conversation");
    expect(container.textContent).toContain("the same action without asking from now on");
    // One above the other with room between, so a thumb cannot hit the wrong one.
    const box = (id: string) =>
      container
        .querySelector<HTMLElement>(`[data-testid="${prefix}${id}"]`)!
        .getBoundingClientRect();
    const [first, second, third] = [box("conversation"), box("always"), box("deny")];
    expect(second.top).toBeGreaterThan(first.bottom);
    expect(third.top).toBeGreaterThan(second.bottom);
    expect(Math.abs(second.left - first.left)).toBeLessThan(1);
    expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(width);
    await act(async () => {
      await page.getByTestId(`${prefix}always`).click();
    });
    expect(decisions()[0]).toMatchObject({ decision: "approve", answer: "always" });
  },
);
