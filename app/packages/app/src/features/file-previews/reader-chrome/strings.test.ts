import { describe, expect, it } from "vitest";
import { filterOutline, outlineSelectedIndex } from "./outline-model";
import { fidelityDescriptor, type ReaderFidelityKind } from "./fidelity";
import { statusPresentation, type ReaderStatusKind } from "./status";
import {
  READER_CHROME_STRINGS,
  SHARED_APP_KEYS,
  createStrings,
  readerText,
  type ReaderChromeStringKey,
} from "./strings";

describe("reader chrome strings", () => {
  const entries = Object.entries(READER_CHROME_STRINGS);

  it("namespaces every key and gives it English text", () => {
    for (const [key, text] of entries) {
      expect(key.startsWith("readerChrome.")).toBe(true);
      expect(text.trim().length).toBeGreaterThan(0);
    }
  });

  it("uses only known interpolation placeholders", () => {
    const allowed = new Set(["current", "total", "scanned", "percent", "label"]);
    for (const [, text] of entries)
      for (const match of text.matchAll(/\{\{(\w+)\}\}/g)) expect(allowed.has(match[1])).toBe(true);
  });

  it("passes the English text as the default value with interpolation values", () => {
    const calls: [string, Record<string, unknown>][] = [];
    const t = (key: string, options?: Record<string, unknown>) => (
      calls.push([key, options ?? {}]),
      key
    );
    readerText(t, "readerChrome.find.count", { current: 2, total: 9 });
    expect(calls[0]).toEqual([
      "readerChrome.find.count",
      { defaultValue: "{{current}} of {{total}}", current: 2, total: 9 },
    ]);
  });

  it("resolves shared meanings through their existing app keys with English defaults", () => {
    const keys: string[] = [];
    const t = (key: string, options?: Record<string, unknown>) => (
      keys.push(key),
      String(options?.defaultValue)
    );
    expect(readerText(t, "readerChrome.status.retry")).toBe("Retry");
    expect(readerText(t, "readerChrome.copy.action")).toBe("Copy");
    expect(readerText(t, "readerChrome.status.details")).toBe("Details");
    expect(keys).toEqual(["common.actions.retry", "common.actions.copy", "common.actions.details"]);
    for (const key of Object.keys(SHARED_APP_KEYS)) expect(key in READER_CHROME_STRINGS).toBe(true);
  });

  it("maps every fidelity kind and status kind to an existing string", () => {
    const fidelity: ReaderFidelityKind[] = [
      "content-preview",
      "saved-preview",
      "saved-thumbnail",
      "text-only",
      "saved-values",
      "reflowed-text",
      "read-only-archive",
      "legacy-preview",
    ];
    for (const kind of fidelity) {
      const d = fidelityDescriptor(kind);
      expect(d.labelKey in READER_CHROME_STRINGS).toBe(true);
      expect(["info", "warning"]).toContain(d.tone);
    }
    const statuses: ReaderStatusKind[] = [
      "loading",
      "empty",
      "unavailable",
      "disconnected",
      "denied",
      "failed",
    ];
    for (const kind of statuses) {
      const p = statusPresentation(kind);
      expect(p.titleKey in READER_CHROME_STRINGS).toBe(true);
      expect(p.alert).toBe(p.alertVariant !== null);
    }
  });

  it("warns for partial renderings and offers the original only where it can resolve the state", () => {
    expect(fidelityDescriptor("saved-thumbnail").tone).toBe("warning");
    expect(fidelityDescriptor("text-only").tone).toBe("warning");
    expect(statusPresentation("loading").busy).toBe(true);
    expect(statusPresentation("failed").offersDownload).toBe(true);
    expect(statusPresentation("denied").offersDownload).toBe(false);
    expect(statusPresentation("disconnected").offersDownload).toBe(false);
  });

  it("createStrings supplies English defaults per feature", () => {
    const text = createStrings({ "feature.hello": "Hello {{name}}" });
    const t = (key: string, options?: Record<string, unknown>) =>
      `${key}|${String(options?.defaultValue)}|${String(options?.name)}`;
    expect(text(t, "feature.hello", { name: "Ada" })).toBe("feature.hello|Hello {{name}}|Ada");
  });

  it("has a translation key type that rejects unknown keys at compile time", () => {
    const key: ReaderChromeStringKey = "readerChrome.copy.copied";
    expect(READER_CHROME_STRINGS[key]).toBe("Copied");
  });
});

describe("filterOutline", () => {
  const items = [
    { id: "1", label: "Introduction" },
    { id: "2", label: "Café menu", level: 1 },
    { id: "3", label: "Conclusion" },
  ];

  it("keeps everything for an empty query", () => {
    expect(filterOutline(items, "  ").map((r) => r.item.id)).toEqual(["1", "2", "3"]);
  });

  it("matches folded text and marks the original characters", () => {
    const rows = filterOutline(items, "cafe");
    expect(rows).toHaveLength(1);
    expect(rows[0].marks).toEqual([{ start: 0, length: 4 }]);
  });

  it("finds the selected row in the filtered list", () => {
    const rows = filterOutline(items, "con");
    expect(outlineSelectedIndex(rows, "3")).toBe(0);
    expect(outlineSelectedIndex(rows, "1")).toBe(-1);
    expect(outlineSelectedIndex(rows, undefined)).toBe(-1);
  });
});
