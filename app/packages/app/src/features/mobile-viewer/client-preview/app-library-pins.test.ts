import { expect, test } from "vitest";
import {
  APP_LIBRARY_RECENTS_LIMIT,
  capAppLibraryRecents,
  normalizeAppLibraryRecents,
  orderAppLibraryConnections,
  recordAppLibraryOpen,
  useAppLibraryRecents,
} from "./app-library-pins";

const connections = [
  { connectionId: "stock", label: "Stockroom" },
  { connectionId: "notes", label: "Field Notes" },
  { connectionId: "day", label: "Daybook" },
];

const ids = (result: readonly { connectionId: string }[]) =>
  result.map((connection) => connection.connectionId);

test("orders pinned apps first in the order they were pinned", () => {
  expect(
    ids(
      orderAppLibraryConnections({
        connections,
        pinnedConnectionIds: ["day", "notes"],
      }),
    ),
  ).toEqual(["day", "notes", "stock"]);
});

test("ignores pins for connections that are no longer saved", () => {
  expect(
    orderAppLibraryConnections({
      connections,
      pinnedConnectionIds: ["removed"],
    }),
  ).toEqual(connections);
});

test("keeps the host order when nothing is pinned and nothing was opened", () => {
  expect(ids(orderAppLibraryConnections({ connections, pinnedConnectionIds: [] }))).toEqual([
    "stock",
    "notes",
    "day",
  ]);
});

test("puts the most recently opened app first, then the older open, then the host order", () => {
  expect(
    ids(
      orderAppLibraryConnections({
        connections,
        pinnedConnectionIds: [],
        lastOpenedAt: { day: 20, stock: 10 },
      }),
    ),
  ).toEqual(["day", "stock", "notes"]);
});

test("keeps pinned apps ahead of a more recently opened app", () => {
  expect(
    ids(
      orderAppLibraryConnections({
        connections,
        pinnedConnectionIds: ["notes"],
        lastOpenedAt: { stock: 99 },
      }),
    ),
  ).toEqual(["notes", "stock", "day"]);
});

test("ignores recents for connection ids that are no longer saved", () => {
  expect(
    ids(
      orderAppLibraryConnections({
        connections,
        pinnedConnectionIds: [],
        lastOpenedAt: { removed: 99 },
      }),
    ),
  ).toEqual(["stock", "notes", "day"]);
});

test("falls back to the host order for apps that were never opened", () => {
  expect(
    ids(
      orderAppLibraryConnections({
        connections,
        pinnedConnectionIds: [],
        lastOpenedAt: { notes: 5 },
      }),
    ),
  ).toEqual(["notes", "stock", "day"]);
});

test("caps stored recents to the newest fifty", () => {
  const lastOpenedAt: Record<string, number> = {};
  for (let index = 0; index < APP_LIBRARY_RECENTS_LIMIT + 12; index++) {
    lastOpenedAt[`app-${index}`] = index;
  }
  const capped = capAppLibraryRecents(lastOpenedAt);
  expect(Object.keys(capped)).toHaveLength(APP_LIBRARY_RECENTS_LIMIT);
  // The oldest ids are the ones dropped; the newest survive.
  expect(capped["app-61"]).toBe(61);
  expect(capped["app-0"]).toBeUndefined();
  expect(capped["app-11"]).toBeUndefined();
  expect(capped["app-12"]).toBe(12);
});

test("validates a persisted recents payload and drops one that is not timestamps", () => {
  expect(normalizeAppLibraryRecents({ lastOpenedAt: { a: 1, b: 2.5 } })).toEqual({ b: 2.5, a: 1 });
  expect(normalizeAppLibraryRecents({ lastOpenedAt: { a: "yesterday" } })).toEqual({});
  expect(normalizeAppLibraryRecents({ lastOpenedAt: { a: -1 } })).toEqual({});
  expect(normalizeAppLibraryRecents({ lastOpenedAt: { a: Number.NaN } })).toEqual({});
  expect(normalizeAppLibraryRecents({ lastOpenedAt: null })).toEqual({});
  expect(normalizeAppLibraryRecents({ openedAt: {} })).toEqual({});
  expect(normalizeAppLibraryRecents(null)).toEqual({});
  expect(normalizeAppLibraryRecents("{}")).toEqual({});
});

test("caps a persisted recents payload that is larger than the limit", () => {
  const lastOpenedAt: Record<string, number> = {};
  for (let index = 0; index < APP_LIBRARY_RECENTS_LIMIT + 5; index++) {
    lastOpenedAt[`app-${index}`] = index;
  }
  expect(Object.keys(normalizeAppLibraryRecents({ lastOpenedAt }))).toHaveLength(
    APP_LIBRARY_RECENTS_LIMIT,
  );
});

test("records an open once and keeps the newest open last", () => {
  useAppLibraryRecents.setState({ lastOpenedAt: {} });
  recordAppLibraryOpen("stock", 100);
  recordAppLibraryOpen("day", 200);
  expect(useAppLibraryRecents.getState().lastOpenedAt).toEqual({ day: 200, stock: 100 });
  recordAppLibraryOpen("stock", 300);
  expect(useAppLibraryRecents.getState().lastOpenedAt).toEqual({ day: 200, stock: 300 });
  useAppLibraryRecents.setState({ lastOpenedAt: {} });
});
