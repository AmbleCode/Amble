import { describe, expect, it } from "vitest";
import type { PaseoToolDefinition } from "../../../../server/agent/tools/types.js";
import { createFakeDesktop } from "../bot-isolation/index.js";
import { registerBotDesktopTool } from "./desktop-tool.js";

function setup(botId: string | null = "bot-a") {
  const desktop = createFakeDesktop();
  const inputs: unknown[] = [];
  const session = {
    ...desktop,
    act: async (id: string, input: unknown) => {
      inputs.push([id, input]);
      return true;
    },
  };
  let handler!: PaseoToolDefinition["handler"];
  registerBotDesktopTool(
    "agent-1",
    { session, resolve: async () => botId, wait: async () => undefined },
    (_name, _config, registered) => {
      handler = registered;
    },
  );
  const call = (input: object) => handler(input as never, {} as never);
  return { call, desktop, inputs };
}

describe("bot desktop tool", () => {
  it("starts, looks and stops the Bot's own desktop", async () => {
    const { call, desktop } = setup();
    await call({ action: "start" });
    expect(await call({ action: "screenshot" })).toMatchObject({
      content: [{ type: "image", mimeType: "image/png" }],
    });
    await call({ action: "stop" });
    expect(desktop.calls).toEqual(["ensure:bot-a", "preview:bot-a", "stop:bot-a"]);
  });

  it.each([
    [
      { action: "open", url: "https://example.com" },
      { type: "launch", url: "https://example.com" },
    ],
    [
      { action: "click", x: 3, y: 4 },
      { type: "click", x: 3, y: 4, button: "left" },
    ],
    [
      { action: "type", text: "hello" },
      { type: "text", text: "hello" },
    ],
    [
      { action: "key", key: "ctrl+l" },
      { type: "key", key: "ctrl+l" },
    ],
    [
      { action: "scroll", deltaY: 300 },
      { type: "scroll", x: 640, y: 400, deltaY: 300 },
    ],
  ])("sends %j", async (args, input) => {
    const { call, inputs } = setup();
    expect((await call(args)).isError).toBeFalsy();
    expect(inputs).toEqual([["bot-a", input]]);
  });

  it.each([
    { action: "click" },
    { action: "type" },
    { action: "key", key: "--help" },
    { action: "open" },
  ])("sends nothing for %j", async (args) => {
    const { call, inputs } = setup();
    expect((await call(args)).isError).toBe(true);
    expect(inputs).toEqual([]);
  });

  it.each(["start", "screenshot", "stop", "click"])(
    "%s is refused without the grant",
    async (action) => {
      const { call, desktop, inputs } = setup(null);
      expect((await call({ action, x: 1, y: 1 })).isError).toBe(true);
      expect(desktop.calls).toEqual([]);
      expect(inputs).toEqual([]);
    },
  );

  it("reports why a desktop could not start", async () => {
    const { call, desktop } = setup();
    desktop.setUnavailable("NO_ENTITLEMENT");
    expect(await call({ action: "start" })).toMatchObject({
      isError: true,
      content: [{ text: "NO_ENTITLEMENT" }],
    });
  });
});
