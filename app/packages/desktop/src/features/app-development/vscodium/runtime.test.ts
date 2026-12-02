import { expect, test, vi } from "vitest";
vi.mock("electron", () => ({ BrowserWindow: vi.fn(), session: {} }));
import { ideEnvironment, isIdeNavigation } from "./runtime.js";

test("engine inherits OS essentials without provider credentials or injection variables", () => {
  expect(
    ideEnvironment({
      PATH: "/bin",
      HOME: "/home/user",
      OPENAI_API_KEY: "secret",
      ANTHROPIC_AUTH_TOKEN: "secret",
      NODE_OPTIONS: "--require evil",
      ELECTRON_RUN_AS_NODE: "1",
      PASEO_TOKEN: "secret",
    }),
  ).toEqual({ PATH: "/bin", HOME: "/home/user" });
});
test("IDE navigation is limited to its exact authenticated loopback origin", () => {
  const origin = "http://127.0.0.1:23456";
  expect(isIdeNavigation(`${origin}/?folder=/work`, origin)).toBe(true);
  for (const url of [
    "http://127.0.0.1:23457",
    "http://127.0.0.1.evil.invalid:23456",
    "file:///home/user",
    "paseo://app",
    "https://example.com",
  ])
    expect(isIdeNavigation(url, origin)).toBe(false);
});
