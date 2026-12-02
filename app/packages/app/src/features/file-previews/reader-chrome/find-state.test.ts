import { describe, expect, it } from "vitest";
import type { FindMatch } from "./find-model";
import {
  findKey,
  findReducer,
  findView,
  INITIAL_FIND_STATE,
  type FindAction,
  type FindState,
} from "./find-state";

const match = (ordinal: number): FindMatch => ({
  itemIndex: ordinal,
  itemId: String(ordinal),
  start: 0,
  end: 1,
  ordinal,
});
const matches = (n: number) => Array.from({ length: n }, (_, i) => match(i));
const run = (actions: FindAction[], from: FindState = INITIAL_FIND_STATE) =>
  actions.reduce(findReducer, from);
const done = (
  key: string,
  n: number,
  extra: Partial<{ limited: boolean; truncated: boolean }> = {},
): FindAction => ({
  type: "scan-done",
  key,
  matches: matches(n),
  limited: extra.limited ?? false,
  truncated: extra.truncated ?? false,
});

describe("find state", () => {
  const key = findKey(1, "word");

  it("selects the first match of a finished scan and exposes counts", () => {
    const state = run([{ type: "open" }, { type: "set-query", query: "word" }, done(key, 4)]);
    const view = findView(state);
    expect(view).toMatchObject({ total: 4, current: 0, scanning: false, failed: false });
    expect(view.currentMatch?.ordinal).toBe(0);
  });

  it("steps with wrap-around and ignores steps without results", () => {
    const base = run([{ type: "set-query", query: "word" }, done(key, 3)]);
    expect(findView(run([{ type: "step", direction: -1 }], base)).current).toBe(2);
    expect(
      findView(
        run(
          [
            { type: "step", direction: 1 },
            { type: "step", direction: 1 },
            { type: "step", direction: 1 },
          ],
          base,
        ),
      ).current,
    ).toBe(0);
    const empty = run([{ type: "step", direction: 1 }]);
    expect(empty).toBe(INITIAL_FIND_STATE);
  });

  it("keeps the selected ordinal across close, hide and a repeat scan of the same key", () => {
    let state = run([{ type: "open" }, { type: "set-query", query: "word" }, done(key, 10)]);
    state = run(
      [
        { type: "step", direction: 1 },
        { type: "step", direction: 1 },
        { type: "step", direction: 1 },
      ],
      state,
    );
    expect(findView(state).current).toBe(3);
    state = run([{ type: "close" }, { type: "scan-clear" }], state);
    expect(findView(state)).toMatchObject({ current: -1, total: 0, matches: [] });
    expect(state.query).toBe("word");
    state = run([{ type: "open" }, { type: "scan-start", total: 5 }, done(key, 10)], state);
    expect(findView(state).current).toBe(3);
  });

  it("clamps a retained ordinal when the result count shrank", () => {
    let state = run([{ type: "set-query", query: "word" }, done(key, 10)]);
    state = run([{ type: "step", direction: -1 }], state); // wraps to 9
    expect(findView(state).current).toBe(9);
    state = run([{ type: "scan-clear" }, done(key, 4)], state);
    expect(findView(state).current).toBe(3);
  });

  it("resets the selection for a different query or a different source", () => {
    let state = run([
      { type: "set-query", query: "word" },
      done(key, 10),
      { type: "step", direction: 1 },
    ]);
    state = run([{ type: "set-query", query: "words" }], state);
    expect(state.current).toBe(-1);
    state = run([done(findKey(1, "words"), 5)], state);
    expect(findView(state).current).toBe(0);
    state = run([{ type: "step", direction: 1 }, done(findKey(2, "words"), 5)], state);
    expect(findView(state).current).toBe(0);
  });

  it("represents a failed scan distinctly from no matches, and recovers", () => {
    let state = run([
      { type: "set-query", query: "word" },
      { type: "scan-start", total: 3 },
      { type: "scan-failed" },
    ]);
    expect(findView(state)).toMatchObject({ failed: true, total: 0, scanning: false });
    state = run([{ type: "scan-start", total: 3 }, done(key, 0)], state);
    expect(findView(state)).toMatchObject({ failed: false, total: 0, current: -1 });
  });

  it("reports progress only while scanning and carries limited/truncated flags", () => {
    let state = run([
      { type: "set-query", query: "word" },
      { type: "scan-start", total: 8 },
      { type: "scan-progress", scanned: 3, total: 8 },
    ]);
    expect(findView(state).progress).toEqual({ scanned: 3, total: 8 });
    state = run(
      [
        done(key, 2, { limited: true, truncated: true }),
        { type: "scan-progress", scanned: 9, total: 9 },
      ],
      state,
    );
    expect(findView(state)).toMatchObject({ progress: null, limited: true, truncated: true });
  });

  it("is idempotent for repeated open, close and identical queries", () => {
    const opened = run([{ type: "open" }]);
    expect(findReducer(opened, { type: "open" })).toBe(opened);
    expect(findReducer(INITIAL_FIND_STATE, { type: "close" })).toBe(INITIAL_FIND_STATE);
    expect(findReducer(INITIAL_FIND_STATE, { type: "set-query", query: "" })).toBe(
      INITIAL_FIND_STATE,
    );
  });
});
