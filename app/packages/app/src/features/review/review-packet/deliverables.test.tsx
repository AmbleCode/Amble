/** @vitest-environment jsdom */
import { cleanup, fireEvent, render } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import type { ReactNode } from "react";
import type { AgentArtifactsViewProps } from "@/features/agent-session/agent-artifacts";
import { ReviewDeliverables } from "./deliverables";

const artifacts = vi.hoisted(() => ({ available: true, render: vi.fn() }));
vi.mock("@/features/agent-session/agent-artifacts", () => ({
  useAgentArtifactsAvailable: () => artifacts.available,
  AgentArtifactsView: (props: AgentArtifactsViewProps) => {
    artifacts.render(props);
    return <span>Existing conversation files</span>;
  },
}));
vi.mock("@/components/ui/button", () => ({
  Button: ({
    children,
    trailing,
    disabled,
    onPress,
  }: {
    children: ReactNode;
    trailing?: ReactNode;
    disabled: boolean;
    onPress(): void;
  }) => (
    <button type="button" disabled={disabled} onClick={onPress}>
      {children}
      {trailing}
    </button>
  ),
}));
const target = { serverId: "host", workspaceId: "workspace", agentId: "agent" };
afterEach(() => {
  cleanup();
  artifacts.render.mockClear();
  artifacts.available = true;
});

it("mounts the existing artifact owner only after explicit disclosure with the exact conversation and file handoff", () => {
  const onOpenFile = vi.fn();
  const view = render(
    <ReviewDeliverables target={target} disabled={false} onOpenFile={onOpenFile} />,
  );
  expect(artifacts.render).not.toHaveBeenCalled();
  fireEvent.click(view.getByRole("button"));
  expect(artifacts.render).toHaveBeenLastCalledWith({
    serverId: "host",
    agentId: "agent",
    onOpenWorkspaceFile: onOpenFile,
  });
  view.rerender(<ReviewDeliverables target={target} disabled onOpenFile={onOpenFile} />);
  expect(view.queryByText("Existing conversation files")).toBeNull();
  const button = view.getByRole("button");
  if (!(button instanceof HTMLButtonElement)) throw new Error("Expected a disclosure button");
  expect(button.disabled).toBe(true);
});

it("offers no empty disclosure when the artifact owner reports no available files", () => {
  artifacts.available = false;
  const view = render(<ReviewDeliverables target={target} disabled={false} />);
  expect(view.queryByRole("button")).toBeNull();
  expect(artifacts.render).not.toHaveBeenCalled();
});
