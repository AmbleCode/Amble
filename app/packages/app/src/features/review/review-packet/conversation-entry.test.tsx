/** @vitest-environment jsdom */
import { act, cleanup, fireEvent, render } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { ReviewEntryInput } from "./entry-state";
import { ConversationReviewEntry } from "./conversation-entry";
import { WorkspaceReviewProvider, type ReviewConversationTarget } from "./workspace-entry";

const fixture = vi.hoisted(() => ({
  agent: null as
    | (NonNullable<ReviewEntryInput["agent"]> & { workspaceId: string; cwd: string })
    | null,
  permission: true,
  active: true,
  connected: true,
  turnActive: false,
}));
vi.mock("@/stores/session-store", () => ({
  useSessionStore: Object.assign(
    (select: (state: unknown) => unknown) =>
      select({
        sessions: {
          host: {
            agents: new Map([["agent", fixture.agent]]),
            serverInfo: { permissions: fixture.permission ? ["workspace.write"] : [] },
          },
        },
      }),
    {
      getState: () => ({
        sessions: {
          host: {
            agents: new Map([["agent", fixture.agent]]),
            serverInfo: { permissions: fixture.permission ? ["workspace.write"] : [] },
          },
        },
      }),
    },
  ),
  selectAgentTurnPresentation: () => ({ isActive: fixture.turnActive }),
}));
vi.mock("@/runtime/host-runtime", () => ({
  useHostRuntimeConnectionStatus: () => (fixture.connected ? "online" : "offline"),
  getHostRuntimeStore: () => ({
    getSnapshot: () => ({ connectionStatus: fixture.connected ? "online" : "offline" }),
  }),
}));
vi.mock("@/components/retained-panel", () => ({ useRetainedPanelActive: () => fixture.active }));
// Behavior test only; responsive appearance uses shipped controls in the browser suite.
vi.mock("@/components/ui/button", () => ({
  Button: ({
    children,
    disabled,
    onPress,
  }: {
    children: ReactNode;
    disabled: boolean;
    onPress(): void;
  }) => (
    <button type="button" disabled={disabled} onClick={onPress}>
      {children}
    </button>
  ),
}));

const target = { serverId: "host", workspaceId: "workspace", agentId: "agent" };
const onOpen = vi.fn();
function tree(
  current: ReviewConversationTarget | null = target,
  synchronized = true,
  focused = true,
) {
  return (
    <WorkspaceReviewProvider target={current} active onOpen={onOpen}>
      <ConversationReviewEntry
        {...target}
        cwd="/project"
        focused={focused}
        synchronized={synchronized}
      />
    </WorkspaceReviewProvider>
  );
}
beforeEach(() => {
  Object.assign(fixture, {
    permission: true,
    active: true,
    connected: true,
    turnActive: false,
    agent: {
      status: "idle",
      archivedAt: null,
      lastUserMessageAt: new Date(1),
      pendingPermissions: [],
      workspaceId: "workspace",
      cwd: "/project",
    },
  });
  onOpen.mockClear();
});
afterEach(cleanup);

it("offers the same review after attention acknowledgement, including a failed turn", () => {
  fixture.agent!.status = "error";
  const view = render(tree());
  fireEvent.click(view.getByRole("button", { name: "Review result" }));
  expect(onOpen).toHaveBeenCalledOnce();
});

it("explains disconnected and synchronizing history without implying test readiness", () => {
  fixture.connected = false;
  const view = render(tree());
  const isDisabled = () => {
    const button = view.getByRole("button");
    if (!(button instanceof HTMLButtonElement)) throw new Error("Expected a review button");
    return button.disabled;
  };
  expect(view.getByText("Reconnect this computer to review the result.")).toBeTruthy();
  expect(isDisabled()).toBe(true);
  fixture.connected = true;
  view.rerender(tree(target, false));
  expect(view.getByText(/Conversation is updating/)).toBeTruthy();
  expect(isDisabled()).toBe(true);
  view.rerender(tree());
  expect(isDisabled()).toBe(false);
});

it("rechecks a pending send or revoked access between rendering and clicking", () => {
  const view = render(tree());
  fixture.turnActive = true;
  fireEvent.click(view.getByRole("button"));
  fixture.turnActive = false;
  fixture.permission = false;
  fireEvent.click(view.getByRole("button"));
  expect(onOpen).not.toHaveBeenCalled();
});

it("removes the entry for a background pane, scope replacement, active turn or app-only access", () => {
  const view = render(tree());
  for (const replacement of [
    { ...target, serverId: "other" },
    { ...target, workspaceId: "other" },
    { ...target, agentId: "other" },
  ]) {
    view.rerender(tree(replacement));
    expect(view.queryByRole("button")).toBeNull();
  }
  view.rerender(tree(target, true, false));
  expect(view.queryByRole("button")).toBeNull();
  fixture.turnActive = true;
  view.rerender(tree());
  expect(view.queryByRole("button")).toBeNull();
  fixture.turnActive = false;
  fixture.permission = false;
  act(() => view.rerender(tree()));
  expect(view.queryByRole("button")).toBeNull();
});
