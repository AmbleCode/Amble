/** @vitest-environment jsdom */
import React from "react";
import { cleanup, render } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import type { AgentWorkflowTargetInput } from "@/features/agent-session/agent-workflow-navigation";
import { AgentUndoWorkflowTarget } from "./undo-target";

const fixture = vi.hoisted(() => ({
  target: null as AgentWorkflowTargetInput | null,
  context: { serverId: "host", workspaceId: "workspace", agentId: "agent" } as null | {
    serverId: string;
    workspaceId: string;
    agentId: string;
  },
  active: true,
}));
vi.mock("@/features/agent-session/agent-workflow-navigation", () => ({
  useAgentWorkflowTarget: (input: AgentWorkflowTargetInput) => {
    fixture.target = input;
  },
}));
vi.mock("./conversation-context", () => ({
  useWorkspaceConversation: () => fixture.context,
}));
vi.mock("@/components/retained-panel", () => ({ useRetainedPanelActive: () => fixture.active }));
afterEach(cleanup);

const FIRST_MESSAGE = { serverId: "host", agentId: "agent", messageId: "message-one" };
const SECOND_MESSAGE = { ...FIRST_MESSAGE, messageId: "message-two" };

it("binds Undo choices to the visible exact conversation and message", () => {
  fixture.active = true;
  fixture.context = { serverId: "host", workspaceId: "workspace", agentId: "agent" };
  const open = vi.fn(() => true);
  const view = render(<AgentUndoWorkflowTarget identity={FIRST_MESSAGE} available open={open} />);
  const first = fixture.target!;
  expect(first).toMatchObject({
    workspaceId: "workspace",
    agentId: "agent",
    kind: "undo",
    active: true,
  });
  expect(open).not.toHaveBeenCalled();
  expect(first.open()).toBe(true);
  view.rerender(<AgentUndoWorkflowTarget identity={SECOND_MESSAGE} available open={open} />);
  expect(first.open()).toBe(false);
  fixture.context = { serverId: "other", workspaceId: "workspace", agentId: "agent" };
  view.rerender(<AgentUndoWorkflowTarget identity={FIRST_MESSAGE} available open={open} />);
  expect(fixture.target?.active).toBe(false);
  expect(fixture.target?.open()).toBe(false);
  view.unmount();
  expect(first.open()).toBe(false);
  expect(open).toHaveBeenCalledTimes(1);
});
