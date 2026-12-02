import { expect, test } from "vitest";
import { mkdirSync, writeFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { styledWorkbookFixture, styledOdsFixture } from "./layout-fixtures";
import { readSpreadsheet, spreadsheetCell } from "./model";
import { readSpreadsheetLayout } from "./layout-model";

test("generates independent rich saved-layout examples for root live verification", async () => {
  const output = new URL(
    "../../../../../../../output/file-layout-sheets-20261008/examples/",
    import.meta.url,
  );
  mkdirSync(output, { recursive: true });
  const files = [
    { name: "saved-styles-media.xlsx", bytes: styledWorkbookFixture() },
    { name: "saved-styles-merged.ods", bytes: styledOdsFixture() },
  ];
  const manifest = [];
  for (const file of files) {
    const document = readSpreadsheet(file.bytes, file.name);
    const layout = await readSpreadsheetLayout(file.bytes, document, file.name);
    expect(layout.sheets.size).toBeGreaterThan(0);
    if (file.name.endsWith("xlsx"))
      expect(spreadsheetCell(document.workbook.Sheets.Budget, 1, 2).text).toBe("$1,200.50");
    writeFileSync(new URL(file.name, output), file.bytes);
    manifest.push({
      name: file.name,
      bytes: file.bytes.length,
      sha256: createHash("sha256").update(file.bytes).digest("hex"),
      sheets: document.names,
      purpose: "Generated test content only; no original user sample was modified",
    });
  }
  writeFileSync(new URL("manifest.json", output), JSON.stringify(manifest, null, 2));
});
