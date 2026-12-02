import { describe, expect, it, vi } from "vitest";
import {
  createTerminalAppearanceSettingsSchema,
  resolveTerminalAppearance,
  mergeTerminalAppearance,
  MAX_GHOSTTY_CONFIG_BYTES,
  isTerminalFontFamily,
} from "./index";
import {
  editTerminalAppearance,
  openTerminalAppearanceEditor,
} from "../../../../../../extensions/terminal-appearance/client/editor";
import { DEFAULT_TERMINAL_FONT_FAMILY } from "@/terminal/runtime/terminal-font";

import { parseGhosttyConfig } from "../../../../../../extensions/terminal-appearance/client/ghostty-import";

vi.mock("@/components/settings/search-select", () => ({ SettingsSearchSelect: () => null }));
vi.mock("@/components/settings/text-file-selection", () => ({ TextFileSelection: () => null }));

const bounds = { minFontSize: 9, maxFontSize: 22 };
describe("terminal appearance", () => {
  it.each(["123", "1 Mono", ".", "-", "inherit"])(
    "rejects bare CSS font value %s without losing the saved fallback",
    (fontFamily) => {
      expect(isTerminalFontFamily(fontFamily)).toBe(false);
      expect(
        createTerminalAppearanceSettingsSchema(bounds).parse({ fontFamily }).fontFamily,
      ).toBeUndefined();
      expect(parseGhosttyConfig(`font-family=${fontFamily}`, bounds)).toMatchObject({
        patch: {},
        errors: [{ line: 1, code: "invalidValue" }],
      });
      expect(editTerminalAppearance({ fontSize: 16 }, { fontFamily }, bounds).errors).toEqual([
        "fontFamily",
      ]);
      expect(
        resolveTerminalAppearance({
          theme: {},
          monoFontFamily: "monospace",
          codeFontSize: 12,
          appearance: { fontFamily },
        }).fontFamily,
      ).toBe("monospace");
    },
  );
  it.each([
    "INITIAL",
    "unset",
    "revert",
    "revert-layer",
    "default",
    "Font 123",
    "Font.Name",
    "serif Mono",
    "Font inherit",
  ])("rejects unsupported bare CSS family %s", (fontFamily) =>
    expect(isTerminalFontFamily(fontFamily)).toBe(false),
  );
  it.each([
    '"123"',
    '"inherit"',
    '"Font #1"',
    "'Family, One'",
    "Шрифт Моно",
    "日本語 Mono",
    "Menlo",
    "JetBrains Mono",
    "-Custom_Mono",
    "monospace",
    "ui-monospace",
    "system-ui",
    "serif",
    "sans-serif",
    "Menlo, monospace",
  ])("preserves valid quoted, non-ASCII and generic family %s", (fontFamily) => {
    expect(isTerminalFontFamily(fontFamily)).toBe(true);
    expect(createTerminalAppearanceSettingsSchema(bounds).parse({ fontFamily }).fontFamily).toBe(
      fontFamily,
    );
    expect(parseGhosttyConfig(`font-family=${fontFamily}`, bounds)).toMatchObject({
      patch: { fontFamily },
      errors: [],
    });
  });
  it("retains theme/code defaults and leaves the theme immutable", () => {
    const theme = { background: "#101010", foreground: "#ffffff", red: "#ff0000" };
    const result = resolveTerminalAppearance({ theme, monoFontFamily: "", codeFontSize: 12 });
    expect(result).toEqual({
      xtermTheme: theme,
      fontFamily: DEFAULT_TERMINAL_FONT_FAMILY,
      fontSize: 12,
    });
    const changed = resolveTerminalAppearance({
      theme,
      monoFontFamily: "monospace",
      codeFontSize: 12,
      appearance: { fontFamily: "Missing Font", fontSize: 15, colors: { background: "#222222" } },
    });
    expect(changed.fontFamily).toBe("Missing Font, monospace");
    expect(changed.xtermTheme).toEqual({ ...theme, background: "#222222" });
    expect(theme.background).toBe("#101010");
    expect(
      resolveTerminalAppearance({
        theme,
        monoFontFamily: "",
        codeFontSize: 12,
        appearance: { fontFamily: "Missing Font" },
      }).fontFamily,
    ).toBe(`Missing Font, ${DEFAULT_TERMINAL_FONT_FAMILY}`);
  });
  it("merges sparse colors and font fields without resetting unspecified overrides", () => {
    const current = {
      fontFamily: "Menlo",
      fontSize: 16,
      colors: { cursor: "#aabbcc", red: "#aa0000" },
    };
    expect(mergeTerminalAppearance(current, { colors: { red: "#ff0000" } })).toEqual({
      ...current,
      colors: { cursor: "#aabbcc", red: "#ff0000" },
    });
    expect(current.colors.red).toBe("#aa0000");
  });
  it("restores inheritance only for explicitly emptied fields", () => {
    const current = {
      fontFamily: "Menlo",
      fontSize: 16,
      colors: { cursor: "#aabbcc", red: "#aa0000" },
    };
    expect(editTerminalAppearance(current, { fontFamily: "", red: "" }, bounds)).toEqual({
      appearance: { fontSize: 16, colors: { cursor: "#aabbcc" } },
      errors: [],
    });
  });
  it("normalizes persisted overrides without accepting unrelated keys or unsafe fonts", () => {
    const schema = createTerminalAppearanceSettingsSchema(bounds);
    expect(
      schema.parse({
        fontFamily: "https://font",
        fontSize: 200,
        colors: { red: "abc", cursor: "bad!", bogus: "secret" },
        command: "secret",
      }),
    ).toEqual({
      fontFamily: undefined,
      fontSize: undefined,
      colors: { red: "#aabbcc", cursor: undefined },
    });
    expect(schema.catch({}).parse(null)).toEqual({});
  });
});
describe("reviewed Ghostty import", () => {
  it("rejects a malformed quoted font that would trap the fallback", () => {
    expect(parseGhosttyConfig('font-family = "Broken', bounds).errors).toEqual([
      { line: 1, code: "invalidValue" },
    ]);
    expect(
      createTerminalAppearanceSettingsSchema(bounds).parse({ fontFamily: '"Broken' }).fontFamily,
    ).toBeUndefined();
  });
  it("preserves a quoted font name containing a comment marker", () => {
    expect(parseGhosttyConfig('font-family = "Font #1" # comment', bounds)).toMatchObject({
      patch: { fontFamily: '"Font #1"' },
      errors: [],
    });
  });
  it.each(['"Broken', 'Broken"', '"A"B', "A,,B", "A,", "'Broken"])(
    "rejects malformed font list %s",
    (family) => {
      expect(parseGhosttyConfig(`font-family=${family}`, bounds).errors).toHaveLength(1);
    },
  );
  it("parses sparse supported fields and reports unsupported keys without values", () => {
    const review = parseGhosttyConfig(
      `# comment\nfont-family = "Missing Mono"\nfont-size = 14.5\nbackground = #123 # trailing\npalette = 1=abc\ncursor-color = 112233\ncommand = secret\ncursor-style = block`,
      bounds,
    );
    expect(review.errors).toEqual([]);
    expect(review.patch).toEqual({
      fontFamily: '"Missing Mono"',
      fontSize: 14.5,
      colors: { background: "#112233", red: "#aabbcc", cursor: "#112233" },
    });
    expect(review.unsupported).toEqual([
      { line: 7, key: "command" },
      { line: 8, key: "cursor-style" },
    ]);
    expect(JSON.stringify(review.unsupported)).not.toContain("secret");
  });
  it.each(["14px", "14garbage", "NaN", "Infinity", "1e1", "0x10", "8", "23", "", "-12"])(
    "rejects size %s",
    (value) => {
      const review = parseGhosttyConfig(`font-size = ${value}`, bounds);
      expect(review.errors).toEqual([{ line: 1, code: "invalidValue" }]);
      expect(review.patch).toEqual({});
    },
  );
  it.each(["1x=fff", "16=fff", "-1=fff", "1=rgba(0,0,0,1)", "1=#11223344"])(
    "rejects palette %s",
    (value) => {
      expect(parseGhosttyConfig(`palette = ${value}`, bounds).errors).toHaveLength(1);
    },
  );
  it.each([
    "/font.ttf",
    "C:\\font.ttf",
    "url(font)",
    "https://font",
    "mono; color:red",
    "x\u0000y",
  ])("rejects unsafe family %s", (value) => {
    expect(parseGhosttyConfig(`font-family = ${value}`, bounds).errors).toHaveLength(1);
  });
  it("handles repeated palette entries as last explicit value without creating empty slots", () => {
    expect(parseGhosttyConfig("palette=1=abc\npalette=2=def\npalette=1=123", bounds).patch).toEqual(
      { colors: { red: "#112233", green: "#ddeeff" } },
    );
  });
  it("bounds input by UTF-8 bytes, and returns no partial patch when oversized", () => {
    expect(parseGhosttyConfig("#".repeat(MAX_GHOSTTY_CONFIG_BYTES), bounds).errors).toEqual([]);
    expect(
      parseGhosttyConfig("font-size=14\n" + "é".repeat(MAX_GHOSTTY_CONFIG_BYTES / 2), bounds),
    ).toMatchObject({ patch: {}, errors: [{ line: 0, code: "tooLarge" }] });
  });
  it("does not interpret unsupported filesystem, subprocess or scrollback keys", () => {
    const review = parseGhosttyConfig(
      "config-file = ~/secret\ncommand = run\nscrollback-limit = 9999",
      bounds,
    );
    expect(review.patch).toEqual({});
    expect(review.unsupported.map(({ key }) => key)).toEqual([
      "config-file",
      "command",
      "scrollback-limit",
    ]);
  });
});
describe("terminal appearance editor lifecycle", () => {
  it("never applies a stale review, including uncommitted text read at Apply", async () => {
    const editor = openTerminalAppearanceEditor(bounds),
      save = vi.fn();
    editor.review("font-size=14");
    await editor.applyImport("font-size=99", {}, save);
    expect(save).not.toHaveBeenCalled();
    expect(editor.getState()).toMatchObject({ review: null, status: "reviewChanged" });
    editor.review("font-size=14");
    editor.setImportText("font-size=15");
    await editor.applyImport("font-size=15", {}, save);
    expect(save).not.toHaveBeenCalled();
  });
  it("uses current saved fields when applying a reviewed sparse import", async () => {
    const editor = openTerminalAppearanceEditor(bounds),
      save = vi.fn();
    editor.setField("fontFamily", "Draft family");
    editor.review("background=abc");
    await editor.applyImport(
      "background=abc",
      { fontSize: 18, colors: { cursor: "#123456" } },
      save,
    );
    expect(save).toHaveBeenCalledWith({
      fontSize: 18,
      colors: { cursor: "#123456", background: "#aabbcc" },
    });
    expect(editor.getState().edits.fontFamily).toBe("Draft family");
  });
  it("blocks all changes if any supported import value is invalid", async () => {
    const editor = openTerminalAppearanceEditor(bounds),
      save = vi.fn();
    editor.review("font-size=14\nfont-size=99");
    await editor.applyImport("font-size=14\nfont-size=99", {}, save);
    expect(save).not.toHaveBeenCalled();
  });
  it("preserves failed-save drafts and prevents duplicate submissions", async () => {
    const editor = openTerminalAppearanceEditor(bounds);
    let reject!: (error: Error) => void;
    const save = vi.fn(
      () =>
        new Promise<void>((_resolve, failure) => {
          reject = failure;
        }),
    );
    editor.setField("fontSize", "15");
    const pending = editor.applyEdits({}, save);
    await editor.applyEdits({}, save);
    expect(save).toHaveBeenCalledTimes(1);
    reject(new Error("private filesystem details"));
    await pending;
    expect(editor.getState()).toMatchObject({
      edits: { fontSize: "15" },
      busy: false,
      status: "saveFailed",
    });
  });
  it("blocks invalid drafts and resets only terminal appearance", async () => {
    const editor = openTerminalAppearanceEditor(bounds),
      save = vi.fn();
    editor.setField("fontSize", "15px");
    await editor.applyEdits({}, save);
    expect(save).not.toHaveBeenCalled();
    expect(editor.getState().status).toBe("invalidFields");
    await editor.reset(save);
    expect(save).toHaveBeenCalledWith({});
  });
});
