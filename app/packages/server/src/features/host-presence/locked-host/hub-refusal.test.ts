import { expect, test } from "vitest";
import type { SessionOutboundMessage } from "@getpaseo/protocol/messages";
import { ToolPolicyUnsupportedError } from "../../../server/agent/provider-options.js";
import { HubExecutionController } from "../../../server/hub/execution-controller.js";

test("an unsupported provider under an unattended create is refused with no fallback", async () => {
  const sent: SessionOutboundMessage[] = [];
  const controller = new HubExecutionController({
    agents: {
      create: async () => {
        throw new ToolPolicyUnsupportedError("pi");
      },
      control: async () => undefined,
      subscribe: () => () => undefined,
      invalidateAuthority: async () => undefined,
    },
    validateAgentConfiguration: async () => [],
    send: (message) => sent.push(message),
  });

  await controller.createAgent({
    type: "hub.execution.agent.create.request",
    requestId: "r1",
    executionId: "e1",
    provider: "pi",
    cwd: "/tmp",
    prompt: "fix it",
    toolPolicy: { preapproved: [{ server: "repo", tool: "write" }] },
  });

  expect(sent).toHaveLength(1);
  expect(sent[0]).toMatchObject({
    type: "hub.execution.agent.create.response",
    payload: {
      success: false,
      agentId: null,
      error: { code: "tool_policy_unsupported", provider: "pi" },
    },
  });
});
