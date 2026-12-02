import { expect, test, vi } from "vitest";
import { DaemonClient } from "./daemon-client.js";
test("older event-responsibility peer has no workflow capability and receives no workflow request", async () => {
  const socket = vi.fn();
  const client = new DaemonClient({
    url: "ws://127.0.0.1:1/ws",
    clientId: "event-workflow-old-peer",
    webSocketFactory: socket,
  });
  vi.spyOn(client, "getLastServerInfoMessage").mockReturnValue({
    features: { eventResponsibilities: true },
  } as ReturnType<DaemonClient["getLastServerInfoMessage"]>);
  await expect(
    client.eventResponsibilityWorkflow(
      { projectId: "p", workspaceId: "w", scriptName: "s" },
      {
        action: "review",
        input: {
          conversationId: "reference",
          prompt: "repair",
          runningSeconds: 1,
          reportedCostUsd: null,
        },
      },
    ),
  ).rejects.toThrow("event_workflow_unavailable");
  expect(socket).not.toHaveBeenCalled();
});
