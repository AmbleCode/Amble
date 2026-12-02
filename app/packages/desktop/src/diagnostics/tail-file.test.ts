// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import * as fs from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { tailFile } from "./tail-file";

let testDir = "";

describe("tailFile", () => {
  beforeEach(() => {
    testDir = fs.mkdtempSync(path.join(tmpdir(), "paseo-tail-file-"));
  });

  afterEach(() => {
    fs.rmSync(testDir, { recursive: true, force: true });
  });

  it("returns the requested tail lines", () => {
    const filePath = path.join(testDir, "main.log");
    fs.writeFileSync(filePath, "one\ntwo\nthree\n");

    expect(tailFile(filePath, 2)).toBe("two\nthree");
  });

  it("returns the last lines of a large log", () => {
    const filePath = path.join(testDir, "main.log");
    const lastLines = Array.from({ length: 100 }, (_, index) => `recent line ${index}`).join("\n");
    fs.writeFileSync(filePath, `${"older log entry\n".repeat(100_000)}${lastLines}\n`);
    expect(tailFile(filePath, 100)).toBe(lastLines);
  });

  it("defaults to the last 50 nonempty lines", () => {
    const filePath = path.join(testDir, "main.log");
    const lines = Array.from({ length: 75 }, (_, index) => `line ${index}`);
    fs.writeFileSync(filePath, `${lines.join("\n\n")}\n\n`);

    expect(tailFile(filePath)).toBe(lines.slice(-50).join("\n"));
  });

  it.each([
    "",
    "\n\n",
    "\r\n\r\n",
    "one",
    "\nfirst\n\nsecond\n\n",
    "\uFEFFfirst\n\t\nlast\n",
    "one\r\ntwo\r\n\r\nend\r",
  ])("preserves nonempty-line filtering for %j", (content) => {
    const filePath = path.join(testDir, "main.log");
    fs.writeFileSync(filePath, content);

    for (const lines of [1, 2, 50]) {
      expect(tailFile(filePath, lines)).toBe(
        content.split("\n").filter(Boolean).slice(-lines).join("\n"),
      );
    }
  });

  it.each([0, -0, -1, -1.9, -20, NaN, Infinity, -Infinity, 0.9, 1.9, 2.9, 100])(
    "preserves slice behavior for a count of %s",
    (lines) => {
      const filePath = path.join(testDir, "main.log");
      const content = "\none\n\ntwo\nthree\nfour\n";
      fs.writeFileSync(filePath, content);

      expect(tailFile(filePath, lines)).toBe(
        content.split("\n").filter(Boolean).slice(-lines).join("\n"),
      );
    },
  );

  it.each([1, 2, 3])(
    "decodes a UTF-8 character split %s bytes before a chunk boundary",
    (split) => {
      const filePath = path.join(testDir, "main.log");
      const selectedLine = `selected 🧩${"x".repeat(64 * 1024 - split - 1)}`;
      fs.writeFileSync(filePath, `ignored\n${selectedLine}\n`);

      expect(tailFile(filePath, 1)).toBe(selectedLine);
    },
  );

  it("keeps a line spanning multiple chunks without truncation", () => {
    const filePath = path.join(testDir, "main.log");
    const longLine = "long 🧩 line ".repeat(20_000);
    fs.writeFileSync(filePath, `old\n${longLine}\n\nlast\n\n`);

    expect(tailFile(filePath, 2)).toBe(`${longLine}\nlast`);
    expect(tailFile(filePath, 10)).toBe(`old\n${longLine}\nlast`);
  });

  it("keeps a long unterminated first line", () => {
    const filePath = path.join(testDir, "main.log");
    const longLine = "first 🧩 line ".repeat(20_000);
    fs.writeFileSync(filePath, longLine);

    expect(tailFile(filePath, 1)).toBe(longLine);
  });

  it("skips empty lines spanning multiple chunks", () => {
    const filePath = path.join(testDir, "main.log");
    fs.writeFileSync(filePath, `old\nselected${"\n".repeat(150_000)}last${"\n".repeat(75_000)}`);

    expect(tailFile(filePath, 2)).toBe("selected\nlast");
  });

  it("preserves replacement characters and null bytes in malformed UTF-8", () => {
    const filePath = path.join(testDir, "main.log");
    const content = Buffer.concat([
      Buffer.from("old\n"),
      Buffer.from([0xff, 0xc3, 0x0a, 0xa9, 0x00, 0x0a]),
    ]);
    fs.writeFileSync(filePath, content);

    expect(tailFile(filePath, 2)).toBe(
      content.toString("utf-8").split("\n").filter(Boolean).slice(-2).join("\n"),
    );
  });

  it("keeps missing files empty", () => {
    expect(tailFile(path.join(testDir, "missing.log"), 2)).toBe("");
    expect(tailFile(path.join(testDir, "missing.log"), 2, { throwOnReadError: true })).toBe("");
  });

  it("can propagate read failures", () => {
    expect(() => tailFile(testDir, 2, { throwOnReadError: true })).toThrow();
    expect(tailFile(testDir, 2)).toBe("");
  });
});
