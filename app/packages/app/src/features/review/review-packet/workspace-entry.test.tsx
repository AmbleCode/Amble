/** @vitest-environment jsdom */
import { useEffect } from "react";
import { act, cleanup, render } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import {
  WorkspaceReviewProvider,
  sameReviewConversation,
  useWorkspaceReviewEntry,
  type ReviewConversationTarget,
} from "./workspace-entry";

afterEach(cleanup);

it("matches all three conversation identities", () => {
  const target = { serverId: "host", workspaceId: "workspace", agentId: "agent" };
  expect(sameReviewConversation(null, target)).toBe(false);
  expect(sameReviewConversation(target, target)).toBe(true);
  for (const field of ["serverId", "workspaceId", "agentId"] as const)
    expect(sameReviewConversation({ ...target, [field]: "other" }, target)).toBe(false);
});

it("uses the existing opener and rejects a retained callback after scope replacement", () => {
  const target: ReviewConversationTarget = {
    serverId: "host",
    workspaceId: "workspace",
    agentId: "agent",
  };
  const captured: { open?: (target: ReviewConversationTarget) => void } = {};
  function Reader() {
    const entry = useWorkspaceReviewEntry();
    useEffect(() => {
      captured.open = entry?.open;
    }, [entry]);
    return null;
  }
  const onOpen = vi.fn();
  const tree = (current: ReviewConversationTarget, active = true) => (
    <WorkspaceReviewProvider target={current} active={active} onOpen={onOpen}>
      <Reader />
    </WorkspaceReviewProvider>
  );
  const view = render(tree(target));
  const retainedOpen = captured.open;
  const retained = () => retainedOpen?.(target);
  act(retained);
  expect(onOpen).toHaveBeenCalledTimes(1);
  view.rerender(tree({ ...target, workspaceId: "new-workspace" }));
  act(retained);
  expect(onOpen).toHaveBeenCalledTimes(1);
  view.rerender(tree(target, false));
  act(retained);
  expect(onOpen).toHaveBeenCalledTimes(1);
  view.unmount();
  act(retained);
  expect(onOpen).toHaveBeenCalledTimes(1);
});
