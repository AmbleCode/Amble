import { expect, test } from "vitest";
import { workspaceScriptInput } from "./terminal-input.js";

test("Windows services terminate their owned shell after the command", () => {
  expect(
    workspaceScriptInput({ command: 'node "app server.mjs"', service: true, platform: "win32" }),
  ).toBe('node "app server.mjs" & exit\r');
});

test("ordinary Windows scripts retain the reusable terminal", () => {
  expect(
    workspaceScriptInput({ command: "npm run build", service: false, platform: "win32" }),
  ).toBe("npm run build\r");
});

test.each(["linux", "darwin"] as const)("leaves %s shell syntax unchanged", (platform) => {
  expect(workspaceScriptInput({ command: "npm run dev", service: true, platform })).toBe(
    "npm run dev\r",
  );
});
