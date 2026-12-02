import { expect, test } from "vitest";
import { agentDirectoryPageLength, agentDirectoryFitsSinglePage } from "./index.js";

test("directory pages retain complete entries and an advancing prefix below the byte target", () => {
  const entry = { retained: "é".repeat(1024 * 1024) };
  expect(agentDirectoryPageLength(Array(40).fill(entry))).toBe(3);
  expect(agentDirectoryFitsSinglePage(Array(40).fill(entry), {})).toBe(false);
  expect(agentDirectoryFitsSinglePage([entry], {})).toBe(true);
  expect(agentDirectoryPageLength([])).toBe(0);
});

test("a single larger entry is neither truncated nor silently omitted", () => {
  const entry = { retained: "x".repeat(9 * 1024 * 1024) };
  expect(agentDirectoryPageLength([entry, { next: true }])).toBe(1);
  expect(agentDirectoryFitsSinglePage([entry], {})).toBe(false);
});
