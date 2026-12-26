import { expect, test, vi } from "vitest";
import { DaemonClient } from "./daemon-client.js";

test("the cover request is one plain correlated request per call", async () => {
  const client = Object.create(DaemonClient.prototype) as DaemonClient;
  const send = vi.fn().mockResolvedValue({
    requestId: "r",
    result: { status: "applied", active: true },
  });
  Object.assign(client, { sendNamespacedCorrelatedSessionRequest: send });
  const response = await client.setDesktopPrivacyCurtain({ sessionId: "s", action: "engage" });
  expect(response.result).toEqual({ status: "applied", active: true });
  expect(send).toHaveBeenCalledWith({
    message: {
      type: "stream.desktop.privacy-curtain.request",
      sessionId: "s",
      action: "engage",
    },
  });
});
