import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { basename, dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const directory = dirname(fileURLToPath(import.meta.url));
const platform = process.argv.includes("--android") ? "android" : "ios";
const temporaryRoot = resolve(tmpdir());
const output = mkdtempSync(join(temporaryRoot, "amble-preview-presentation-"));

try {
  if (platform === "android") {
    const main = join(output, "PresentationTests.java");
    writeFileSync(
      main,
      `package org.amble.preview;
public final class PresentationTests {
  private static void check(boolean value, String message) {
    if (!value) throw new AssertionError(message);
  }
  public static void main(String[] args) {
    String[] unsupported = {null, "", "unknown", "143.0.1", "136.0.0", "99999999999999999.0"};
    for (String version : unsupported) check(!PreviewPresentation.supportsInsets(version), "older/unknown engine retains fitted default");
    for (String version : new String[]{"144.0.0", "153.0.8010.36", "144"}) check(PreviewPresentation.supportsInsets(version), "modern engine supports visible system-bar insets");
    check(!PreviewPresentation.fitted(true, false), "expanded page fills screen");
    check(PreviewPresentation.fitted(true, true), "explicit compatibility fallback");
    check(PreviewPresentation.fitted(false, false), "restored chrome reserves space");
    check(PreviewPresentation.fitted(false, true), "fallback survives restore");
    System.out.println("PASS: 13 Android presentation policy cases");
  }
}
`,
    );
    execFileSync(
      "javac",
      [
        "-d",
        output,
        resolve(directory, "../android/src/main/java/org/amble/preview/PreviewPresentation.java"),
        main,
      ],
      { stdio: "inherit" },
    );
    execFileSync("java", ["-cp", output, "org.amble.preview.PresentationTests"], {
      stdio: "inherit",
    });
  } else {
    const main = join(output, "main.swift");
    writeFileSync(
      main,
      `
let cases: [(Bool, Bool, Bool, Bool, PreviewPresentation.Edge, PreviewPresentation.Edge, Bool)] = [
  (true, false, true, false, .screen, .screen, false),
  (true, false, false, false, .screen, .screen, false),
  (true, true, true, false, .chrome, .screen, false),
  (true, true, false, false, .chrome, .screen, false),
  (true, false, true, true, .safeArea, .safeArea, true),
  (true, false, false, true, .safeArea, .safeArea, true),
  (true, true, true, true, .chrome, .safeArea, true),
  (true, true, false, true, .chrome, .safeArea, true),
  (false, false, true, false, .chrome, .dock, true),
  (false, true, true, false, .chrome, .dock, true),
  (false, false, false, false, .chrome, .safeArea, true),
  (false, true, false, false, .chrome, .safeArea, true),
  (false, false, true, true, .chrome, .dock, true),
  (false, true, true, true, .chrome, .dock, true),
  (false, false, false, true, .chrome, .safeArea, true),
  (false, true, false, true, .chrome, .safeArea, true)
]
for (expanded, navigation, tools, fallback, top, bottom, fitted) in cases {
  let layout = PreviewPresentation(expanded: expanded, navigationVisible: navigation,
    workspaceTools: tools, keepContentInSafeArea: fallback)
  precondition(layout.top == top && layout.bottom == bottom && layout.fitted == fitted,
    "full bounds, native chrome and app-only fallback keep their scope")
}
print("PASS: 16 iOS presentation policy cases")
`,
    );
    const executable = join(
      output,
      process.platform === "win32" ? "presentation.exe" : "presentation",
    );
    const compiler = process.platform === "darwin" ? "xcrun" : "swiftc";
    execFileSync(
      compiler,
      [
        ...(process.platform === "darwin" ? ["swiftc"] : []),
        resolve(directory, "../ios/PreviewPresentation.swift"),
        main,
        "-o",
        executable,
      ],
      { stdio: "inherit" },
    );
    execFileSync(executable, { stdio: "inherit" });
  }
} finally {
  cleanupPresentationOutput();
}

function cleanupPresentationOutput() {
  if (
    dirname(output) !== temporaryRoot ||
    !basename(output).startsWith("amble-preview-presentation-")
  )
    throw new Error("Refusing cleanup outside the owned presentation-test directory");
  rmSync(output, { recursive: true, force: true });
}
