// Adapted from Hermes Conduit (MIT, Copyright (c) 2026 kaishi00, github.com/kaishi00/hermes-conduit):
// the quote formatting tests in ChatQuoteTests.swift (commit
// d5fb400cdcf6852d751c7ebe36990ca68271b9a8). Modified by Amble: Vitest.
import { describe, expect, it } from "vitest";
import { blockquote, quoteIntoDraft } from "./quote";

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
