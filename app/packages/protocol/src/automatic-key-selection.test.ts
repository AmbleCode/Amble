import { expect, test } from "vitest";
import {
  AUTOMATIC_KEY_SELECTION_LABEL,
  getAutomaticKeySelection,
  selectAutomaticKeys,
} from "./automatic-key-selection.js";

const keys = [{ id: "a" }, { id: "b" }];
test("missing membership preserves legacy pools; explicit empty membership disables switching", () => {
  expect(selectAutomaticKeys(keys, "cli:codex", getAutomaticKeySelection({}))).toEqual(keys);
  const selection = getAutomaticKeySelection({
    [AUTOMATIC_KEY_SELECTION_LABEL]: '{"cli:codex":[]}',
  });
  expect(selectAutomaticKeys(keys, "cli:codex", selection)).toEqual([]);
  expect(selectAutomaticKeys(keys, "cli:claude", selection)).toEqual(keys);
});
test("membership never adds unavailable, stale, duplicate or other-service IDs", () => {
  expect(
    selectAutomaticKeys(keys, "cli:codex", { "cli:codex": ["b", "b", "gone", "other"] }),
  ).toEqual([{ id: "b" }]);
});
test.each(["{", "[]", "null", '{"cli:codex":[12]}', "x".repeat(100_001)])(
  "invalid membership fails closed",
  (value) => {
    expect(
      selectAutomaticKeys(
        keys,
        "cli:codex",
        getAutomaticKeySelection({ [AUTOMATIC_KEY_SELECTION_LABEL]: value }),
      ),
    ).toEqual([]);
  },
);
