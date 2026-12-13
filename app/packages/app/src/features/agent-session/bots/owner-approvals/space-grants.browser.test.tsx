import React, { act } from "react";
import { createRoot } from "react-dom/client";
import { expect, onTestFinished, test, vi } from "vitest";
import type {
  BotOwnerApprovalRow,
  BotOwnerApprovalsRequest,
  BotOwnerApprovalsResult,
} from "@getpaseo/protocol/bot-owner-approvals";
import { PendingSpaceGrantActions, useSpaceGrants, type SpaceGrantPorts } from "./space-grants";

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

const waiting: BotOwnerApprovalRow = {
  id: "a1",
  kind: "grant_space",
  targetBotId: "scout",
  summary: "Let Scout use Notes",
  createdAt: 1,
  expiresAt: 2,
  spaceGrant: { botId: "scout", spaceIds: ["notes"], fromSettings: true },
};

function Probe({ ports }: { ports: SpaceGrantPorts }) {
  const grants = useSpaceGrants("scout", ports);
  const grant = grants.pending.get("notes");
  return grant ? (
    <PendingSpaceGrantActions grant={grant} busy={grants.busy} onDecide={grants.decide} />
  ) : null;
}

test("a waiting Space shows as pending and is approved from the same screen", async () => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  let rows = [waiting];
  const request = vi.fn(
    async (_hostId: string, input: BotOwnerApprovalsRequest): Promise<BotOwnerApprovalsResult> => {
      if (input.action === "decide") rows = [];
      return { approvals: rows, outcome: input.action === "decide" ? "approved" : null };
    },
  );
  const decided = vi.fn();
  const ports: SpaceGrantPorts = {
    hostIds: ["host", "old"],
    supported: (id) => id === "host",
    request,
    decided,
  };
  const container = document.createElement("div");
  document.body.appendChild(container);
  const root = createRoot(container);
  onTestFinished(() => {
    act(() => root.unmount());
    container.remove();
    vi.unstubAllGlobals();
  });
  await act(async () => root.render(<Probe ports={ports} />));
  const find = (id: string) => container.querySelector<HTMLElement>(`[data-testid="${id}"]`);
  await vi.waitFor(() => expect(find("space-grant-pending")).not.toBeNull());
  expect(find("space-grant-pending")?.textContent).toContain("botsActions.spaceWaiting");

  await act(async () => find("space-grant-approve")!.click());
  await vi.waitFor(() => expect(find("space-grant-pending")).toBeNull());
  expect(request).toHaveBeenCalledWith("host", {
    action: "decide",
    approvalId: "a1",
    decision: "approve",
  });
  expect(decided).toHaveBeenCalledWith("host");
  expect(request.mock.calls.every(([hostId]) => hostId === "host")).toBe(true);
});
