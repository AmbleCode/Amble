import { expect, test, vi } from "vitest";
import type pino from "pino";
import type { SessionOutboundMessage } from "../../messages.js";
import type { AiGatewayEnvironment } from "../../features/routing/ai-gateway/index.js";
import { AiGatewaySession } from "./session.js";

function harness(environment: AiGatewayEnvironment) {
  const messages: SessionOutboundMessage[] = [];
  const logger = { error: vi.fn() } as unknown as pino.Logger;
  const session = new AiGatewaySession({
    host: { emit: (message) => messages.push(message) },
    logger,
    environment,
  });
  return { session, messages };
}

test("answers a probe request with the gateway model list", async () => {
  const { session, messages } = harness({
    async request() {
      return {
        status: 200,
        body: JSON.stringify({
          data: [
            {
              id: "auto",
              context_length: 1048576,
              capabilities: { reasoning: true },
            },
            { id: "auto/coding" },
          ],
        }),
      };
    },
  });

  await session.handleProbeRequest({
    type: "aigateway.probe.request",
    baseUrl: "http://127.0.0.1:20128",
    requestId: "r1",
  });

  expect(messages[0]).toMatchObject({
    type: "aigateway.probe.response",
    payload: {
      status: "reachable",
      resolvedBaseUrl: "http://127.0.0.1:20128/v1",
      // Internal gateway metadata stays out of the wire contract.
      models: [{ id: "auto" }, { id: "auto/coding" }],
      modelsTruncated: false,
      error: null,
      requestId: "r1",
    },
  });
});

test("answers an unreachable gateway without throwing", async () => {
  const { session, messages } = harness({
    async request() {
      throw new Error("connect ECONNREFUSED");
    },
  });

  await session.handleProbeRequest({
    type: "aigateway.probe.request",
    baseUrl: "http://127.0.0.1:20128",
    requestId: "r2",
  });

  expect(messages[0]).toMatchObject({
    type: "aigateway.probe.response",
    payload: { status: "unreachable", models: [], requestId: "r2" },
  });
});
