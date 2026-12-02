import { expect, test } from "vitest";
import { parseOrchestrationPatch } from "./index";

test("only explicit orchestration fields are projected, with stable independent model entries", () => {
  const patch = {
    enabled: true,
    maxWorkers: 3,
    orchestrator: { provider: "codex", model: "gpt-6.1-sol" },
    subAgents: [{ provider: "claude", model: "claude-opus-5-5" }],
  };
  const parsed = parseOrchestrationPatch(patch);
  expect(parsed).toEqual(patch);
  patch.subAgents[0].model = "changed";
  expect(parsed?.subAgents?.[0].model).toBe("claude-opus-5-5");
  expect(parseOrchestrationPatch({ enabled: false })).toEqual({ enabled: false });
  expect(parseOrchestrationPatch({ orchestrator: null, subAgents: [] })).toEqual({
    orchestrator: null,
    subAgents: [],
  });
});

test("keys, credentials, extra configuration and invalid worker limits never enter a patch", () => {
  for (const value of [
    undefined,
    null,
    [],
    {},
    { enabled: "true" },
    { enabled: true, env: { API_KEY: "secret" } },
    { apiKey: "secret" },
    { maxWorkers: 0 },
    { maxWorkers: 11 },
    { maxWorkers: 1.5 },
    { maxWorkers: "3" },
    { maxWorkers: Number.NaN },
    { subAgents: null },
    { subAgents: "codex/model" },
  ])
    expect(parseOrchestrationPatch(value)).toBeUndefined();
  expect(parseOrchestrationPatch({ maxWorkers: 1 })).toEqual({ maxWorkers: 1 });
  expect(parseOrchestrationPatch({ maxWorkers: 10 })).toEqual({ maxWorkers: 10 });
});

test("model references require exact own fields, bounded identifiers and no ambient secrets", () => {
  const inherited = Object.assign(Object.create({ provider: "codex", model: "model" }), {
    first: "one",
    second: "two",
  });
  for (const reference of [
    inherited,
    {},
    [],
    { provider: "codex", model: "m", token: "secret" },
    { provider: "codex" },
    { model: "m" },
    { provider: "", model: "m" },
    { provider: "p", model: " " },
    { provider: "p", model: "m\n" },
    { provider: "p\u0000", model: "m" },
    { provider: "p", model: "m\u007f" },
    { provider: "p".repeat(257), model: "m" },
    { provider: "p", model: "m".repeat(257) },
  ]) {
    expect(parseOrchestrationPatch({ orchestrator: reference })).toBeUndefined();
    expect(parseOrchestrationPatch({ subAgents: [reference] })).toBeUndefined();
  }
  expect(parseOrchestrationPatch({ subAgents: [null] })).toBeUndefined();
  const boundary = { provider: "p".repeat(256), model: "m".repeat(256) };
  expect(parseOrchestrationPatch({ orchestrator: boundary })).toEqual({ orchestrator: boundary });
  expect(
    parseOrchestrationPatch({ subAgents: Array.from({ length: 128 }, () => boundary) })?.subAgents,
  ).toHaveLength(128);
  expect(
    parseOrchestrationPatch({ subAgents: Array.from({ length: 129 }, () => boundary) }),
  ).toBeUndefined();
});
