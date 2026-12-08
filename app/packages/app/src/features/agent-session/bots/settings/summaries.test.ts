import { expect, test } from "vitest";
import {
  capabilitiesSummary,
  connectionSummary,
  countLabel,
  spacesSummary,
  voiceSummary,
} from "./summaries";

test("countLabel says the count or the word for none", () => {
  expect(countLabel(0, "chat", "chats", "No chats")).toBe("No chats");
  expect(countLabel(1, "chat", "chats", "No chats")).toBe("1 chat");
  expect(countLabel(3, "chat", "chats", "No chats")).toBe("3 chats");
});

test("capabilitiesSummary counts the switches, and says when the defaults are not ready", () => {
  expect(
    capabilitiesSummary(
      { research: true, memory: false, connectedApps: true, learning: false },
      true,
    ),
  ).toBe("2 of 4 on");
  expect(
    capabilitiesSummary(
      { research: false, memory: false, connectedApps: false, learning: false },
      true,
    ),
  ).toBe("All off");
  expect(
    capabilitiesSummary(
      { research: true, memory: false, connectedApps: false, learning: false },
      false,
    ),
  ).toBe("Unavailable until chat handoff is ready");
});

test("spacesSummary names the destination and the number allowed", () => {
  const space = { id: "s", name: "Launch", description: "" };
  expect(
    spacesSummary({
      space,
      authorized: 3,
      attention: false,
      none: "No Space",
      defaultLabel: "Default: Launch",
    }),
  ).toBe("Default: Launch · 3 allowed");
  expect(
    spacesSummary({
      space: undefined,
      authorized: 0,
      attention: false,
      none: "No Space",
      defaultLabel: "",
    }),
  ).toBe("No Space");
  expect(
    spacesSummary({
      space,
      authorized: 1,
      attention: true,
      none: "No Space",
      defaultLabel: "Default: Launch",
    }),
  ).toBe("Needs attention");
});

test("voiceSummary gives one line for the three controls", () => {
  expect(
    voiceSummary({ speechAvailable: true, readAloud: true, voiceLabel: "Samantha", ring: false }),
  ).toBe("On · Samantha · Doesn't ring");
  expect(
    voiceSummary({ speechAvailable: true, readAloud: false, voiceLabel: "Samantha", ring: true }),
  ).toBe("Off · Rings");
  expect(
    voiceSummary({ speechAvailable: false, readAloud: true, voiceLabel: "Samantha", ring: false }),
  ).toBe("Not available on this device");
});

test("connectionSummary names the host and the key state, never the key", () => {
  expect(connectionSummary({ host: "agents.example.com", hasKey: true })).toBe(
    "agents.example.com · Key set",
  );
  expect(connectionSummary({ host: "agents.example.com", hasKey: false })).toBe(
    "agents.example.com · No key",
  );
});
