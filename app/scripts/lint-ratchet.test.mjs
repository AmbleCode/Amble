import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import test from "node:test";

import {
  compare,
  countDiagnostics,
  main,
  nextBaseline,
  normalizeFile,
  parseBaseline,
  serializeBaseline,
} from "./lint-ratchet.mjs";

const diagnostic = (filename, code, severity = "error") => ({ filename, code, severity });

function quietLog() {
  const lines = [];
  return {
    lines,
    log: (...args) => lines.push(args.join(" ")),
    error: (...args) => lines.push(args.join(" ")),
  };
}

function withFiles(run) {
  const dir = mkdtempSync(path.join(tmpdir(), "lint-ratchet-"));
  try {
    return run(dir);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

test("paths are app-relative with forward slashes on every platform", () => {
  assert.equal(normalizeFile("packages\\app\\src\\a.tsx"), "packages/app/src/a.tsx");
  assert.equal(normalizeFile("./packages/app/src/a.tsx"), "packages/app/src/a.tsx");
  const appDir = path.resolve("some-app");
  assert.equal(normalizeFile(path.join(appDir, "packages", "x.ts"), appDir), "packages/x.ts");
});

test("counts errors per file and rule, ignores warnings, and sorts keys", () => {
  const counts = countDiagnostics({
    diagnostics: [
      diagnostic("packages\\b.ts", "eslint(no-shadow)"),
      diagnostic("packages/b.ts", "eslint(no-shadow)"),
      diagnostic("packages/a.ts", "eslint(complexity)"),
      diagnostic("packages/a.ts", "eslint(no-nested-ternary)", "warning"),
    ],
  });
  assert.deepEqual(counts, {
    "packages/a.ts": { "eslint(complexity)": 1 },
    "packages/b.ts": { "eslint(no-shadow)": 2 },
  });
  assert.deepEqual(Object.keys(counts), ["packages/a.ts", "packages/b.ts"]);
});

test("rejects output that is not oxlint JSON", () => {
  assert.throws(() => countDiagnostics({ nope: [] }), /--format json/);
});

test("a count above the baseline is an increase; a new file or rule counts from zero", () => {
  const baseline = { "a.ts": { r1: 2 }, "gone.ts": { r1: 1 } };
  const current = { "a.ts": { r1: 3, r2: 1 }, "new.ts": { r1: 1 } };
  const { increases, decreases } = compare(baseline, current);
  assert.deepEqual(increases, [
    { file: "a.ts", rule: "r1", allowed: 2, found: 3 },
    { file: "a.ts", rule: "r2", allowed: 0, found: 1 },
    { file: "new.ts", rule: "r1", allowed: 0, found: 1 },
  ]);
  assert.deepEqual(decreases, [{ file: "gone.ts", rule: "r1", allowed: 1, found: 0 }]);
});

test("the next baseline only shrinks unless increases are accepted", () => {
  const baseline = { "a.ts": { r1: 2, r2: 5 }, "b.ts": { r1: 1 } };
  const current = { "a.ts": { r1: 4, r2: 3 }, "c.ts": { r1: 1 } };
  assert.deepEqual(nextBaseline(baseline, current), { "a.ts": { r1: 2, r2: 3 } });
  assert.deepEqual(nextBaseline(baseline, current, { acceptIncreases: true }), current);
});

test("the serialized baseline round-trips and records its total", () => {
  const counts = { "b.ts": { r: 1 }, "a.ts": { r: 2 } };
  const text = serializeBaseline(counts, "1.61.0");
  assert.equal(JSON.parse(text).total, 3);
  assert.ok(text.endsWith("}\n"));
  assert.deepEqual(parseBaseline(text), { "a.ts": { r: 2 }, "b.ts": { r: 1 } });
  assert.throws(() => parseBaseline(JSON.stringify({ version: 99, files: {} })), /version/);
});

test("main fails on a regression and names it", () => {
  withFiles((dir) => {
    const baseline = path.join(dir, "baseline.json");
    const input = path.join(dir, "oxlint.json");
    writeFileSync(baseline, serializeBaseline({ "a.ts": { r1: 1 } }, "x"));
    writeFileSync(
      input,
      JSON.stringify({ diagnostics: [diagnostic("a.ts", "r1"), diagnostic("a.ts", "r1")] }),
    );
    const out = quietLog();
    assert.equal(main(["--input", input, "--baseline", baseline], out), 1);
    assert.ok(out.lines.some((line) => line.includes("a.ts  r1  1 -> 2")));
  });
});

test("main passes at or below the baseline, and --update shrinks it", () => {
  withFiles((dir) => {
    const baseline = path.join(dir, "baseline.json");
    const input = path.join(dir, "oxlint.json");
    writeFileSync(baseline, serializeBaseline({ "a.ts": { r1: 3 }, "b.ts": { r1: 1 } }, "x"));
    writeFileSync(input, JSON.stringify({ diagnostics: [diagnostic("a.ts", "r1")] }));
    assert.equal(main(["--input", input, "--baseline", baseline], quietLog()), 0);
    assert.equal(main(["--input", input, "--baseline", baseline, "--update"], quietLog()), 0);
    assert.deepEqual(parseBaseline(readFileSync(baseline, "utf8")), { "a.ts": { r1: 1 } });
  });
});

test("--update refuses to grow the baseline unless increases are accepted", () => {
  withFiles((dir) => {
    const baseline = path.join(dir, "baseline.json");
    const input = path.join(dir, "oxlint.json");
    const before = serializeBaseline({ "a.ts": { r1: 1 } }, "x");
    writeFileSync(baseline, before);
    writeFileSync(input, JSON.stringify({ diagnostics: [diagnostic("b.ts", "r1")] }));
    assert.equal(main(["--input", input, "--baseline", baseline, "--update"], quietLog()), 1);
    assert.equal(readFileSync(baseline, "utf8"), before);
    assert.equal(
      main(
        ["--input", input, "--baseline", baseline, "--update", "--accept-increases"],
        quietLog(),
      ),
      0,
    );
    assert.deepEqual(parseBaseline(readFileSync(baseline, "utf8")), { "b.ts": { r1: 1 } });
  });
});

test("a missing baseline fails the check", () => {
  withFiles((dir) => {
    const input = path.join(dir, "oxlint.json");
    writeFileSync(input, JSON.stringify({ diagnostics: [] }));
    const args = ["--input", input, "--baseline", path.join(dir, "missing.json")];
    assert.equal(main(args, quietLog()), 1);
  });
});
