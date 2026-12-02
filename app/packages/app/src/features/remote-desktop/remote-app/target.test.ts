import { describe, expect, it } from "vitest";
import { readRemoteAppTarget } from "./target";

describe("readRemoteAppTarget", () => {
  it("reads a well-formed target and defaults the grant to view", () => {
    expect(
      readRemoteAppTarget({ serverId: "srv-local", sourceId: "unity-game", title: "My Game" }),
    ).toEqual({
      serverId: "srv-local",
      sourceId: "unity-game",
      title: "My Game",
      grant: "view",
    });
    expect(
      readRemoteAppTarget({
        serverId: "srv-local",
        sourceId: "unity-game",
        title: "My Game",
        grant: "control",
      })?.grant,
    ).toBe("control");
  });

  it("falls back to the source id for a missing title", () => {
    expect(readRemoteAppTarget({ serverId: "srv-local", sourceId: "unity-game" })?.title).toBe(
      "unity-game",
    );
  });

  it("fails closed on malformed state", () => {
    expect(readRemoteAppTarget(null)).toBeNull();
    expect(readRemoteAppTarget("unity-game")).toBeNull();
    expect(readRemoteAppTarget([])).toBeNull();
    expect(readRemoteAppTarget({ serverId: "  ", sourceId: "unity-game" })).toBeNull();
    expect(readRemoteAppTarget({ serverId: "srv-local" })).toBeNull();
  });
});
