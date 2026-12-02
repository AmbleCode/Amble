import { expect, it } from "vitest";
import { preserveSourceEdit } from "./source-text";
it("keeps untouched unsupported source and mixed line endings byte for byte", () => {
  const original = "---\r\nkey: yes\r\n---\n\n![image](https://example.com/x)\r\n<div>HTML</div>\n";
  expect(preserveSourceEdit(original, original.replace(/\r\n/g, "\n"))).toBe(original);
  expect(
    preserveSourceEdit(original, original.replace(/\r\n/g, "\n").replace("HTML", "new HTML")),
  ).toBe(original.replace("HTML", "new HTML"));
});
it("preserves existing newlines around inserted and removed lines", () => {
  expect(preserveSourceEdit("a\r\nb\r\nc", "a\nb\ninsert\nc")).toBe("a\r\nb\r\ninsert\r\nc");
  expect(preserveSourceEdit("a\r\nb\nc", "a\nc")).toBe("a\r\nc");
  expect(preserveSourceEdit("a\rb\rc", "a\nb\nc!")).toBe("a\rb\rc!");
  expect(preserveSourceEdit("", "new\ntext")).toBe("new\ntext");
});
