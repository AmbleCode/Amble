import { describe, expect, it, vi } from "vitest";
import { registerServiceConnectionTools } from "./tools.js";
import type {
  PaseoToolResult,
  PaseoToolExecutionContext,
} from "../../../server/agent/tools/types.js";
import type { ServiceConnectionsService } from "./service.js";
import { connectionFixture } from "./test-fixtures.js";
import { createOAuthCredentialStore } from "./oauth/storage.js";

type ToolHandler = (input: unknown, context: PaseoToolExecutionContext) => Promise<PaseoToolResult>;

function captureTools(options: { service: ServiceConnectionsService; assertCurrent: () => void }) {
  const handlers = new Map<string, ToolHandler>();
  registerServiceConnectionTools({
    service: options.service,
    assertCurrent: options.assertCurrent,
    registerTool: (name, config, callback) => {
      expect(config.inputSchema).toHaveProperty("safeParse");
      handlers.set(name, callback);
    },
  });
  return handlers;
}

function textOf(result: PaseoToolResult): string {
  const [first] = result.content;
  return first?.type === "text" ? first.text : "";
}

describe("agent connection context", () => {
  const fixture = connectionFixture();
  it("returns public metadata, bounds its capabilities, and retains an original-caller egress guard", async () => {
    const home = fixture.home();
    createOAuthCredentialStore(home).write("gmail", {
      accessToken: "sensitive-tool-access-secret",
      refreshToken: "sensitive-tool-refresh-secret",
      expiresAt: Date.now() + 3600000,
      scopes: [],
      connectedAt: "2026-10-31T12:00:00.000Z",
    });
    const service = fixture.service({
      paseoHome: home,
      clients: {},
      isAuthorized: () => true,
    });
    let allowed = true;
    const assertCurrent = () => {
      if (!allowed) throw new Error("denied");
    };
    const handlers = captureTools({ service, assertCurrent });
    const handler = handlers.get("connections_get_context")!;
    const guard = vi.fn();
    const result = await handler({}, { retainOutputGuard: guard });
    expect(result.isError).not.toBe(true);
    expect(JSON.stringify(result)).toContain("connections_read");
    expect(JSON.stringify(result)).not.toContain("accessToken");
    expect(JSON.stringify(result)).not.toContain("sensitive-tool-");
    expect(JSON.stringify(result)).toContain('"status":"connected"');
    expect(guard).toHaveBeenCalledWith(result, expect.any(Function));
    allowed = false;
    expect(() => guard.mock.calls[0][1]()).toThrow("denied");
    await expect(handler({}, {})).rejects.toThrow("denied");
  });

  it("tells the agent each operation's params, and names the ones it left out", async () => {
    const home = fixture.home();
    createOAuthCredentialStore(home).write("google-calendar", {
      accessToken: "synthetic",
      expiresAt: Date.now() + 3600000,
      scopes: [],
      connectedAt: "2026-10-31T12:00:00.000Z",
    });
    const fetchImpl = vi.fn<typeof fetch>();
    const service = fixture.service({
      paseoHome: home,
      clients: {},
      isAuthorized: () => true,
      fetchImpl,
    });
    const handlers = captureTools({ service, assertCurrent: () => {} });
    const context = JSON.parse(textOf(await handlers.get("connections_get_context")!({}, {})));
    expect(context.operations).toEqual({
      "google-calendar": ["list_events(timeMin, timeMax, maxResults?)", "get_event(eventId)"],
    });
    const result = await handlers.get("connections_read")!(
      { providerId: "google-calendar", operation: "list_events" },
      {},
    );
    expect(JSON.parse(textOf(result))).toEqual({
      status: "error",
      code: "invalid_input",
      message: "Missing: timeMin, timeMax. Expected list_events(timeMin, timeMax, maxResults?).",
    });
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it("refuses an operation the service does not expose without a provider call", async () => {
    const service = fixture.service({
      paseoHome: fixture.home(),
      clients: {},
      isAuthorized: () => true,
    });
    const handlers = captureTools({ service, assertCurrent: () => {} });
    const read = handlers.get("connections_read")!;
    const guard = vi.fn();
    const result = await read(
      { providerId: "gmail", operation: "not_a_real_operation" },
      { retainOutputGuard: guard },
    );
    expect(result.isError).toBe(true);
    expect(JSON.parse(textOf(result))).toMatchObject({
      status: "error",
      code: "unsupported_operation",
    });
    expect(guard).toHaveBeenCalledWith(result, expect.any(Function));
  });

  it("reports a service that is not connected without contacting the provider", async () => {
    const service = fixture.service({
      paseoHome: fixture.home(),
      clients: { google: { clientId: "test" } },
      isAuthorized: () => true,
    });
    const handlers = captureTools({ service, assertCurrent: () => {} });
    const read = handlers.get("connections_read")!;
    const result = await read({ providerId: "gmail", operation: "search_mail" }, {});
    expect(result.isError).toBe(true);
    expect(JSON.parse(textOf(result))).toMatchObject({ status: "error", code: "not_connected" });
  });
});
