import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { expect, it } from "vitest";

const SOURCE_ROOT = path.resolve(__dirname, "..");

// A second `withUnistyles` around the field drops its background, border and padding on web.
it("no screen wraps AdaptiveTextInput in withUnistyles", () => {
  const offenders = readdirSync(SOURCE_ROOT, { recursive: true, encoding: "utf8" })
    .filter((file) => /\.tsx?$/.test(file) && !/\.test\.tsx?$/.test(file))
    .filter((file) =>
      /withUnistyles\(\s*AdaptiveTextInput\b/.test(
        readFileSync(path.join(SOURCE_ROOT, file), "utf8"),
      ),
    );
  expect(offenders).toEqual([]);
}, 60_000);
