import { expect, test } from "vitest";
import { RecoveredDatabaseNoticeSchema } from "@getpaseo/protocol/messages";
import { toRecoveredDatabaseNotice } from "./recovered-database-notice.js";
import type { QuarantinedDatabase } from "../features/queueing/database-recovery/index.js";

const recoveredAt = "2026-12-06T10:00:00.000Z";
const base: QuarantinedDatabase = {
  quarantinedTo: "/home/person/.amble/paseo.db.corrupt-x",
  noticePath: "/home/person/.amble/DATABASE-RECOVERED-x.txt",
  salvage: { opened: false, tables: {} },
};

test("a copy that could not be read reports nothing restored", () => {
  const notice = toRecoveredDatabaseNotice(base, recoveredAt);
  expect(notice).toEqual({
    recoveredAt,
    quarantinedTo: base.quarantinedTo,
    readable: false,
    restored: 0,
    unreadable: 0,
    tables: [],
  });
  expect(RecoveredDatabaseNoticeSchema.safeParse(notice).success).toBe(true);
});

test("per-table counts are kept and summed, and the notice file path is not disclosed", () => {
  const notice = toRecoveredDatabaseNotice({
    ...base,
    salvage: {
      opened: true,
      tables: { queue: { restored: 5, unreadable: 1 }, timeline: { restored: 7, unreadable: 0 } },
    },
  });
  expect(notice.restored).toBe(12);
  expect(notice.unreadable).toBe(1);
  expect(notice.tables).toEqual([
    { name: "queue", restored: 5, unreadable: 1 },
    { name: "timeline", restored: 7, unreadable: 0 },
  ]);
  expect(notice).not.toHaveProperty("noticePath");
});

test("tables beyond the wire cap are left out of the list but stay in the totals", () => {
  const tables = Object.fromEntries(
    Array.from({ length: 40 }, (_, i) => [`t${i}`, { restored: 1, unreadable: 0 }]),
  );
  const notice = toRecoveredDatabaseNotice(
    { ...base, salvage: { opened: true, tables } },
    recoveredAt,
  );
  expect(notice.tables).toHaveLength(32);
  expect(notice.restored).toBe(40);
  expect(RecoveredDatabaseNoticeSchema.safeParse(notice).success).toBe(true);
});
