import { describe, expect, it } from "vitest";
import { findStatus, type FindStatusInput } from "./find-status";

const base: FindStatusInput = {
  failed: false,
  scanning: false,
  progress: null,
  hasQuery: true,
  current: -1,
  total: 0,
  limited: false,
};

describe("findStatus", () => {
  it("says nothing without a query", () => {
    expect(findStatus({ ...base, hasQuery: false })).toBeNull();
  });

  it("reports a failed scan, never 'no matches'", () => {
    expect(findStatus({ ...base, failed: true })).toEqual({ key: "readerChrome.find.failed" });
    expect(findStatus({ ...base, failed: true, total: 3, current: 0 })?.key).toBe(
      "readerChrome.find.failed",
    );
  });

  it("reports progress while scanning instead of 'no matches'", () => {
    const status = findStatus({ ...base, scanning: true, progress: { scanned: 2, total: 9 } });
    expect(status).toEqual({ key: "readerChrome.find.scanning", values: { scanned: 2, total: 9 } });
    expect(findStatus({ ...base, scanning: true })).toBeNull();
  });

  it("reports 1-based position and the limited form", () => {
    expect(findStatus({ ...base, total: 12, current: 4 })).toEqual({
      key: "readerChrome.find.count",
      values: { current: 5, total: 12 },
    });
    expect(findStatus({ ...base, total: 1000, current: 0, limited: true })?.key).toBe(
      "readerChrome.find.countLimited",
    );
  });

  it("reports no matches only after a finished scan found none", () => {
    expect(findStatus(base)).toEqual({ key: "readerChrome.find.none" });
  });
});
