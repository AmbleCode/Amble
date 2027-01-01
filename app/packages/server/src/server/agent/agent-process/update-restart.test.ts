import { describe, expect, test } from "vitest";
import {
  SUPERVISOR_KEEPS_AGENTS_ENV,
  supervisorKeepsAgents,
  survivesUpdateRestart,
  type UpdateRestartFacts,
} from "./update-restart.js";

const surviving: UpdateRestartFacts = {
  turnRunning: true,
  internal: false,
  hasStoredSession: true,
  requiresLiveSession: false,
  stopped: false,
  hasHostPrompt: false,
  waitingOn: 0,
};
const handover = { supervisor: true, process: () => true };

describe("survivesUpdateRestart", () => {
  test("lets an update go ahead for a turn the next daemon takes over", () => {
    expect(survivesUpdateRestart(surviving, handover)).toBe(true);
  });

  test.each<[string, Partial<UpdateRestartFacts>]>([
    ["no running turn", { turnRunning: false }],
    ["an internal agent", { internal: true }],
    ["no stored session", { hasStoredSession: false }],
    ["a turn that needs its live session", { requiresLiveSession: true }],
    ["a stopped turn", { stopped: true }],
    ["a question this daemon holds", { hasHostPrompt: true }],
    ["background work", { waitingOn: 1 }],
  ])("waits for %s", (_name, facts) => {
    expect(survivesUpdateRestart({ ...surviving, ...facts }, handover)).toBe(false);
  });

  test("waits when the supervisor or the process cannot hand over", () => {
    expect(survivesUpdateRestart(surviving, { ...handover, supervisor: false })).toBe(false);
    expect(survivesUpdateRestart(surviving, { ...handover, process: () => false })).toBe(false);
  });

  test("trusts only the supervisor that started this daemon", () => {
    const env = { [SUPERVISOR_KEEPS_AGENTS_ENV]: "41" };
    expect(supervisorKeepsAgents(env, 41)).toBe(true);
    expect(supervisorKeepsAgents(env, 42)).toBe(false);
    expect(supervisorKeepsAgents({}, 41)).toBe(false);
  });
});
