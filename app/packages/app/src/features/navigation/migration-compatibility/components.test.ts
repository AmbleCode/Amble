import { expect, test } from "vitest";
import { readRuntimeComponents } from "./components";
const observedAt = "2026-10-23T12:00:00.000Z";
test("additive hooks inventory and fixed diagnostics validate without exposing raw native output", () => {
  const result = readRuntimeComponents({
    skillInvocations: [],
    hookEvents: [
      {
        event: "stop",
        outcome: "failed",
        observedAt,
        diagnostic: "HOOK_BLOCKED",
        source: { scope: "external", label: "/private" },
        stderr: "credential",
      },
    ],
    hooks: {
      status: "reported",
      observedAt,
      entries: [
        {
          event: "stop",
          enabled: false,
          source: { scope: "project", label: ".codex/config.toml" },
          command: "secret",
        },
      ],
    },
  });
  expect(result?.hooks?.entries[0]).toEqual({
    event: "stop",
    enabled: false,
    source: { scope: "project", label: ".codex/config.toml" },
  });
  expect(result?.hookEvents[0]).toMatchObject({
    diagnostic: "HOOK_BLOCKED",
    source: { scope: "external", label: "Outside workspace" },
  });
  expect(JSON.stringify(result)).not.toMatch(/secret|credential|private/);
});
test("unknown hooks inventory differs from empty and malformed schemas fail closed", () => {
  for (const hooks of [
    { status: "loaded", observedAt, entries: [] },
    {
      status: "reported",
      observedAt,
      entries: [
        { event: "stop", enabled: true, source: { scope: "project", label: "../../secret" } },
      ],
    },
  ])
    expect(readRuntimeComponents({ skillInvocations: [], hookEvents: [], hooks })).toBeNull();
  expect(
    readRuntimeComponents({
      skillInvocations: [],
      hookEvents: [],
      hooks: { status: "unsupported", observedAt, entries: [] },
    })?.hooks?.status,
  ).toBe("unsupported");
});
