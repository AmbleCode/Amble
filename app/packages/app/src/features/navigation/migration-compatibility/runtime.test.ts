import { expect, test } from "vitest";
import { readRuntimeEvidence } from "./runtime";
import { runtimeSkillKey } from "./components";
const report = {
  version: 1,
  sessionId: "root",
  observedAt: "2026-10-08T12:00:00.000Z",
  instructions: { status: "reported", sources: [{ scope: "project", label: "AGENTS.md" }] },
  tools: [],
};
const runtime = (value: unknown = report) => ({
  provider: "codex",
  sessionId: "root",
  extra: { "amble.runtimeInspection": value },
});
test("optional runtime contract fails closed for older/future peers and wrong sessions", () => {
  expect(readRuntimeEvidence(runtime())).toMatchObject({ instructions: report.instructions });
  for (const value of [
    null,
    {},
    { ...report, version: 2 },
    { ...report, sessionId: "other" },
    { ...report, observedAt: "token" },
  ])
    expect(readRuntimeEvidence(runtime(value))).toBeNull();
  expect(readRuntimeEvidence({ provider: "codex", sessionId: null })).toBeNull();
});
test("denies unsafe source labels and tool names without displaying host payloads", () => {
  for (const label of ["../../key", "/private/key", "C:\\key", "key\nsecret", "x//y"])
    expect(
      readRuntimeEvidence(
        runtime({
          ...report,
          instructions: { status: "reported", sources: [{ scope: "project", label }] },
        }),
      ),
    ).toBeNull();
  expect(
    readRuntimeEvidence(
      runtime({
        ...report,
        tools: [{ name: "https://secret", outcome: "succeeded", observedAt: report.observedAt }],
      }),
    ),
  ).toBeNull();
  expect(
    readRuntimeEvidence(
      runtime({
        ...report,
        instructions: {
          status: "reported",
          sources: [{ scope: "external", label: "/private/secret" }],
        },
      }),
    )?.instructions.sources[0].label,
  ).toBe("Outside workspace");
});

test("deduplicates safe source identities for stable rendering keys", () => {
  const sources = [
    { scope: "project", label: "AGENTS.md" },
    { scope: "project", label: "AGENTS.md" },
    { scope: "external", label: "/private/one" },
    { scope: "external", label: "/private/two" },
  ];
  expect(
    readRuntimeEvidence(runtime({ ...report, instructions: { status: "reported", sources } }))
      ?.instructions.sources,
  ).toEqual([
    { scope: "project", label: "AGENTS.md" },
    { scope: "external", label: "Outside workspace" },
  ]);
});

test("small validators retain bounded-array, outcome, version and configured-name denials", () => {
  for (const value of [
    { ...report, instructions: { status: "loaded", sources: [] } },
    {
      ...report,
      instructions: {
        status: "reported",
        sources: Array(101).fill({ scope: "project", label: "AGENTS.md" }),
      },
    },
    { ...report, tools: [{ name: "tools", outcome: "connected", observedAt: report.observedAt }] },
    {
      ...report,
      tools: Array(51).fill({ name: "tools", outcome: "succeeded", observedAt: report.observedAt }),
    },
    { ...report, configuredTools: ["https://secret"] },
    { ...report, engineVersion: "private/0.159.2" },
  ])
    expect(readRuntimeEvidence(runtime(value))).toBeNull();
});

const components = {
  skills: {
    observedAt: report.observedAt,
    entries: [
      {
        name: "review:code",
        enabled: null,
        source: { scope: "external", label: "/private/secret" },
      },
      { name: "disabled", enabled: false },
    ],
  },
  skillInvocations: [{ name: "review:code", observedAt: report.observedAt }],
  hookEvents: [{ event: "SessionStart", outcome: "failed", observedAt: report.observedAt }],
  settingSources: ["user", "project", "local"],
  configuredHookEvents: ["Stop"],
  reportedTools: ["Read"],
};
test("optional native components distinguish enumeration, disablement and invocation and sanitize sources", () => {
  const evidence = readRuntimeEvidence(runtime({ ...report, components }));
  expect(evidence?.components).toMatchObject({
    skills: {
      entries: [
        {
          name: "review:code",
          enabled: null,
          source: { scope: "external", label: "Outside workspace" },
        },
        { name: "disabled", enabled: false },
      ],
    },
    skillInvocations: components.skillInvocations,
    hookEvents: components.hookEvents,
  });
  expect(JSON.stringify(evidence)).not.toMatch(/private|secret|loaded/);
  expect(readRuntimeEvidence(runtime())?.components).toBeUndefined();
  expect(
    readRuntimeEvidence(
      runtime({
        ...report,
        components: {
          ...components,
          skillInvocations: [...components.skillInvocations, ...components.skillInvocations],
          hookEvents: [...components.hookEvents, ...components.hookEvents],
        },
      }),
    )?.components,
  ).toMatchObject({
    skillInvocations: components.skillInvocations,
    hookEvents: components.hookEvents,
  });
});
test("malformed and oversized native components fail closed", () => {
  for (const value of [
    null,
    {},
    { ...components, skills: { observedAt: "secret", entries: [] } },
    { ...components, skills: { observedAt: report.observedAt, entries: Array(101).fill({}) } },
    {
      ...components,
      hookEvents: [{ event: "SessionStart", outcome: "trusted", observedAt: report.observedAt }],
    },
    { ...components, skillInvocations: [{ name: "../../secret", observedAt: report.observedAt }] },
    { ...components, configuredHookEvents: ["command --secret"] },
    { ...components, reportedTools: ["https://secret"] },
    {
      ...components,
      skills: {
        observedAt: report.observedAt,
        entries: [
          { name: "safe", enabled: true, source: { scope: "project", label: "../../secret" } },
        ],
      },
    },
  ])
    expect(readRuntimeEvidence(runtime({ ...report, components: value }))).toBeNull();
});

test("same-name roots and enablement remain distinct in decoding and renderer keys", () => {
  const entries = [
    { name: "review", enabled: false, source: { scope: "external", label: "/private/user" } },
    {
      name: "review",
      enabled: true,
      source: { scope: "project", label: ".agents/skills/review/SKILL.md" },
    },
    {
      name: "review",
      enabled: null,
      source: { scope: "project", label: ".codex/skills/review/SKILL.md" },
    },
    { name: "review", enabled: true, source: { scope: "external", label: "/private/other" } },
  ];
  const evidence = readRuntimeEvidence(
    runtime({
      ...report,
      components: {
        ...components,
        skills: { observedAt: report.observedAt, entries: [...entries, entries[1]] },
      },
    }),
  );
  const decoded = evidence?.components?.skills?.entries ?? [];
  expect(decoded).toHaveLength(4);
  expect(decoded.map((entry) => entry.enabled)).toEqual([false, true, null, true]);
  expect(new Set(decoded.map(runtimeSkillKey)).size).toBe(4);
  expect(JSON.stringify(evidence)).not.toMatch(/private|\/user|\/other/);
});
