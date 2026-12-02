import { describe, expect, test } from "vitest";
import type {
  PaseoToolConfig,
  PaseoToolExecutionContext,
  PaseoToolResult,
} from "../../../server/agent/tools/types.js";
import type { IntegrationContextResult, IntegrationContextService } from "./service.js";
import { INTEGRATIONS_GET_CONTEXT_TOOL, registerIntegrationContextTools } from "./tools.js";

interface RegisteredTool {
  name: string;
  config: PaseoToolConfig;
  handler: (
    // eslint-disable-next-line @typescript-eslint/no-explicit-any -- Mirrors the catalog registration boundary.
    input: any,
    context: PaseoToolExecutionContext,
  ) => Promise<PaseoToolResult>;
}

function registerWith(service: IntegrationContextService): RegisteredTool[] {
  const tools: RegisteredTool[] = [];
  registerIntegrationContextTools({
    registerTool: (name, config, handler) => {
      tools.push({ name, config, handler });
    },
    service,
  });
  return tools;
}

function stubService(result: IntegrationContextResult): IntegrationContextService {
  return { resolve: async () => result };
}

describe("registerIntegrationContextTools", () => {
  test("registers the message context tool", () => {
    const tools = registerWith(
      stubService({ status: "unavailable", code: "unsupported_link", message: "no" }),
    );

    expect(tools.map((tool) => tool.name)).toEqual([INTEGRATIONS_GET_CONTEXT_TOOL]);
  });

  test("returns the thread markdown when the link resolves", async () => {
    const tools = registerWith(
      stubService({
        status: "resolved",
        document: {
          provider: "slack",
          url: "https://acme.slack.com/archives/C0123456789/p1700000000123456",
          title: "Slack thread in channel C0123456789",
          markdown: "**@U00000001**: Ship it",
          messageCount: 1,
          truncated: false,
        },
      }),
    );
    const tool = tools[0];
    if (!tool) {
      throw new Error("tool was not registered");
    }

    const result = await tool.handler(
      { url: "https://acme.slack.com/archives/C0123456789/p1700000000123456" },
      {},
    );

    expect(result.isError).toBeUndefined();
    expect(result.content[0]?.text).toBe("**@U00000001**: Ship it");
    expect(result.structuredContent).toMatchObject({ provider: "slack", messageCount: 1 });
  });

  test("returns the typed denial as an error result", async () => {
    const tools = registerWith(
      stubService({
        status: "unavailable",
        code: "not_connected",
        message: "Slack is not connected on this host.",
        provider: "slack",
      }),
    );
    const tool = tools[0];
    if (!tool) {
      throw new Error("tool was not registered");
    }

    const result = await tool.handler(
      { url: "https://acme.slack.com/archives/C0123456789/p1700000000123456" },
      {},
    );

    expect(result.isError).toBe(true);
    expect(result.structuredContent).toEqual({ code: "not_connected", provider: "slack" });
    expect(result.content[0]?.text).toBe("Slack is not connected on this host.");
  });
});
