import { describe, expect, it } from "vitest";
import { scriptsFromListReply } from "./script-list-response";

describe("authorized script list reply", () => {
  it("accepts the selected workspace's current command definitions", () => {
    const scripts = [
      {
        scriptName: "desktop-test-2",
        type: "service" as const,
        hostname: "desktop-test-2",
        port: 8088,
        proxyUrl: null,
        lifecycle: "running" as const,
        health: "healthy" as const,
        exitCode: null,
        terminalId: "terminal-1",
      },
    ];
    expect(
      scriptsFromListReply({ requestId: "r", workspaceId: "w", scripts, error: null }, "w"),
    ).toBe(scripts);
  });

  it("rejects denied, missing, and cross-workspace responses", () => {
    expect(() =>
      scriptsFromListReply({ requestId: "r", workspaceId: "w", error: "PERMISSION_DENIED" }, "w"),
    ).toThrow("PERMISSION_DENIED");
    expect(() =>
      scriptsFromListReply({ requestId: "r", workspaceId: "other", scripts: [], error: null }, "w"),
    ).toThrow("unavailable");
    expect(() =>
      scriptsFromListReply({ requestId: "r", workspaceId: "w", error: null }, "w"),
    ).toThrow("unavailable");
  });
});
