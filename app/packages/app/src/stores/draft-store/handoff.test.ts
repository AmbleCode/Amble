import { expect, it } from "vitest";
import { mergeHandoffDraftRecord } from "./handoff";
import type { DraftRecord } from "./state";
const record = (text: string, updatedAt: number, version = 1): DraftRecord => ({
  input: { text, attachments: [] },
  lifecycle: "active",
  updatedAt,
  version,
});
it("imports a current unsent draft without replacing other composers", () => {
  const other = record("Other work", 5);
  const current = { other, moved: record("Old text", 1) };
  const incoming = record("Unsent detached text", 10);
  expect(mergeHandoffDraftRecord(current, "moved", incoming)).toEqual({ other, moved: incoming });
  expect(current.moved.input.text).toBe("Old text");
});
it("keeps a newer main-window edit and equal-version records", () => {
  const current = { moved: record("Newer local edit", 10, 3) };
  expect(mergeHandoffDraftRecord(current, "moved", record("Old text", 9, 9))).toBe(current);
  expect(mergeHandoffDraftRecord(current, "moved", record("Old version", 10, 2))).toBe(current);
  expect(mergeHandoffDraftRecord(current, "moved", record("Equal version", 10, 3))).toBe(current);
});
it("imports a newer clear or finalized draft so stale text cannot return", () => {
  const current = { moved: record("Stale text", 1) };
  const empty = { ...record("", 20), lifecycle: "abandoned" as const };
  expect(mergeHandoffDraftRecord(current, "moved", empty).moved).toBe(empty);
});
