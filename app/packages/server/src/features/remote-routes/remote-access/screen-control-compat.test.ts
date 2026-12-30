import { describe, expect, it } from "vitest";
import { isOlderScreenControlApp } from "./screen-control-compat.js";

const connection = (principalId: string, knows: boolean, sockets = 1) => ({
  principalId,
  sockets: { size: sockets },
  session: { supports: () => knows },
});

describe("which apps predate the screen control permission", () => {
  it("is an app whose live connections all lack it", () => {
    expect(isOlderScreenControlApp([connection("a", false)], "a")).toBe(true);
  });

  it.each([
    ["a current app", [connection("a", true)]],
    ["a device with one current connection", [connection("a", false), connection("a", true)]],
    ["a device with no connection", [connection("b", false)]],
    ["a device whose connection has closed", [connection("a", false, 0)]],
  ])("is not %s", (_name, connections) => {
    expect(isOlderScreenControlApp(connections, "a")).toBe(false);
  });
});
