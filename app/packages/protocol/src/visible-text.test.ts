import { describe, expect, it } from "vitest";
import { hideProductCodes } from "./visible-text.js";

describe("hideProductCodes", () => {
  it.each([
    ["LYRE_ROUTING_SWITCH_FAILED: Could not switch.", "Could not switch."],
    ["LYRE_ROUTING_MOVED: Continuing on Key 3.", "Continuing on Key 3."],
    ["Error: LYRE_FILES_TOO_LARGE: Select a smaller file.", "Error: Select a smaller file."],
    ["[System Error] LYRE_PENDING_INPUT_RESPONSE_FAILED: Failed.", "[System Error] Failed."],
    ["LYRE_A: LYRE_B: Text.", "Text."],
    ["First line\nPASEO_X: second.", "First line\nsecond."],
    ["LYRE_ROUTING_STORAGE_INVALID", "Something went wrong. Try again."],
  ])("shows %j as %j", (input, expected) => {
    expect(hideProductCodes(input)).toBe(expected);
  });

  it.each([
    "Set LYRE_OWNER_LAN_PORT to a free port.",
    "AGENT_KEY_FAILOVER_NO_KEY: No key.",
    "Saved in /home/sam/Paseo/notes.",
  ])("leaves %j alone", (text) => {
    expect(hideProductCodes(text)).toBe(text);
  });
});
