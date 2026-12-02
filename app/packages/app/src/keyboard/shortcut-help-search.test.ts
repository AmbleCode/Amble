// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import { describe, expect, it } from "vitest";
import {
  buildEffectiveBindings,
  buildKeyboardShortcutHelpSections,
  UNASSIGNED_COMBO,
  type ShortcutOverrides,
} from "./keyboard-shortcuts";
import { filterShortcutHelpSections, shortcutSearchText } from "./shortcut-help-search";

const MAC_DESKTOP = { isMac: true, usesDesktopBindings: true };
const NEW_WORKSPACE_BINDING = "workspace-new-cmd-n-mac";

/**
 * The i18n port, filled with the real English strings the rows use. Translation
 * is the only dependency the filter cannot compute, so it is injected rather
 * than mocked.
 */
const EN: Record<string, string> = {
  "settings.shortcuts.sections.projects": "Projects",
  "settings.shortcuts.help.newWorkspace": "New",
  "settings.shortcuts.help.openProject": "Open project",
};

function translate(key: string): string {
  return EN[key] ?? key;
}

function filter(query: string, overrides: ShortcutOverrides = {}) {
  return filterShortcutHelpSections({
    sections: buildKeyboardShortcutHelpSections(MAC_DESKTOP, buildEffectiveBindings(overrides)),
    query,
    translate,
    shortcutOs: "mac",
  });
}

function matchedRowIds(query: string, overrides: ShortcutOverrides = {}): string[] {
  return filter(query, overrides).flatMap((section) => section.rows.map((row) => row.id));
}

describe("shortcutSearchText", () => {
  it("covers the tokens, the rendered badge, and the modifier aliases", () => {
    const text = shortcutSearchText([["mod", "N"]], "mac");

    expect(text).toContain("mod N");
    expect(text).toContain("⌘N");
    expect(text).toContain("cmd+N");
    expect(text).toContain("command+N");
  });

  it("uses the non-mac modifier aliases for ctrl combos", () => {
    const text = shortcutSearchText([["ctrl", "T"]], "non-mac");

    expect(text).toContain("ctrl T");
    expect(text).toContain("ctrl+T");
    expect(text).toContain("control+T");
    expect(text).not.toContain("cmd+T");
  });

  // The alias expansion is combinatorial, so a flattened chord would multiply
  // the two combos together and invent spellings for keys never pressed at once.
  it("keeps a multi-step chord's combos apart", () => {
    const text = shortcutSearchText(
      [
        ["mod", "K"],
        ["mod", "N"],
      ],
      "mac",
    );

    expect(text).toContain("cmd+K");
    expect(text).toContain("cmd+N");
    expect(text).not.toContain("cmd+K+cmd+N");
  });
});

describe("filterShortcutHelpSections", () => {
  it("returns every section for a blank query", () => {
    expect(filter("  ")).toHaveLength(buildKeyboardShortcutHelpSections(MAC_DESKTOP).length);
  });

  it("matches a row by its label", () => {
    expect(matchedRowIds("new")).toContain("new-workspace");
  });

  it("matches a row by the rendered badge", () => {
    expect(matchedRowIds("⌘n")).toContain("new-workspace");
  });

  it("matches a row by a spelled-out modifier", () => {
    expect(matchedRowIds("command+n")).toContain("new-workspace");
  });

  it("matches a non-mac row by its spelled-out control modifier", () => {
    const sections = buildKeyboardShortcutHelpSections({ isMac: false, usesDesktopBindings: true });
    const matched = filterShortcutHelpSections({
      sections,
      query: "control+t",
      translate,
      shortcutOs: "non-mac",
    }).flatMap((section) => section.rows);

    expect(matched.map((row) => row.id)).toContain("workspace-tab-new");
  });

  // The reported bug, from the search side: the cheat sheet has to stop finding
  // a row by keys the user has rebound away from.
  it("finds a rebound row by its new keys and not by the superseded default", () => {
    const overrides = { [NEW_WORKSPACE_BINDING]: "Cmd+Shift+K" };

    expect(matchedRowIds("cmd+shift+k", overrides)).toContain("new-workspace");
    expect(matchedRowIds("cmd+n", overrides)).not.toContain("new-workspace");
  });

  it("finds a captured combo regardless of modifier order in the query", () => {
    const overrides = { [NEW_WORKSPACE_BINDING]: "Shift+Cmd+K" };

    expect(matchedRowIds("command+shift+k", overrides)).toContain("new-workspace");
    expect(matchedRowIds("shift+cmd+k", overrides)).toContain("new-workspace");
    expect(matchedRowIds("control+shift+k", overrides)).not.toContain("new-workspace");
  });

  it("still finds an unassigned row by its label", () => {
    const overrides = { [NEW_WORKSPACE_BINDING]: UNASSIGNED_COMBO };

    expect(matchedRowIds("new", overrides)).toContain("new-workspace");
    expect(matchedRowIds("cmd+n", overrides)).not.toContain("new-workspace");
  });

  it("keeps every row of a section whose own title matches", () => {
    const matched = filter("layout").find((section) => section.id === "layout");
    const all = buildKeyboardShortcutHelpSections(MAC_DESKTOP).find(
      (section) => section.id === "layout",
    );

    expect(matched?.rows).toHaveLength(all?.rows.length ?? 0);
  });

  it("drops a section whose rows all miss", () => {
    expect(filter("no shortcut spells this")).toEqual([]);
  });
});
