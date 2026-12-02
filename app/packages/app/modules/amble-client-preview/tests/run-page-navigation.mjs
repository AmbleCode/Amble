import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const directory = dirname(fileURLToPath(import.meta.url));
const output = mkdtempSync(join(tmpdir(), "amble-preview-page-"));
const origin = "https://127.0.0.1:1234/";
const accepted = [
  "/",
  "/guide/start.html?q=1#install",
  "/docs/a%20b?next=%2Ftest#section",
  "/#page",
];
const denied = [
  "",
  "//other.example",
  "/\\other",
  "https://other.example",
  "/bad\npath",
  "/bad path",
  "/bad\u007fpath",
  `/${"a".repeat(4096)}`,
];
const swiftString = (value) =>
  JSON.stringify(value)
    .replace(/\\u([0-9a-f]{4})/gi, "\\u{$1}")
    .replace(/[\u007f-\u009f]/g, (character) => `\\u{${character.codePointAt(0).toString(16)}}`);

try {
  if (!process.argv.includes("--android")) {
    const checks = accepted.map(
      (path) =>
        `precondition(PreviewPage.url(origin: origin, path: ${swiftString(
          path,
        )})?.absoluteString == ${swiftString(new URL(path, origin).href)})`,
    );
    const denials = denied.map(
      (path) => `precondition(PreviewPage.url(origin: origin, path: ${swiftString(path)}) == nil)`,
    );
    writeFileSync(
      join(output, "main.swift"),
      `import Foundation\nlet origin = URL(string: ${swiftString(origin)})!\n${checks.join(
        "\n",
      )}\n${denials.join("\n")}\nprint("PASS iOS page navigation: ${accepted.length} accepted, ${
        denied.length
      } denied")\n`,
    );
    execFileSync(
      "xcrun",
      [
        "swiftc",
        resolve(directory, "../ios/PreviewPage.swift"),
        join(output, "main.swift"),
        "-o",
        join(output, "page-tests"),
      ],
      { stdio: "inherit" },
    );
    execFileSync(join(output, "page-tests"), { stdio: "inherit" });
  }
  if (!process.argv.includes("--ios")) {
    const checks = accepted.map(
      (path) =>
        `if (!PreviewPage.url(origin, ${JSON.stringify(path)}).equals(${JSON.stringify(
          new URL(path, origin).href,
        )})) throw new AssertionError("Wrong page");`,
    );
    const denials = denied.map(
      (path) =>
        `try { PreviewPage.url(origin, ${JSON.stringify(
          path,
        )}); throw new AssertionError("Expected denial"); } catch (IllegalArgumentException expected) {}`,
    );
    writeFileSync(
      join(output, "PageTest.java"),
      `package org.amble.preview; public class PageTest { public static void main(String[] args) { String origin = ${JSON.stringify(
        origin,
      )}; ${checks.join("\n")} ${denials.join(
        "\n",
      )} System.out.println("PASS Android page navigation: ${accepted.length} accepted, ${
        denied.length
      } denied"); } }`,
    );
    execFileSync(
      "javac",
      [
        "-d",
        output,
        resolve(directory, "../android/src/main/java/org/amble/preview/PreviewPage.java"),
        join(output, "PageTest.java"),
      ],
      { stdio: "inherit" },
    );
    execFileSync("java", ["-cp", output, "org.amble.preview.PageTest"], { stdio: "inherit" });
  }
} finally {
  rmSync(output, { recursive: true, force: true });
}
