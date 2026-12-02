import { describe, expect, it } from "vitest";
import { decideRemoteDesktopEntry } from "./entry-state";

describe("remote desktop entry decision", () => {
  it.each(["host-local", "host-other"])(
    "shows sources on %s without selecting a stream",
    (serverId) => {
      expect(decideRemoteDesktopEntry({ serverId })).toEqual({
        kind: "remote-chooser",
        serverId,
        captureMode: "user-choice",
        streamIntent: null,
      });
    },
  );

  it("preserves exact saved desktop, gateway and app intents", () => {
    const intents = [
      { kind: "desktop", screenId: "screen-2" },
      { kind: "legacy" },
      { kind: "host-app", sourceId: "opaque-source-3" },
    ] as const;
    for (const streamIntent of intents) {
      const result = decideRemoteDesktopEntry({ serverId: "host-local", streamIntent });
      expect(result.kind).toBe("explicit-stream");
      expect(result.captureMode).toBe("saved-intent");
      expect(result.streamIntent).toBe(streamIntent);
    }
  });

  it("rejects a blank selected host before considering an explicit intent", () => {
    expect(
      decideRemoteDesktopEntry({ serverId: " \t ", streamIntent: { kind: "desktop" } }),
    ).toEqual({ kind: "invalid-host", captureMode: "none", streamIntent: null });
  });
});
