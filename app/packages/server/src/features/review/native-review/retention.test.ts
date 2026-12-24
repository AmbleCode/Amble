import { expect, test } from "vitest";
import { retainNativeReview } from "./retention.js";
import type {
  AgentRuntimeInfo,
  AgentPersistenceHandle,
} from "../../../server/agent/agent-sdk-types.js";
const report = {
  version: 1,
  id: "review",
  sessionId: "native",
  provider: "codex",
  target: { type: "uncommittedChanges" },
  source: { revision: "a".repeat(64), branch: "main", files: [] },
  startedAt: "2026-10-23T12:00:00.000Z",
  state: "reported",
  findings: [],
};
const old: AgentRuntimeInfo = {
  provider: "codex",
  sessionId: "native",
  extra: { "amble.nativeReview": report },
};
const next: AgentRuntimeInfo = { provider: "codex", sessionId: "native", model: "configured" };
const handle: AgentPersistenceHandle = {
  provider: "codex",
  sessionId: "native",
  metadata: { codexHomeKey: "home" },
};
test("same-session native reload retains historical report through existing runtime persistence", () => {
  expect(
    retainNativeReview(old, next, handle, structuredClone(handle)).extra?.["amble.nativeReview"],
  ).toEqual(report);
  expect(next.extra).toBeUndefined();
  const running = { ...old, extra: { "amble.nativeReview": { ...report, state: "running" } } };
  expect(
    retainNativeReview(running, next, handle, handle).extra?.["amble.nativeReview"],
  ).toMatchObject({ state: "unavailable" });
});
test("handoff, another provider/account home, unknown identity and replacement report never inherit old findings", () => {
  for (const [info, after] of [
    [{ ...next, sessionId: "replacement" }, handle],
    [{ ...next, provider: "claude" }, handle],
    [next, { ...handle, metadata: { codexHomeKey: "another-account" } }],
    [next, { ...handle, metadata: {} }],
    [next, { ...handle, sessionId: "replacement" }],
  ] as const)
    expect(retainNativeReview(old, info, handle, after)).toBe(info);
  const current = { ...next, extra: { "amble.nativeReview": { replacement: true } } };
  expect(retainNativeReview(old, current, handle, handle)).toBe(current);
  const wrongReport = {
    ...old,
    extra: { "amble.nativeReview": { ...report, provider: "claude" } },
  };
  expect(retainNativeReview(wrongReport, next, handle, handle)).toBe(next);
  const wrongHandle = { ...handle, provider: "claude" };
  expect(retainNativeReview(old, next, wrongHandle, wrongHandle)).toBe(next);
});
