import React, { act } from "react";
import { createRoot } from "react-dom/client";
import { expect, test, vi } from "vitest";
import { page } from "vitest/browser";
import type {
  BotConnectionAction,
  BotConnectionsRequest,
  BotConnectionsResult,
} from "@getpaseo/protocol/bot-connections";
import { botsApprovalCardResources } from "../../../../i18n/resources/bots-approval-card";
import { ConnectionActionCard, type ConnectionCardPorts } from "./connection-action-card";
import type { HeldConnectionAction } from "./connection-action-card-model";
import { APPROVAL_ARRIVAL_GUARD_MS } from "@/features/safety/approval-arrival";

const translate = vi.hoisted(() => ({
  t: ((key: string) => key) as (key: string, params?: Record<string, unknown>) => string,
}));
vi.mock("react-i18next", () => ({ useTranslation: () => ({ t: translate.t }) }));
vi.mock("../host-capabilities", () => ({
  requestBotsConnections: vi.fn(),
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

translate.t = (key, params) => {
  let value: unknown = { botsApprovalCard: botsApprovalCardResources.en };
  for (const part of key.split(".")) value = (value as Record<string, unknown> | undefined)?.[part];
  const text = typeof value === "string" ? value : key;
  return text.replace(/\{\{(\w+)\}\}/g, (_, name: string) => String(params?.[name] ?? ""));
};

const digest = "a".repeat(64);
const target = { agentId: "agent", dotId: "dot", workspaceId: "/work" };
const held: HeldConnectionAction = { actionId: "epoch.1", digest, target, expiresAt: 10_000_000 };
const pending = (patch: Partial<BotConnectionAction> = {}): BotConnectionAction =>
  ({
    id: "epoch.1",
    sequence: 1,
    digest,
    serverName: "mail",
    toolName: "send_email",
    status: "pending",
    createdAt: 1,
    expiresAt: 10_000_000,
    target,
    requestedBy: "agent",
    pageBindingRevision: 1,
    bindingRevision: 1,
    globalRevision: 1,
    specialistRevision: 1,
    catalogRevision: 1,
    configRevision: digest,
    requiresApproval: true,
    inputSchema: "{}",
    arguments: { to: "a@example.test", subject: "Hello" },
    decidedBy: null,
    result: null,
    code: null,
    kind: "send",
    answers: ["once", "conversation", "always"],
    ...patch,
  }) as BotConnectionAction;

function fakePorts(options: {
  read?: () => Promise<BotConnectionsResult>;
  decide?: (request: BotConnectionsRequest) => Promise<BotConnectionsResult>;
  now?: number;
}) {
  const requests: BotConnectionsRequest[] = [];
  const ports: ConnectionCardPorts = {
    request: vi.fn<ConnectionCardPorts["request"]>(async (_serverId, request) => {
      requests.push(request);
      if (request.action === "read_action")
        return options.read ? options.read() : { type: "action", action: pending() };
      if (options.decide) return options.decide(request);
      throw new Error("unexpected request");
    }),
    askAgain: vi.fn(async () => undefined),
    now: () => options.now ?? 1_000,
  };
  return { ports, requests };
}

async function mount(ports: ConnectionCardPorts, width: number) {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  await page.viewport(width, 900);
  const container = document.createElement("div");
  document.body.append(container);
  const root = createRoot(container);
  await act(async () =>
    root.render(<ConnectionActionCard serverId="host" agentId="agent" held={held} ports={ports} />),
  );
  // A card that has just appeared ignores taps (the arrival guard).
  await act(() => new Promise((resolve) => setTimeout(resolve, APPROVAL_ARRIVAL_GUARD_MS + 50)));
  return {
    container,
    unmount: async () => {
      await act(async () => root.unmount());
      container.remove();
    },
  };
}
const stateText = () =>
  document.querySelector('[data-testid="connection-action-card-state"]')?.textContent ?? "";
/** The answers on the card, in document order: the order of the keyboard and a screen reader. */
const answerButtons = () =>
  [...document.querySelectorAll('[data-testid^="connection-action-answer-"]')]
    .map((node) => node.getAttribute("data-testid")!.replace("connection-action-answer-", ""))
    .filter((name) => ["once", "conversation", "always", "deny"].includes(name));
const moreButton = () =>
  document.querySelector<HTMLElement>('[data-testid="connection-action-answer-more"]');
async function openMoreChoices() {
  await act(async () => {
    await page.getByTestId("connection-action-answer-more").click();
  });
}

test.each([1440, 390])(
  "pending: Allow once and Deny first, the standing answers under More choices at %ipx",
  async (width) => {
    const { ports } = fakePorts({});
    const view = await mount(ports, width);
    try {
      await expect.element(page.getByText("The Bot wants to use send_email on mail")).toBeVisible();
      await expect.element(page.getByText("Sending to others always needs you.")).toBeVisible();
      await expect.element(page.getByText("a@example.test", { exact: true })).toBeVisible();
      // Nothing is selected, focused or expanded to begin with, and the two standing answers wait.
      expect(answerButtons()).toEqual(["once", "deny"]);
      expect(moreButton()?.getAttribute("aria-expanded")).toBe("false");
      expect(document.activeElement).toBe(document.body);
      expect(document.body.textContent).not.toContain("Always allow here");
      await openMoreChoices();
      // All four answers are now reachable, in the order the keyboard and a screen reader meet them.
      expect(answerButtons()).toEqual(["once", "deny", "conversation", "always"]);
      expect(moreButton()?.getAttribute("aria-expanded")).toBe("true");
      await expect.element(page.getByText("Allow for this conversation")).toBeVisible();
      await expect.element(page.getByText("Always allow here")).toBeVisible();
      expect(document.body.textContent).toContain(
        "does the same action again in this conversation",
      );
      expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(width);
    } finally {
      await view.unmount();
    }
  },
);

test("a kind with no standing answer offers only Allow once and Deny", async () => {
  const { ports } = fakePorts({
    read: async () => ({
      type: "action",
      action: pending({ toolName: "pay_invoice", kind: "pay", answers: ["once"] }),
    }),
  });
  const view = await mount(ports, 1440);
  try {
    await expect.element(page.getByText("Money always needs you.")).toBeVisible();
    expect(answerButtons()).toEqual(["once", "deny"]);
    // With nothing standing to offer there is nothing to put under More choices.
    expect(moreButton()).toBeNull();
  } finally {
    await view.unmount();
  }
});

test("a host that does not send answers offers once and deny and sends a plain approve", async () => {
  const { ports, requests } = fakePorts({
    read: async () => ({
      type: "action",
      action: pending({ kind: undefined, answers: undefined }),
    }),
    decide: async () => ({ type: "action", action: pending({ status: "result" }) }),
  });
  const view = await mount(ports, 1440);
  try {
    expect(answerButtons()).toEqual(["once", "deny"]);
    await act(async () => {
      await page.getByTestId("connection-action-answer-once").click();
    });
    const decide = requests.find((request) => request.action === "decide_action");
    expect(decide).toMatchObject({ decision: "approve" });
    expect(decide).not.toHaveProperty("answer");
  } finally {
    await view.unmount();
  }
});

test("Allow for this conversation sends the answer with the digest and then says so", async () => {
  const { ports, requests } = fakePorts({
    decide: async () => ({
      type: "action",
      action: pending({
        status: "result",
        result: { text: "sent", isError: false, truncated: false },
      }),
    }),
  });
  const view = await mount(ports, 390);
  try {
    await openMoreChoices();
    await act(async () => {
      await page.getByTestId("connection-action-answer-conversation").click();
    });
    await vi.waitFor(() => expect(stateText()).toContain("Allowed for this conversation"));
    expect(stateText()).toContain("It ran.");
    expect(requests.find((request) => request.action === "decide_action")).toMatchObject({
      action: "decide_action",
      actionId: "epoch.1",
      expectedDigest: digest,
      decision: "approve",
      answer: "conversation",
    });
    expect(answerButtons()).toEqual([]);
  } finally {
    await view.unmount();
  }
});

test("Deny declines without an answer and says Denied", async () => {
  const { ports, requests } = fakePorts({
    decide: async () => ({ type: "action", action: pending({ status: "declined" }) }),
  });
  const view = await mount(ports, 1440);
  try {
    await act(async () => {
      await page.getByTestId("connection-action-answer-deny").click();
    });
    await vi.waitFor(() => expect(stateText()).toBe("Denied"));
    const decide = requests.find((request) => request.action === "decide_action");
    expect(decide).toMatchObject({ decision: "decline" });
    expect(decide).not.toHaveProperty("answer");
  } finally {
    await view.unmount();
  }
});

test("a host refusal is shown with its code and the card stays answerable", async () => {
  const { ports } = fakePorts({
    decide: async () => {
      throw new Error("BOT_CONNECTIONS_DENIED");
    },
  });
  const view = await mount(ports, 1440);
  try {
    await openMoreChoices();
    await act(async () => {
      await page.getByTestId("connection-action-answer-always").click();
    });
    await expect.element(page.getByRole("alert")).toHaveTextContent("BOT_CONNECTIONS_DENIED");
    expect(answerButtons()).toContain("always");
  } finally {
    await view.unmount();
  }
});

test("expired: no answers, and the agent can be asked again once", async () => {
  const { ports } = fakePorts({ now: 20_000_000 });
  const view = await mount(ports, 1440);
  try {
    await vi.waitFor(() => expect(stateText()).toContain("expired"));
    expect(answerButtons()).toEqual([]);
    await act(async () => {
      await page.getByRole("button", { name: "Ask the agent again" }).click();
    });
    await expect.element(page.getByRole("button", { name: "Asked the agent" })).toBeDisabled();
    expect(ports.askAgain).toHaveBeenCalledTimes(1);
  } finally {
    await view.unmount();
  }
});

test("offline: says so and offers no buttons", async () => {
  const { ports } = fakePorts({
    read: async () => {
      throw new Error("BOT_CONNECTIONS_UNAVAILABLE");
    },
  });
  const view = await mount(ports, 390);
  try {
    await vi.waitFor(() => expect(stateText()).toContain("offline"));
    expect(answerButtons()).toEqual([]);
  } finally {
    await view.unmount();
  }
});

test("long names and arguments stay inside the card at a narrow width", async () => {
  const long = "x".repeat(3000);
  const { ports } = fakePorts({
    read: async () => ({
      type: "action",
      action: pending({
        serverName: "s".repeat(90),
        toolName: "send_".concat("t".repeat(90)),
        arguments: { body: long, to: long },
      }),
    }),
  });
  const view = await mount(ports, 390);
  try {
    await vi.waitFor(() => expect(answerButtons().length).toBeGreaterThan(0));
    expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(390);
    // The whole request is there to read, in a box that scrolls instead of growing the card.
    expect(view.container.textContent).toContain(long);
    const box = [...view.container.querySelectorAll<HTMLElement>("div")].find(
      (element) =>
        element.textContent?.includes(long) &&
        ["auto", "scroll"].includes(getComputedStyle(element).overflowY),
    );
    expect(box?.clientHeight).toBeLessThanOrEqual(180);
  } finally {
    await view.unmount();
  }
});

test.each([1440, 390])("Always allow here sends the standing answer at %ipx", async (width) => {
  const { ports, requests } = fakePorts({
    decide: async () => ({
      type: "action",
      action: pending({
        status: "result",
        result: { text: "sent", isError: false, truncated: false },
      }),
    }),
  });
  const view = await mount(ports, width);
  try {
    await openMoreChoices();
    await act(async () => {
      await page.getByTestId("connection-action-answer-always").click();
    });
    await vi.waitFor(() => expect(stateText()).toContain("Always allowed"));
    expect(requests.find((request) => request.action === "decide_action")).toMatchObject({
      decision: "approve",
      answer: "always",
      expectedDigest: digest,
    });
  } finally {
    await view.unmount();
  }
});

test.each([1440, 390])("Allow once is a plain approve and Deny declines at %ipx", async (width) => {
  const approved = fakePorts({
    decide: async () => ({ type: "action", action: pending({ status: "result" }) }),
  });
  const first = await mount(approved.ports, width);
  try {
    await act(async () => {
      await page.getByTestId("connection-action-answer-once").click();
    });
    const decide = approved.requests.find((request) => request.action === "decide_action");
    expect(decide).toMatchObject({ decision: "approve" });
    expect(decide).not.toHaveProperty("answer");
  } finally {
    await first.unmount();
  }
  const declined = fakePorts({
    decide: async () => ({ type: "action", action: pending({ status: "declined" }) }),
  });
  const second = await mount(declined.ports, width);
  try {
    await act(async () => {
      await page.getByTestId("connection-action-answer-deny").click();
    });
    await vi.waitFor(() => expect(stateText()).toBe("Denied"));
    expect(declined.requests.find((request) => request.action === "decide_action")).toMatchObject({
      decision: "decline",
    });
  } finally {
    await second.unmount();
  }
});

test("More choices opens and closes from the keyboard without answering anything", async () => {
  const { ports, requests } = fakePorts({});
  const view = await mount(ports, 1440);
  try {
    const toggle = moreButton()!;
    toggle.focus();
    expect(document.activeElement).toBe(toggle);
    await act(async () => {
      toggle.click();
    });
    expect(answerButtons()).toEqual(["once", "deny", "conversation", "always"]);
    // Focus stays on the control that opened it.
    expect(document.activeElement).toBe(toggle);
    await act(async () => {
      toggle.click();
    });
    expect(answerButtons()).toEqual(["once", "deny"]);
    expect(requests.some((request) => request.action === "decide_action")).toBe(false);
  } finally {
    await view.unmount();
  }
});
