import { expect, test, vi } from "vitest";
import { DaemonClient } from "./daemon-client.js";

test("an older host receives no environment lifecycle request", async () => {
  const socket = vi.fn();
  const client = new DaemonClient({
    url: "ws://127.0.0.1:1/ws",
    clientId: "environments-old-peer",
    webSocketFactory: socket,
  });
  await expect(
    client.workspaceEnvironments(
      { projectId: "approved-project", workspaceId: "approved-workspace" },
      { kind: "list" },
    ),
  ).rejects.toMatchObject({ code: "ENVIRONMENT_UNAVAILABLE" });
  expect(socket).not.toHaveBeenCalled();
});

test("an older host receives no board or cleanup mutation", async () => {
  const socket = vi.fn();
  const client = new DaemonClient({
    url: "ws://127.0.0.1:1/ws",
    clientId: "board-old-peer",
    webSocketFactory: socket,
  });
  await expect(
    client.workspaceBoard({
      type: "workspace_board_request",
      requestId: "board",
      action: { op: "snapshot", projectId: "project" },
    }),
  ).rejects.toThrow("WORKSPACE_BOARD_UNAVAILABLE");
  await expect(client.scanWorkspaceCleanup({ requestId: "scan" })).rejects.toMatchObject({
    code: "WORKSPACE_CLEANUP_UNAVAILABLE",
  });
  await expect(
    client.removeWorkspaceCleanup({
      requestId: "remove",
      confirm: true,
      selections: [{ workspaceId: "workspace", fingerprint: "reviewed" }],
    }),
  ).rejects.toMatchObject({ code: "WORKSPACE_CLEANUP_UNAVAILABLE" });
  expect(socket).not.toHaveBeenCalled();
});
