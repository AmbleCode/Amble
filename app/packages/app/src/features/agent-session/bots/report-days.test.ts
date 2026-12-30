import type { BotReport } from "@getpaseo/protocol/bot-knowledge";
import { expect, test } from "vitest";
import { reportDays } from "./report-days";

const at = (id: string, ...parts: [number, number, number, number]) =>
  ({ id, createdAt: new Date(...parts).getTime() }) as BotReport;

test("reports group by the day they arrived, naming today and yesterday", () => {
  const days = reportDays(
    [
      at("a", 2026, 2, 1, 9),
      at("b", 2026, 2, 1, 1),
      at("c", 2026, 1, 28, 23),
      at("d", 2026, 1, 20, 8),
    ],
    new Date(2026, 2, 1, 12).getTime(),
  );

  expect(days.map((day) => [day.relative, day.reports.map((report) => report.id)])).toEqual([
    ["Today", ["a", "b"]],
    ["Yesterday", ["c"]],
    [null, ["d"]],
  ]);
});
