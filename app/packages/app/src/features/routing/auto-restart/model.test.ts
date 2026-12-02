import { describe, expect, it } from "vitest";
import { autoRestartText, findAutoRestart } from "./model";

describe("auto restart notice model", () => {
  it("finds only the automatic continuation among background work", () => {
    const items = [{ kind: "heartbeat" }, { kind: "auto-restart" }];
    expect(findAutoRestart(items)).toBe(items[1]);
    expect(findAutoRestart([{ kind: "heartbeat" }])).toBeNull();
    expect(findAutoRestart(null)).toBeNull();
  });

  it("shows the host's sentence without the marker", () => {
    expect(autoRestartText("Auto Restart: will continue at 9:00 PM on Gemini Key")).toBe(
      "Will continue at 9:00 PM on Gemini Key",
    );
    expect(autoRestartText(null)).toBe("Will continue when the limit resets");
  });
});
