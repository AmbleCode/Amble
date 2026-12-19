// Adapted from Hermes Conduit (MIT, Copyright (c) 2026 kaishi00, github.com/kaishi00/hermes-conduit):
// the quote formatting tests in ChatQuoteTests.swift (commit
// d5fb400cdcf6852d751c7ebe36990ca68271b9a8). Modified by Amble: Vitest.
import { describe, expect, it } from "vitest";
import {
  PARTS_MARKER,
  addingQuote,
  blockquote,
  parsePartsEnvelope,
  parseQuotedMessage,
  partsEnvelope,
  quoteExcerpt,
  quoteIntoDraft,
  quotedMessage,
} from "./quote";

describe("quoting chat text", () => {
  it("prefixes every line and keeps blank lines inside the quote", () => {
    expect(blockquote("first\n\nsecond\n")).toBe("> first\n>\n> second");
    expect(blockquote("\n\n  indented code  \r\nnext")).toBe(">   indented code\n> next");
    expect(blockquote(" \n \t\n")).toBe("");
  });

  it("goes below the existing draft with room for the reply", () => {
    expect(quoteIntoDraft("quoted", "")).toBe("> quoted\n\n");
    expect(quoteIntoDraft("quoted", "My note  \n")).toBe("My note\n\n> quoted\n\n");
    expect(quoteIntoDraft(" ", "unchanged")).toBe("unchanged");
  });
});

describe("quoting several parts", () => {
  it("keeps a single quote without a note as a plain blockquote", () => {
    expect(quotedMessage([{ text: "First passage" }], "My reply")).toBe(
      "> First passage\n\nMy reply",
    );
  });

  it("writes numbered quotes and notes for several parts, and reads them back", () => {
    const sent = quotedMessage(
      [{ text: "First passage", comment: "Why this?" }, { text: "Second passage" }],
      "My own words",
    );
    expect(sent.startsWith(`${PARTS_MARKER}\n1. > First passage`)).toBe(true);
    expect(sent).toContain("   Why this?");
    expect(sent).toContain("2. > Second passage");
    expect(parsePartsEnvelope(sent)).toEqual({
      parts: [
        { quote: "First passage", comment: "Why this?" },
        { quote: "Second passage", comment: "" },
      ],
      message: "My own words",
    });
    expect(parseQuotedMessage(sent)?.parts).toHaveLength(2);
  });

  it("keeps multi-line quotes and notes whole", () => {
    const sent = partsEnvelope(
      [{ text: "line one\n\nline two", comment: "first line\nsecond line" }],
      "2. > not another quote",
    );
    expect(sent).toContain("2\\. > not another quote");
    expect(parsePartsEnvelope(sent)).toEqual({
      parts: [{ quote: "line one\n\nline two", comment: "first line\nsecond line" }],
      message: "2. > not another quote",
    });
  });

  it("does not add the same quote twice and replaces its note", () => {
    const once = addingQuote([], { text: "Quoted" });
    expect(addingQuote(once, { text: "Quoted", comment: "A note" })).toEqual([
      { text: "Quoted", comment: "A note" },
    ]);
    expect(addingQuote(once, { text: " Quoted " })).toEqual([{ text: "Quoted" }]);
  });

  it("makes a short plain preview", () => {
    expect(quoteExcerpt("## Heading\n> **bold** text\n```js\ncode\n```")).toBe("Heading bold text");
    expect(quoteExcerpt("x".repeat(300))).toHaveLength(201);
    expect(blockquote(" ")).toBe("");
  });
});
