/** @vitest-environment jsdom */
import React from "react";
import { act, cleanup, render } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type {
  AgentFileDownloadTargetInput,
  AgentWorkflowTargetInput,
} from "@/features/agent-session/agent-workflow-navigation";
import { useAgentWorkspaceActions } from "./use-actions";

const fixture = vi.hoisted(() => ({
  workflow: null as AgentWorkflowTargetInput | null,
  downloadTarget: null as AgentFileDownloadTargetInput | null,
  filePort: vi.fn(),
}));
vi.mock("@/features/agent-session/agent-workflow-navigation", () => ({
  useAgentWorkflowTarget: (input: AgentWorkflowTargetInput) => {
    fixture.workflow = input;
  },
  useAgentFileDownloadTarget: (input: AgentFileDownloadTargetInput) => {
    fixture.downloadTarget = input;
  },
}));
vi.mock("@/hooks/use-file-download", () => ({ useFileDownload: fixture.filePort }));
vi.mock("@/stores/download-store", () => ({ useDownloadStore: fixture.filePort }));
afterEach(cleanup);
beforeEach(() => {
  fixture.workflow = null;
  fixture.downloadTarget = null;
  fixture.filePort.mockReset();
});
type Input = Parameters<typeof useAgentWorkspaceActions>[0];
function Harness({ input }: { input: Input }) {
  useAgentWorkspaceActions(input);
  return null;
}
function makeInput(overrides: Partial<Input> = {}): Input {
  return {
    serverId: "host",
    workspaceId: "workspace",
    agentId: "agent",
    workspaceRoot: "/project",
    authorityKey: "connection-one",
    active: true,
    current: () => true,
    openReview: vi.fn(),
    ...overrides,
  };
}

it("prepares the exact existing review and leaves file download unavailable", async () => {
  const options = makeInput();
  render(<Harness input={options} />);
  expect(fixture.workflow).toMatchObject({
    serverId: "host",
    workspaceId: "workspace",
    agentId: "agent",
    kind: "review-result",
    active: true,
  });
  expect(options.openReview).not.toHaveBeenCalled();
  act(() => {
    fixture.workflow?.open();
  });
  expect(options.openReview).toHaveBeenCalledTimes(1);
  expect(fixture.downloadTarget).toMatchObject({
    agentId: "agent",
    status: "unavailable",
    reason: "workflow_download_original_authority_unavailable",
  });
  expect(
    await fixture.downloadTarget!.requestDownload({ requestId: "one", path: "results/report.pdf" }),
  ).toEqual({ requestId: "one", status: "failed", code: "workflow_download_unavailable" });
  expect(fixture.filePort).not.toHaveBeenCalled();
});

it("fences review callbacks on revocation, changed scope, hidden panes and unmount", () => {
  let allowed = true;
  const options = makeInput({ current: () => allowed });
  const view = render(<Harness input={options} />);
  const retained = fixture.workflow!;
  allowed = false;
  expect(retained.open()).toBe(false);
  allowed = true;
  view.rerender(<Harness input={makeInput({ workspaceId: "other" })} />);
  expect(retained.open()).toBe(false);
  view.rerender(<Harness input={makeInput({ active: false, current: () => false })} />);
  expect(fixture.workflow?.open()).toBe(false);
  view.unmount();
  expect(retained.open()).toBe(false);
  expect(options.openReview).not.toHaveBeenCalled();
  expect(fixture.filePort).not.toHaveBeenCalled();
});
