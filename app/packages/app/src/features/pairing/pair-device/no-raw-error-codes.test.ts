import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

// Error types stay internal: people read plain wording, never PAIR_DEVICE_* codes.
const FILES = [
  "../../../i18n/resources/phone-audit.ts",
  "page.tsx",
  "section.tsx",
  "share-app.tsx",
  "use-team-access.ts",
];

const CODES = ["PAIR_DEVICE_HOST_UNAVAILABLE", "PAIRING_RUNTIME_UPDATE_REQUIRED"];

describe("pair-device wording", () => {
  it.each(FILES)("%s shows no raw error code", (file) => {
    const source = readFileSync(path.join(__dirname, file), "utf8");
    for (const code of CODES) expect(source).not.toContain(code);
  });
});
