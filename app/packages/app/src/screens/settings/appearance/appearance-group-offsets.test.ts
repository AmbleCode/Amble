import { expect, test } from "vitest";
import {
  resolveAppearanceGroupOffset,
  resolveAppearanceRevealOffset,
} from "./appearance-group-offsets";

const VISUAL = "settings-appearance-visual";
const CHAT = "settings-appearance-chat-detail";
const FONTS = "settings-appearance-fonts";

test("the Visual group offset is relative to the Appearance root", () => {
  expect(resolveAppearanceGroupOffset(VISUAL, 100, 400, { [VISUAL]: 20 })).toBe(120);
});

test("the indicator is outside Advanced and reveals before disclosure measurements exist", () => {
  const indicator = "settings-appearance-indicator";
  expect(resolveAppearanceGroupOffset(indicator, 100, null, { [indicator]: 260 })).toBe(360);
  expect(resolveAppearanceGroupOffset(indicator, null, null, { [indicator]: 260 })).toBeNull();
});

test("advanced groups add the disclosure wrapper so each target is distinct", () => {
  const offsets = { [CHAT]: 40, [FONTS]: 260 };
  const chat = resolveAppearanceGroupOffset(CHAT, 100, 300, offsets);
  const fonts = resolveAppearanceGroupOffset(FONTS, 100, 300, offsets);
  expect(chat).toBe(440);
  expect(fonts).toBe(660);
  expect(chat).not.toBe(fonts);
});

test("an unmeasured group defers (null) instead of scrolling to a stale zero", () => {
  // Guided opens the disclosure first, so its children are not measured yet.
  expect(resolveAppearanceGroupOffset(FONTS, 100, 300, {})).toBeNull();
  expect(resolveAppearanceGroupOffset(FONTS, null, 300, { [FONTS]: 260 })).toBeNull();
  expect(resolveAppearanceGroupOffset(FONTS, 100, null, { [FONTS]: 260 })).toBeNull();
});

test("a deferred Guided target resolves once its group is measured", () => {
  const before = resolveAppearanceGroupOffset(FONTS, 100, 300, { [CHAT]: 40 });
  expect(before).toBeNull();
  const after = resolveAppearanceGroupOffset(FONTS, 100, 300, { [CHAT]: 40, [FONTS]: 260 });
  expect(after).toBe(660);
});

const CODE_SIZE = "settings-appearance-font-code-size";

test("an individual row adds its offset within its group card", () => {
  const groups = { [FONTS]: 260 };
  const rows = { [CODE_SIZE]: 180 };
  expect(resolveAppearanceRevealOffset(CODE_SIZE, 100, 300, groups, rows, FONTS)).toBe(840);
});

test("a row defers until both its own and its group's offsets are measured", () => {
  expect(
    resolveAppearanceRevealOffset(CODE_SIZE, 100, 300, { [FONTS]: 260 }, {}, FONTS),
  ).toBeNull();
  expect(
    resolveAppearanceRevealOffset(CODE_SIZE, 100, 300, {}, { [CODE_SIZE]: 180 }, FONTS),
  ).toBeNull();
  expect(
    resolveAppearanceRevealOffset(
      CODE_SIZE,
      100,
      null,
      { [FONTS]: 260 },
      { [CODE_SIZE]: 180 },
      FONTS,
    ),
  ).toBeNull();
});

test("a group anchor still resolves through the group path", () => {
  const groups = { [FONTS]: 260 };
  expect(resolveAppearanceRevealOffset(FONTS, 100, 300, groups, {}, FONTS)).toBe(660);
});
