import { expect, test } from "vitest";
import {
  APP_LIBRARY_GRID_MAX_APPS,
  APP_LIBRARY_MAX_COLUMNS,
  APP_LIBRARY_MIN_COLUMNS,
  APP_LIBRARY_TILE_WIDTH,
  APP_LIBRARY_TILE_WIDTH_COMPACT,
  appLibraryColumns,
  appLibraryTileWidth,
  resolveAppLibraryLayout,
} from "./app-library-layout";

const GAP = 12;

test("gives an empty library the focused empty state without search or a count", () => {
  expect(resolveAppLibraryLayout(0, { width: 1024, gap: GAP })).toEqual({
    tier: "empty",
    columns: 6,
    showSearch: false,
    showRecents: false,
    showCount: false,
  });
});

test("gives a sole app the same grid as other saved apps", () => {
  expect(resolveAppLibraryLayout(1, { width: 1024, gap: GAP })).toMatchObject({
    tier: "grid",
    showSearch: false,
    showRecents: false,
    showCount: true,
  });
});

test("keeps 2 to 7 apps on a plain grid with no search", () => {
  for (const count of [2, 5, APP_LIBRARY_GRID_MAX_APPS]) {
    expect(resolveAppLibraryLayout(count, { width: 1024, gap: GAP })).toMatchObject({
      tier: "grid",
      showSearch: false,
      showRecents: false,
      showCount: true,
    });
  }
});

test("turns on search from 8 apps and adds the jump-back-in row only once an app was opened", () => {
  expect(resolveAppLibraryLayout(8, { width: 1024, gap: GAP })).toMatchObject({
    tier: "browsable",
    showSearch: true,
    showRecents: false,
  });
  expect(resolveAppLibraryLayout(30, { width: 1024, gap: GAP, hasRecents: true })).toMatchObject({
    tier: "browsable",
    showSearch: true,
    showRecents: true,
  });
});

test("counts the saved apps in every tier that has any", () => {
  expect(resolveAppLibraryLayout(-3, { gap: GAP }).tier).toBe("empty");
  expect(resolveAppLibraryLayout(7.9, { gap: GAP }).tier).toBe("grid");
  expect(resolveAppLibraryLayout(12, { gap: GAP }).tier).toBe("browsable");
});

test("fits compact columns to the measured width", () => {
  expect(appLibraryColumns({ width: 288, gap: GAP, isCompact: true })).toBe(2);
  expect(appLibraryColumns({ width: 390, gap: GAP, isCompact: true })).toBe(3);
  expect(appLibraryColumns({ width: 800, gap: GAP, isCompact: true })).toBe(7);
});

test("fits wider tiles on a roomy layout and caps the grid", () => {
  expect(appLibraryColumns({ width: 1024, gap: GAP, isCompact: false })).toBe(6);
  expect(appLibraryColumns({ width: 1440, gap: GAP, isCompact: false })).toBe(8);
  expect(appLibraryColumns({ width: 400, gap: GAP, isCompact: false })).toBe(2);
});

test("never drops below the minimum column floor, including before the first layout pass", () => {
  expect(appLibraryColumns({ width: 0, gap: GAP, isCompact: false })).toBe(APP_LIBRARY_MIN_COLUMNS);
  expect(appLibraryColumns({ width: 120, gap: GAP, isCompact: true })).toBe(
    APP_LIBRARY_MIN_COLUMNS,
  );
  expect(appLibraryColumns({ width: Number.NaN, gap: GAP, isCompact: true })).toBe(
    APP_LIBRARY_MIN_COLUMNS,
  );
  expect(APP_LIBRARY_MAX_COLUMNS).toBe(8);
});

test("names the tile target the columns are measured against", () => {
  expect(appLibraryTileWidth(true)).toBe(APP_LIBRARY_TILE_WIDTH_COMPACT);
  expect(appLibraryTileWidth(false)).toBe(APP_LIBRARY_TILE_WIDTH);
  // 3 compact cells and two gaps fit a 390px container without shrinking the labels.
  expect(appLibraryColumns({ width: 390, gap: GAP, isCompact: true })).toBe(3);
});
