/**
 * @vitest-environment jsdom
 */
import { act, useEffect, type ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { expect, test, vi } from "vitest";
import { ConversationFrame } from "./conversation-frame";

vi.mock("@/features/manager-suite/manager/project/index", () => ({
  ManagerConversation: ({ children }: { children: ReactNode }) => <div>{children}</div>,
  ManagerReturn: () => <span />,
}));

test("a draft's chat stays mounted when its first prompt creates the agent", async () => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  const mounted = vi.fn();
  const unmounted = vi.fn();
  function Timeline() {
    useEffect(() => {
      mounted();
      return unmounted;
    }, []);
    return <p>sent prompt</p>;
  }
  const container = document.createElement("div");
  const root = createRoot(container);
  const render = (agentId: string | undefined) =>
    act(async () =>
      root.render(
        <ConversationFrame serverId="host" workspaceId="ws" tabId="draft-tab" agentId={agentId}>
          <Timeline />
        </ConversationFrame>,
      ),
    );

  await render(undefined);
  const row = container.querySelector("p");
  await render("created");

  expect(container.querySelector("p")).toBe(row);
  expect(mounted).toHaveBeenCalledTimes(1);
  expect(unmounted).not.toHaveBeenCalled();
  await act(async () => root.unmount());
  vi.unstubAllGlobals();
});
