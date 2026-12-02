import { describe, expect, it } from "vitest";
import { FocusViewArgsSchema, ViewFocusRegionSchema } from "./view-focus.js";
import { BrowserAutomationExecuteRequestSchema } from "./rpc-schemas.js";

describe("view focus contracts", () => {
  it.each([
    { x: -0.1, y: 0, width: 1, height: 1 },
    { x: 0.8, y: 0, width: 0.3, height: 1 },
    { x: 0, y: 0.9, width: 1, height: 0.2 },
    { x: 0, y: 0, width: 0, height: 1 },
    { x: NaN, y: 0, width: 1, height: 1 },
    { x: 0, y: 0, width: Infinity, height: 1 },
    { x: 0, y: 0, width: 1, height: 1, click: true },
  ])("rejects invalid regions %j", (region) => {
    expect(ViewFocusRegionSchema.safeParse(region).success).toBe(false);
  });
  it("requires an exact target and one operation", () => {
    for (const args of [
      { targetId: "" },
      { targetId: "x", url: "file:///secret" },
      { targetId: "x", ref: "canvas" },
      { targetId: "x", ref: "@e1", url: "https://example.com" },
      { targetId: "x", click: true },
    ]) {
      expect(FocusViewArgsSchema.safeParse(args).success).toBe(false);
    }
  });
  it("parses additive commands in the real envelope", () => {
    const result = BrowserAutomationExecuteRequestSchema.parse({
      type: "browser.automation.execute.request",
      requestId: "r",
      workspaceId: "w",
      command: {
        command: "focus_view",
        args: { targetId: "desktop:1", region: { x: 0.2, y: 0.2, width: 0.5, height: 0.5 } },
      },
    });
    expect(result.command.command).toBe("focus_view");
  });
});
