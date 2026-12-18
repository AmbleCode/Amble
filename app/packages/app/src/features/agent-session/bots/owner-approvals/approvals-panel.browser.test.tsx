import React, { act } from "react";
import { createRoot } from "react-dom/client";
import { expect, onTestFinished, test, vi } from "vitest";
import type {
  BotOwnerApprovalRow,
  BotOwnerApprovalsRequest,
  BotOwnerApprovalsResult,
} from "@getpaseo/protocol/bot-owner-approvals";
import { APPROVAL_ARRIVAL_GUARD_MS } from "@/features/safety/approval-arrival";
import { OwnerApprovalsPanel, type OwnerApprovalPorts } from "./approvals-panel";

vi.mock("react-i18next", () => ({ useTranslation: () => ({ t: (key: string) => key }) }));
vi.mock("react-native-unistyles", async () => {
  const { lightTheme } = await import("@/styles/theme");
  return {
    useUnistyles: () => ({ theme: lightTheme, rt: {} }),
    UnistylesRuntime: { themeName: "light", setTheme: () => undefined },
    StyleSheet: {
      create: (styles: Record<string, unknown> | ((value: typeof lightTheme) => unknown)) =>
        new Proxy(
          {},
          {
            get: (_target, key: string) =>
              (
                (typeof styles === "function" ? styles(lightTheme) : styles) as Record<
                  string,
                  unknown
                >
              )[key],
          },
        ),
    },
    withUnistyles: (Component: React.ElementType) =>
      function Themed(props: object) {
        return <Component {...props} />;
      },
  };
});

const row: BotOwnerApprovalRow = {
  id: "a1",
  kind: "resume_runtime",
  targetBotId: null,
  summary: "Resume Bots",
  createdAt: 1,
  expiresAt: 2,
};

const HOSTS = [
  { hostId: "new", name: "Primary", online: true },
  { hostId: "old", name: "Previous-version", online: true },
  { hostId: "off", name: "Offline", online: false },
];

function makePorts(request: OwnerApprovalPorts["request"]): OwnerApprovalPorts {
  return { supported: (id) => id === "new", request };
}

async function mount(rows: BotOwnerApprovalRow[]) {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  let pending = rows;
  const request = vi.fn(
    async (_hostId: string, query: BotOwnerApprovalsRequest): Promise<BotOwnerApprovalsResult> => {
      if (query.action === "decide") {
        pending = pending.filter((entry) => entry.id !== query.approvalId);
        return {
          approvals: pending,
          outcome: query.decision === "approve" ? "approved" : "declined",
        };
      }
      return { approvals: pending, outcome: null };
    },
  );
  const container = document.createElement("div");
  document.body.append(container);
  const root = createRoot(container);
  onTestFinished(() => {
    act(() => root.unmount());
    container.remove();
  });
  const ports = makePorts(request);
  await act(async () => {
    root.render(<OwnerApprovalsPanel hosts={HOSTS} ports={ports} />);
  });
  // A row that has just appeared ignores taps (the arrival guard).
  await act(() => new Promise((resolve) => setTimeout(resolve, APPROVAL_ARRIVAL_GUARD_MS + 50)));
  return { container, request };
}

test("lists a pending request and applies it only after the owner presses Approve", async () => {
  const { container, request } = await mount([row]);
  expect(container.textContent).toContain("Resume Bots");
  expect(request).toHaveBeenCalledTimes(1);
  expect(request).toHaveBeenCalledWith("new", { action: "list" });
  const approve = [...container.querySelectorAll("[role=button], button")].find(
    (node) => node.textContent === "botsActions.approve",
  ) as HTMLElement;
  await act(async () => approve.click());
  expect(request).toHaveBeenCalledWith("new", {
    action: "decide",
    approvalId: "a1",
    decision: "approve",
  });
  expect(container.textContent).not.toContain("Resume Bots");
});

test("skips hosts that are offline or lack owner approvals and renders nothing when empty", async () => {
  const { container, request } = await mount([]);
  expect(request.mock.calls.map((call) => call[0])).toEqual(["new"]);
  expect(container.querySelector("[data-testid=owner-approvals]")).toBeNull();
});

test("offered answers: Allow once and Deny first, the standing allows under More choices", async () => {
  const { container, request } = await mount([
    { ...row, answers: ["once", "conversation", "always"] } as BotOwnerApprovalRow,
  ]);
  const ids = () =>
    [...container.querySelectorAll('[data-testid^="owner-approval-answer-"]')]
      .map((node) => node.getAttribute("data-testid")!.replace("owner-approval-answer-", ""))
      .filter((name) => ["once", "conversation", "always", "deny"].includes(name));
  expect(ids()).toEqual(["once", "deny"]);
  const toggle = container.querySelector<HTMLElement>(
    '[data-testid="owner-approval-answer-more"]',
  )!;
  expect(toggle.getAttribute("aria-expanded")).toBe("false");
  await act(async () => toggle.click());
  expect(ids()).toEqual(["once", "deny", "conversation", "always"]);
  await act(async () =>
    container.querySelector<HTMLElement>('[data-testid="owner-approval-answer-always"]')!.click(),
  );
  expect(request).toHaveBeenCalledWith("new", {
    action: "decide",
    approvalId: "a1",
    decision: "approve",
    answer: "always",
  });
});
