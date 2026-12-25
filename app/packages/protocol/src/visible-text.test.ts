import { describe, expect, it } from "vitest";
import { hideProductCodes } from "./visible-text.js";

describe("hideProductCodes", () => {
  it.each([
    ["AMBLE_ROUTING_SWITCH_FAILED: Could not switch.", "Could not switch."],
    ["AMBLE_ROUTING_MOVED: Continuing on Key 3.", "Continuing on Key 3."],
    ["Error: AMBLE_FILES_TOO_LARGE: Select a smaller file.", "Error: Select a smaller file."],
    ["[System Error] AMBLE_PENDING_INPUT_RESPONSE_FAILED: Failed.", "[System Error] Failed."],
    ["AMBLE_A: AMBLE_B: Text.", "Text."],
    ["First line\nAMBLE_X: second.", "First line\nsecond."],
    ["AMBLE_ROUTING_STORAGE_INVALID", "Something went wrong. Try again."],
  ])("shows %j as %j", (input, expected) => {
    expect(hideProductCodes(input)).toBe(expected);
  });

  it.each([
    "Set AMBLE_OWNER_LAN_PORT to a free port.",
    "AGENT_KEY_FAILOVER_NO_KEY: No key.",
    "Saved in /home/sam/Amble/notes.",
  ])("leaves %j alone", (text) => {
    expect(hideProductCodes(text)).toBe(text);
  });
});
