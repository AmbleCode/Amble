/** @vitest-environment jsdom */
import React from "react";
import { cleanup, render } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { AgentFileDownloadTargetInput } from "@/features/agent-session/agent-workflow-navigation";
import { useAgentWorkspaceActions } from "./use-actions";

const fixture = vi.hoisted(() => ({
  downloadTarget: null as AgentFileDownloadTargetInput | null,
  filePort: vi.fn(),
}));
vi.mock("@/features/agent-session/agent-workflow-navigation", () => ({
  useAgentFileDownloadTarget: (input: AgentFileDownloadTargetInput) => {
    fixture.downloadTarget = input;
  },
}));
vi.mock("@/hooks/use-file-download", () => ({ useFileDownload: fixture.filePort }));
vi.mock("@/stores/download-store", () => ({ useDownloadStore: fixture.filePort }));
afterEach(cleanup);
beforeEach(() => {
  fixture.downloadTarget = null;
  fixture.filePort.mockReset();
});
function Harness() {
  useAgentWorkspaceActions({
    serverId: "host",
    workspaceId: "workspace",
    agentId: "agent",
    active: true,
  });
  return null;
}

it("leaves file download unavailable", async () => {
  render(<Harness />);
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
