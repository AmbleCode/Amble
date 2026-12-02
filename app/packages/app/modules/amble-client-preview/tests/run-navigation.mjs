import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const directory = dirname(fileURLToPath(import.meta.url));
const output = mkdtempSync(join(tmpdir(), "amble-preview-navigation-"));
// Same cases exercise the actual native policies on both platforms.
// from, dx, dy, width, grant, expanded, ready -> expected destination or null.
const cases = [
  {
    from: "app",
    dx: 180,
    dy: 12,
    width: 390,
    grant: true,
    expanded: false,
    ready: true,
    expected: null,
  },
  {
    from: "app",
    dx: -180,
    dy: 12,
    width: 390,
    grant: true,
    expanded: false,
    ready: true,
    expected: "agent",
  },
  {
    from: "app",
    dx: 100,
    dy: 0,
    width: 390,
    grant: true,
    expanded: false,
    ready: true,
    expected: null,
  },
  {
    from: "app",
    dx: 180,
    dy: 120,
    width: 390,
    grant: true,
    expanded: false,
    ready: true,
    expected: null,
  },
  {
    from: "app",
    dx: 180,
    dy: 400,
    width: 390,
    grant: true,
    expanded: false,
    ready: true,
    expected: null,
  },
  {
    from: "app",
    dx: 180,
    dy: 0,
    width: 390,
    grant: true,
    expanded: true,
    ready: true,
    expected: null,
  },
  {
    from: "app",
    dx: 180,
    dy: 0,
    width: 390,
    grant: false,
    expanded: false,
    ready: true,
    expected: null,
  },
  {
    from: "app",
    dx: -180,
    dy: 0,
    width: 390,
    grant: false,
    expanded: true,
    ready: true,
    expected: null,
  },
  {
    from: "app",
    dx: 180,
    dy: 0,
    width: 390,
    grant: true,
    expanded: false,
    ready: false,
    expected: null,
  },
  {
    from: "app",
    dx: 180,
    dy: 0,
    width: 800,
    grant: true,
    expanded: false,
    ready: true,
    expected: null,
  },
  {
    from: "app",
    dx: -330,
    dy: 0,
    width: 800,
    grant: true,
    expanded: false,
    ready: true,
    expected: "agent",
  },
  {
    from: "app",
    dx: 140,
    dy: 0,
    width: 320,
    grant: true,
    expanded: false,
    ready: true,
    expected: null,
  },
  {
    from: "app",
    dx: 139,
    dy: 0,
    width: 320,
    grant: true,
    expanded: false,
    ready: true,
    expected: null,
  },
  {
    from: "app",
    dx: 200,
    dy: 0,
    width: 0,
    grant: true,
    expanded: false,
    ready: true,
    expected: null,
  },
  {
    from: "library",
    dx: -180,
    dy: 0,
    width: 390,
    grant: true,
    expanded: false,
    ready: true,
    expected: null,
  },
  {
    from: "library",
    dx: 180,
    dy: 0,
    width: 390,
    grant: true,
    expanded: false,
    ready: true,
    expected: null,
  },
  {
    from: "library",
    dx: -180,
    dy: 0,
    width: 390,
    grant: true,
    expanded: true,
    ready: true,
    expected: null,
  },
  {
    from: "agent",
    dx: 180,
    dy: 0,
    width: 390,
    grant: true,
    expanded: false,
    ready: true,
    expected: "app",
  },
  {
    from: "agent",
    dx: -180,
    dy: 0,
    width: 390,
    grant: true,
    expanded: false,
    ready: true,
    expected: null,
  },
  {
    from: "agent",
    dx: 180,
    dy: 0,
    width: 390,
    grant: false,
    expanded: false,
    ready: true,
    expected: null,
  },
];
// Edge band boundaries are shared by both platforms.
const edgeCases = [
  { x: 10, width: 390, expected: false },
  { x: 28, width: 390, expected: false },
  { x: 29, width: 390, expected: false },
  { x: 361, width: 390, expected: false },
  { x: 362, width: 390, expected: true },
  { x: 380, width: 390, expected: true },
  { x: 195, width: 390, expected: false },
  { x: Number.NaN, width: 390, expected: false },
  { x: 10, width: 0, expected: false },
  { x: -1, width: 20, expected: false },
  { x: 391, width: 390, expected: false },
];
// End-of-gesture authority/lifecycle/origin checks, used by the real recognizers.
const swipeBase = {
  from: "app",
  x: 380,
  chrome: false,
  dx: -180,
  dy: 0,
  width: 390,
  grant: true,
  expanded: true,
  ready: true,
  active: true,
  cancelled: false,
  expected: "agent",
};
const swipeCases = [
  swipeBase,
  ...[
    { x: 195, expected: null },
    { x: 10, expected: null },
    { x: 195, chrome: true },
    { expanded: false },
    { expanded: false, x: 10, dx: 180, expected: null },
    { expanded: false, x: 195, chrome: true, dx: 180, expected: null },
    { expanded: false, x: 195, expected: null },
    { grant: false, expected: null },
    { grant: false, chrome: true, expected: null },
    { ready: false, expected: null }, // loading / stopped page
    { active: false, expected: null }, // hidden / inactive / stale generation
    { cancelled: true, expected: null }, // cancel / multi-touch / earlier vertical intent
    { dy: 120, expected: null },
    { dx: 100, expected: null },
    { from: "library", expected: null },
    { x: -1, expected: null },
    { x: 400, expected: null },
    // Object.assign onto a fresh object keeps each case independent, as spreading did.
  ].map((overrides) => Object.assign({}, swipeBase, overrides)),
];
try {
  if (!process.argv.includes("--android")) {
    const destinationSwift = cases.map(
      ({ from, dx, dy, width, grant, expanded, ready, expected }, index) =>
        `precondition(PreviewDestination(rawValue: ${JSON.stringify(from)}).flatMap { PreviewNavigation.destination(from: $0, dx: ${dx}, dy: ${dy}, width: ${width}, workspaceTools: ${grant}, expanded: ${expanded}, ready: ${ready}) } == ${expected ? `.${expected}` : "nil"}, "case ${index}")`,
    );
    destinationSwift.push(
      ...swipeCases.map(
        (
          { from, x, chrome, dx, dy, width, grant, expanded, ready, active, cancelled, expected },
          index,
        ) =>
          `precondition(PreviewDestination(rawValue: ${JSON.stringify(from)}).flatMap { PreviewNavigation.swipeDestination(from: $0, x: ${x}, chrome: ${chrome}, dx: ${dx}, dy: ${dy}, width: ${width}, workspaceTools: ${grant}, expanded: ${expanded}, ready: ${ready}, active: ${active}, cancelled: ${cancelled}) } == ${expected ? `.${expected}` : "nil"}, "swipe ${index}")`,
      ),
    );
    const edgeSwift = edgeCases.map(
      ({ x, width, expected }, index) =>
        `precondition(PreviewNavigation.beginsInEdgeBand(x: ${Number.isNaN(x) ? "Double.nan" : x}, width: ${width}) == ${expected}, "edge ${index}")`,
    );
    writeFileSync(
      join(output, "main.swift"),
      `import Foundation\n${destinationSwift.join("\n")}\n${edgeSwift.join("\n")}\n
var retention = PreviewDocumentRetention()
retention.suspend(allow: true, ready: true, grantedAccess: false)
precondition(retention.resume(), "foreground Agent switch retains a loaded document")
precondition(!retention.resume(), "retention is consumed once")
retention.suspend(allow: true, ready: true, grantedAccess: false)
retention.suspend(allow: false, ready: false, grantedAccess: false)
precondition(!retention.resume(), "background or recovery invalidates foreground retention")
retention.suspend(allow: false, ready: true, grantedAccess: false)
retention.suspend(allow: true, ready: true, grantedAccess: false)
precondition(!retention.resume(), "later switch cannot revive background retention")
retention.suspend(allow: true, ready: true, grantedAccess: true)
precondition(!retention.resume(), "device access grants always require a fresh document")
retention.suspend(allow: true, ready: false, grantedAccess: false)
precondition(!retention.resume(), "an incomplete page retries normally")
retention.suspend(allow: false, ready: true, grantedAccess: false)
precondition(!retention.resume(), "app-only and ordinary departures reload")
print("PASS iOS: ${cases.length} destination, ${edgeCases.length} edge-band and ${swipeCases.length} lifecycle swipe cases")\n`,
    );
    execFileSync(
      "xcrun",
      [
        "swiftc",
        resolve(directory, "../ios/PreviewNavigation.swift"),
        join(output, "main.swift"),
        "-o",
        join(output, "swift-tests"),
      ],
      { stdio: "inherit" },
    );
    execFileSync(join(output, "swift-tests"), { stdio: "inherit" });
  }
  if (!process.argv.includes("--ios")) {
    const destinationJava = cases.map(
      ({ from, dx, dy, width, grant, expanded, ready, expected }, index) =>
        `if(!java.util.Objects.equals(PreviewNavigation.destination(${JSON.stringify(from)},${dx},${dy},${width},${grant},${expanded},${ready}),${JSON.stringify(expected)}))throw new AssertionError("case ${index}");`,
    );
    destinationJava.push(
      ...swipeCases.map(
        (
          { from, x, chrome, dx, dy, width, grant, expanded, ready, active, cancelled, expected },
          index,
        ) =>
          `if(!java.util.Objects.equals(PreviewNavigation.swipeDestination(${JSON.stringify(from)},${x},${chrome},${dx},${dy},${width},${grant},${expanded},${ready},${active},${cancelled}),${JSON.stringify(expected)}))throw new AssertionError("swipe ${index}");`,
      ),
    );
    const edgeJava = edgeCases.map(
      ({ x, width, expected }, index) =>
        `if(PreviewNavigation.beginsInEdgeBand(${Number.isNaN(x) ? "Double.NaN" : x},${width})!=${expected})throw new AssertionError("edge ${index}");`,
    );
    writeFileSync(
      join(output, "NavigationTest.java"),
      `package org.amble.preview; public class NavigationTest {public static void main(String[] args){${destinationJava.join("\n")}${edgeJava.join("\n")}System.out.println("PASS Android: ${cases.length} destination, ${edgeCases.length} edge-band and ${swipeCases.length} lifecycle swipe cases");}}`,
    );
    execFileSync(
      "javac",
      [
        "-d",
        output,
        resolve(directory, "../android/src/main/java/org/amble/preview/PreviewNavigation.java"),
        join(output, "NavigationTest.java"),
      ],
      { stdio: "inherit" },
    );
    execFileSync("java", ["-cp", output, "org.amble.preview.NavigationTest"], { stdio: "inherit" });
  }
} finally {
  rmSync(output, { recursive: true, force: true });
}
