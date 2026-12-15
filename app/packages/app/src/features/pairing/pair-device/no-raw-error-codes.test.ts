import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

// Error types stay internal: people read plain wording, never PAIR_DEVICE_* codes.
const FILES = [
  "../../../i18n/resources/phone-audit.ts",
  "page.tsx",
  "section.tsx",
  "share-app.tsx",
];

describe("pair-device wording", () => {
  it.each(FILES)("%s shows no raw PAIR_DEVICE_HOST_UNAVAILABLE code", (file) => {
    const source = readFileSync(path.join(__dirname, file), "utf8");
    expect(source).not.toContain("PAIR_DEVICE_HOST_UNAVAILABLE");
  });
});
