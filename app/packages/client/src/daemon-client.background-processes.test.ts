import { expect, test, vi } from "vitest";
import { DaemonClient } from "./daemon-client";
import { leanProtocolCodec } from "./daemon-protocol-codec-lean";

test("old host gate sends no unknown list or stop operation", async () => {
  const sendCorrelatedRequest = vi.fn();
  const client = Object.assign(Object.create(DaemonClient.prototype), {
    lastServerInfoMessage: { features: {} },
    sendCorrelatedRequest,
  });
  await expect(client.getBackgroundProcesses("a")).rejects.toThrow("UNSUPPORTED");
  await expect(client.stopBackgroundProcess("a", "id", "revision")).rejects.toThrow("UNSUPPORTED");
  expect(sendCorrelatedRequest).not.toHaveBeenCalled();
});
test("new host correlation retains agent/id/revision and never queues a stop", async () => {
  const snapshot = {
    state: "ready",
    revision: "r",
    items: [{ id: "opaque", label: "Shell command", canStop: true }],
  };
  const sendCorrelatedRequest = vi.fn(async (input: { responseType: string }) =>
    input.responseType === "agent.background_processes.response"
      ? { snapshot, error: null }
      : { state: "requested", error: null },
  );
  const client = Object.assign(Object.create(DaemonClient.prototype), {
    lastServerInfoMessage: { features: { backgroundProcesses: true } },
    // The client builds requests through its wire codec, which a prototype-only stand-in lacks.
    codec: leanProtocolCodec,
    createRequestId: () => "request",
    sendCorrelatedRequest,
  });
  expect(await client.getBackgroundProcesses("a")).toBe(snapshot);
  expect(await client.stopBackgroundProcess("a", "opaque", "r")).toBe("requested");
  expect(sendCorrelatedRequest.mock.calls[1]![0]).toMatchObject({
    message: {
      type: "agent.background_process.stop.request",
      agentId: "a",
      id: "opaque",
      revision: "r",
    },
    options: { skipQueue: true },
  });
});
