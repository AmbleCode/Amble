import { expect, test, vi } from "vitest";
import type pino from "pino";
import type { SessionOutboundMessage } from "../../../server/messages.js";
import { ModelDiscoverySession } from "./session.js";

function harness(discover: () => Promise<unknown>) {
  const messages: SessionOutboundMessage[] = [];
  const logger = { info: vi.fn(), warn: vi.fn(), error: vi.fn() } as unknown as pino.Logger;
  const session = new ModelDiscoverySession({
    host: { emit: (message) => messages.push(message) },
    logger,
    discovery: { discover: discover as never },
  });
  return { session, messages, logger };
}

test("emits candidates for the request id", async () => {
  const { session, messages } = harness(async () => ({
    candidates: [
      {
        id: "http://10.0.0.5:11434",
        address: "http://10.0.0.5:11434",
        baseUrl: "http://10.0.0.5:11434/v1",
        host: "10.0.0.5",
        port: 11434,
        provider: "ollama",
        location: "network",
        source: "lan",
        status: "reachable",
        modelCount: 1,
        modelIds: ["m"],
      },
    ],
    diagnostics: [],
    truncated: false,
    deadlineReached: false,
    scannedHosts: 1,
  }));
  await session.handleRequest({
    type: "modelserver.discovery.request",
    requestId: "r1",
    options: { lan: true },
  });
  expect(messages[0]).toMatchObject({
    type: "modelserver.discovery.response",
    payload: { requestId: "r1", scannedHosts: 1 },
  });
});

test("failure returns an empty bounded response without leaking the exception", async () => {
  const { session, messages, logger } = harness(async () => {
    throw new Error("Bearer secret-token http://private-host/prompt");
  });
  await session.handleRequest({
    type: "modelserver.discovery.request",
    requestId: "r2",
  });
  expect(messages).toEqual([
    {
      type: "modelserver.discovery.response",
      payload: {
        requestId: "r2",
        candidates: [],
        diagnostics: [
          {
            code: "MODEL_DISCOVERY_FAILED",
            message: "We couldn't search for model servers. Try again.",
          },
        ],
        truncated: false,
        deadlineReached: false,
        scannedHosts: 0,
      },
    },
  ]);
  expect(JSON.stringify(vi.mocked(logger.warn).mock.calls)).not.toContain("secret");
});
