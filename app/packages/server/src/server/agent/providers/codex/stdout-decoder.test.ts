import { describe, expect, test, vi } from "vitest";

import { CodexStdoutDecoder } from "./stdout-decoder.js";

describe("Codex stdout records", () => {
  test("preserves split UTF-8, CRLF, CR, multiple records and final unterminated records", () => {
    const lines: string[] = [];
    const failed = vi.fn();
    const decoder = new CodexStdoutDecoder((line) => lines.push(line), failed);
    for (const byte of Buffer.from("h\u00e9\u{1f600}\r\nsecond\rthird\nlast")) {
      decoder.write(Buffer.from([byte]));
    }
    decoder.end();
    expect(lines).toEqual(["h\u00e9\u{1f600}", "second", "third", "last"]);
    expect(failed).not.toHaveBeenCalled();
  });

  test("accepts a complete record larger than 64 MiB and its following record", () => {
    const lines: string[] = [];
    const failed = vi.fn();
    const decoder = new CodexStdoutDecoder((line) => lines.push(line), failed);
    const size = 64 * 1024 * 1024 + 1;
    decoder.write(Buffer.concat([Buffer.alloc(size, "x"), Buffer.from("\nnext\n")]));
    expect(lines.map((line) => line.length)).toEqual([size, 4]);
    expect(lines[0].startsWith("xxx")).toBe(true);
    expect(lines[0].endsWith("xxx")).toBe(true);
    expect(lines[1]).toBe("next");
    expect(failed).not.toHaveBeenCalled();
  });

  test("retains fragmented output above 64 MiB until the final unterminated record", () => {
    const lengths: number[] = [];
    const failed = vi.fn();
    const decoder = new CodexStdoutDecoder((line) => lengths.push(line.length), failed);
    const chunk = Buffer.alloc(64 * 1024, "x");
    for (let index = 0; index < 1025; index++) decoder.write(chunk);
    expect(lengths).toEqual([]);
    decoder.end();
    expect(lengths).toEqual([1025 * chunk.length]);
    expect(failed).not.toHaveBeenCalled();
  });

  test.each(["write", "end"] as const)("contains actual decoding failures during %s", (finish) => {
    const lines = vi.fn();
    const failed = vi.fn();
    const decoder = new CodexStdoutDecoder(lines, failed);
    decoder.write(Buffer.from("part"));
    decoder.write(Buffer.from("ial"));
    const error = new RangeError("Output could not be decoded");
    const concat = vi.spyOn(Buffer, "concat").mockImplementationOnce(() => {
      throw error;
    });
    try {
      if (finish === "write") decoder.write(Buffer.from("\nlate\n"));
      else decoder.end();
    } finally {
      concat.mockRestore();
    }
    decoder.write(Buffer.from("later\n"));
    decoder.end();
    expect(lines).not.toHaveBeenCalled();
    expect(failed).toHaveBeenCalledExactlyOnceWith(error);
  });

  test("stops dispatching a chunk if its receiver closes during a record", () => {
    const lines = vi.fn(() => decoder.close());
    const decoder = new CodexStdoutDecoder(lines, vi.fn());
    decoder.write(Buffer.from("one\ntwo\n"));
    decoder.end();
    expect(lines).toHaveBeenCalledExactlyOnceWith("one");
  });

  test("discards partial output on explicit close", () => {
    const lines = vi.fn();
    const decoder = new CodexStdoutDecoder(lines, vi.fn());
    decoder.write(Buffer.from("one"));
    decoder.close();
    decoder.write(Buffer.from("two\n"));
    decoder.end();
    expect(lines).not.toHaveBeenCalled();
  });
});
