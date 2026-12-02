import { describe, expect, test } from "vitest";
import { z } from "zod";
import { generateMessageDefaultsModule } from "../../scripts/extract-message-defaults.mjs";

const generate = (inbound) =>
  generateMessageDefaultsModule({
    sessionOutboundMessageOptions: [],
    sessionInboundMessageOptions: inbound,
    helloRejectedReasons: [],
    agentSnapshotPayloadSchema: z.object({}),
    legacySchemaTransformDefaults: new Map(),
  });

const branch = (type, operation, extra = {}) =>
  z.object({ type: z.literal(type), operation: z.literal(operation), ...extra });

describe("defaults tables for messages that are unions", () => {
  test("keeps one entry per message type and matches each branch by its literals", () => {
    const result = generate([
      z.discriminatedUnion("operation", [
        branch("local.publish", "start", { retries: z.number().default(3) }),
        branch("local.publish", "stop"),
      ]),
    ]);

    expect(result.inboundCount).toBe(1);
    expect(result.content).toContain('"local.publish": { k: "m"');
    expect(result.content).toContain('"operation":"start"');
  });

  test("refuses a union whose branches are different messages", () => {
    expect(() =>
      generate([z.discriminatedUnion("operation", [branch("a", "x"), branch("b", "y")])]),
    ).toThrow("Message union mixes types: a, b");
  });
});
