import { describe, expect, it } from "vitest";
import { libraryBackupResources } from "./resources/library-backup";

describe("Backup strings", () => {
  const locales = Object.keys(libraryBackupResources) as Array<keyof typeof libraryBackupResources>;
  it.each(locales)("%s has the same nonempty keys as English", (locale) => {
    const entries = Object.entries(libraryBackupResources[locale]);
    expect(entries.map(([key]) => key)).toEqual(Object.keys(libraryBackupResources.en));
    for (const [, text] of entries) expect(text.trim()).not.toBe("");
  });
});
