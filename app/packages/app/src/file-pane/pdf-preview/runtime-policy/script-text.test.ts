import { mkdtempSync, readFileSync, writeFileSync, rmSync, rmdirSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { execFileSync } from "node:child_process";
import { expect, test } from "vitest";
import { pdfRuntimeScriptText, pdfRuntimeScriptHash } from "./index";
import { pdfRuntimeScriptText as internalScriptText } from "./script-text";

test("public policy retains normalization and the generated hash", () => {
  expect(pdfRuntimeScriptText).toBe(internalScriptText);
  expect(pdfRuntimeScriptHash).toMatch(/^sha256-[A-Za-z0-9+/]+={0,2}$/);
  expect(pdfRuntimeScriptText("</ScRiPt>\r\n\u0000\rfinal")).toBe("<\\/script>\n\uFFFD\nfinal");
});

test("native Node loads the PDF producer helper without a generated digest", () => {
  const directory = mkdtempSync(path.join(tmpdir(), "amble-pdf-native-policy-"));
  try {
    const helper = path.join(directory, "script-text.ts");
    writeFileSync(helper, readFileSync(new URL("./script-text.ts", import.meta.url)));
    const command =
      "import { pdfRuntimeScriptText } from " +
      JSON.stringify(pathToFileURL(helper).href) +
      "; process.stdout.write(pdfRuntimeScriptText('</script>'))";
    expect(
      execFileSync(process.execPath, ["--input-type=module", "--eval", command], {
        encoding: "utf8",
        timeout: 5000,
        windowsHide: true,
      }),
    ).toBe("<\\/script>");
  } finally {
    rmSync(path.join(directory, "script-text.ts"), { force: true });
    rmdirSync(directory);
  }
});
