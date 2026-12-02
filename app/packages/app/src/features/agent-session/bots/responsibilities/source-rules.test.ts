import { expect, test } from "vitest";
import {
  emptyResponsibilityForm,
  ResponsibilityFormSchema,
  responsibilitySourceRule,
  validateResponsibilityForm,
} from "./draft";
const now = Date.parse("2026-10-22T20:00:00Z");
function form() {
  return {
    ...emptyResponsibilityForm(),
    name: "Watch release status",
    objective: "Report a changed release snapshot",
    updateCriteria: "A changed completed release result",
    nextWakeAt: "2026-10-22T20:01:00Z",
    expiresAt: "2026-10-22T22:00:00Z",
    maxWakes: "4",
    sourceRuleMode: "source-change" as const,
    sources: [
      {
        target: { agentId: "agent", dotId: "dot", workspaceId: "workspace" },
        serverName: "registered-releases",
        pageBindingRevision: 1,
        bindingRevision: 1,
        globalRevision: 1,
        specialistRevision: 1,
        catalogRevision: 1,
        configRevision: "a".repeat(64),
        operation: { kind: "tool" as const, name: "read", arguments: { repository: "reviewed" } },
        scope: "exact-operation" as const,
        expiresAt: Date.parse("2026-10-22T23:00:00Z"),
        seal: "b".repeat(64),
      },
    ],
  };
}
test("review converts the visible finite intervals and collection deadline exactly", () => {
  const value = form();
  expect(validateResponsibilityForm(value, now)).toBeNull();
  expect(responsibilitySourceRule(value)).toEqual({
    mode: "scheduled-source-change",
    comparisonVersion: 1,
    everyMs: 300_000,
    maxUnchangedEveryMs: 3_600_000,
    maxCheckMs: 60_000,
  });
});
test.each([
  { everyMinutes: "0" },
  { everyMinutes: "1e2" },
  { everyMinutes: "1.5" },
  { everyMinutes: "10081" },
  { maxUnchangedMinutes: "4" },
  { maxCheckSeconds: "0" },
  { maxCheckSeconds: "121" },
])("partial or unsupported visible rule values cannot submit a prior policy: %j", (delta) => {
  expect(validateResponsibilityForm({ ...form(), ...delta }, now)).not.toBeNull();
});
test("snapshot checks require a nonempty reviewed source set", () => {
  expect(validateResponsibilityForm({ ...form(), sources: [] }, now)).toContain(
    "distinct reviewed",
  );
});
test("two seals for the same exact operation cannot create duplicate source reads", () => {
  const value = form();
  value.sources.push({ ...value.sources[0]!, seal: "c".repeat(64) });
  expect(validateResponsibilityForm(value, now)).toBe("Choose each exact source operation once");
});
test("loading an older draft retains its input and defaults to one scheduled check", () => {
  const {
    sourceRuleMode: _mode,
    everyMinutes: _every,
    maxUnchangedMinutes: _cap,
    maxCheckSeconds: _deadline,
    ...older
  } = form();
  const restored = ResponsibilityFormSchema.parse(older);
  expect(restored.name).toBe(older.name);
  expect(restored.objective).toBe(older.objective);
  expect(restored.sources).toEqual(older.sources);
  expect(restored.sourceRuleMode).toBe("manual");
  expect(responsibilitySourceRule(restored)).toBeUndefined();
});
