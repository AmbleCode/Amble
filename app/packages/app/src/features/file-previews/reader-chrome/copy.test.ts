import { describe, expect, it } from "vitest";
import {
  boundCopyText,
  COPY_LIMIT_CHARS,
  copyOutcomeKey,
  copyReaderText,
  resolveCopyLimit,
} from "./copy";

describe("boundCopyText", () => {
  it("passes text within the limit through", () => {
    expect(boundCopyText("hello", 5)).toEqual({ text: "hello", truncated: false });
  });

  it("cuts at the limit measured in UTF-16 units, not bytes", () => {
    const text = "é".repeat(10); // 10 units, 20 UTF-8 bytes
    expect(boundCopyText(text, 10).truncated).toBe(false);
    expect(boundCopyText(text, 6)).toEqual({ text: "é".repeat(6), truncated: true });
  });

  it("never splits a surrogate pair", () => {
    const text = "ab😀cd";
    expect(boundCopyText(text, 3)).toEqual({ text: "ab", truncated: true });
    expect(boundCopyText(text, 4)).toEqual({ text: "ab😀", truncated: true });
  });

  it("normalizes odd limits", () => {
    expect(resolveCopyLimit(undefined)).toBe(COPY_LIMIT_CHARS);
    expect(resolveCopyLimit(Number.NaN)).toBe(COPY_LIMIT_CHARS);
    expect(resolveCopyLimit(0)).toBe(1);
    expect(resolveCopyLimit(-5)).toBe(1);
    expect(resolveCopyLimit(7.9)).toBe(7);
    expect(COPY_LIMIT_CHARS).toBe(1_048_576);
  });
});

describe("copyReaderText", () => {
  it("writes the whole text and reports copied", async () => {
    const written: string[] = [];
    const outcome = await copyReaderText("some text", { write: async (t) => void written.push(t) });
    expect(outcome).toEqual({ status: "copied", length: 9 });
    expect(written).toEqual(["some text"]);
  });

  it("writes only the bounded prefix and reports truncated with the real limit", async () => {
    const written: string[] = [];
    const outcome = await copyReaderText("abcdefghij", {
      limit: 4,
      write: async (t) => void written.push(t),
    });
    expect(outcome).toEqual({ status: "truncated", length: 4, limit: 4 });
    expect(written).toEqual(["abcd"]);
  });

  it("does not write when there is nothing to copy", async () => {
    let calls = 0;
    const outcome = await copyReaderText("", { write: async () => void (calls += 1) });
    expect(outcome).toEqual({ status: "empty" });
    expect(calls).toBe(0);
  });

  it("reports failed when the clipboard write rejects", async () => {
    const outcome = await copyReaderText("x", {
      write: async () => {
        throw new Error("denied");
      },
    });
    expect(outcome).toEqual({ status: "failed" });
  });

  it("maps every outcome to its announcement key", () => {
    expect(copyOutcomeKey({ status: "copied", length: 1 })).toBe("readerChrome.copy.copied");
    expect(copyOutcomeKey({ status: "truncated", length: 1, limit: 1 })).toBe(
      "readerChrome.copy.truncated",
    );
    expect(copyOutcomeKey({ status: "empty" })).toBe("readerChrome.copy.empty");
    expect(copyOutcomeKey({ status: "failed" })).toBe("readerChrome.copy.failed");
  });
});
