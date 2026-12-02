import { parseCronExpression } from "@getpaseo/protocol/schedule/cron-expression";
import { computeNextRunAt } from "../../../../server/schedule/cron.js";
import type { CadenceFloorPorts } from "./cadence-floor.js";

function utcOffsetMinutes(timeZone: string, at: Date): number {
  const part = new Intl.DateTimeFormat("en-US", { timeZone, timeZoneName: "longOffset" })
    .formatToParts(at)
    .find((candidate) => candidate.type === "timeZoneName");
  const match = /GMT([+-])(\d{2}):(\d{2})/.exec(part?.value ?? "");
  if (!match) return 0; // plain "GMT": zero offset
  const minutes = Number(match[2]) * 60 + Number(match[3]);
  return match[1] === "-" ? -minutes : minutes;
}

/** Production wiring: the scheduler's own cron parser and next-run computation. */
export function createCadenceFloorPorts(): CadenceFloorPorts {
  return { parseCron: parseCronExpression, computeNextRunAt, utcOffsetMinutes };
}
