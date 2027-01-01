import { expect, test } from "vitest";
import { splitNotice } from "./blocks";
import { legalDocuments } from "./documents";
import { legalDocumentTexts } from "./legal-text.generated";

test.each(legalDocuments.map((entry) => entry.file))(
  "splits the full %s into small blocks without losing a character",
  (file) => {
    const text = legalDocumentTexts[file];
    const blocks = splitNotice(text);
    expect(blocks.join("\n")).toBe(text);
    expect(Math.max(...blocks.map((block) => block.length))).toBeLessThan(20_000);
  },
);
