import { describe, expect, it } from "vitest";
import { SendAgentMessageRequestSchema, CreateAgentRequestMessageSchema } from "./messages";

describe("optional per-request reasoning summaries", () => {
  const send = {
    type: "send_agent_message_request",
    requestId: "send",
    agentId: "agent",
    text: "Hello",
  };
  const create = {
    type: "create_agent_request",
    requestId: "create",
    config: { provider: "codex", cwd: "/tmp/project", thinkingOptionId: "xhigh" },
    initialPrompt: "Hello",
  };
  it.each(["auto", "none"])(
    "retains %s for an ordinary send and initial create",
    (reasoningSummary) => {
      expect(SendAgentMessageRequestSchema.parse({ ...send, reasoningSummary })).toMatchObject({
        reasoningSummary,
      });
      expect(CreateAgentRequestMessageSchema.parse({ ...create, reasoningSummary })).toMatchObject({
        reasoningSummary,
        config: { thinkingOptionId: "xhigh" },
      });
    },
  );
  it("retains omitted-field behavior for old clients", () => {
    expect(SendAgentMessageRequestSchema.parse(send)).not.toHaveProperty("reasoningSummary");
    expect(CreateAgentRequestMessageSchema.parse(create)).not.toHaveProperty("reasoningSummary");
  });
  it.each([true, "detailed", "enable", {}, null])(
    "rejects malformed summary preference %j",
    (reasoningSummary) => {
      expect(SendAgentMessageRequestSchema.safeParse({ ...send, reasoningSummary }).success).toBe(
        false,
      );
      expect(
        CreateAgentRequestMessageSchema.safeParse({ ...create, reasoningSummary }).success,
      ).toBe(false);
    },
  );
});
