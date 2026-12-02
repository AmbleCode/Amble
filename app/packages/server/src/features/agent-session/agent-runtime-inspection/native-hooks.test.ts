import { expect, test } from "vitest";
import { openRuntimeInspection } from "./index.js";

const at = "2026-10-23T12:00:00.000Z";
test("native hooks inventory retains disabled entries and safe sources, without command or output egress", () => {
  const evidence = openRuntimeInspection("/project", () => at);
  evidence.observeThreadResponse({}, "root");
  evidence.observeCodexHooks(
    {
      data: [
        {
          cwd: "/project",
          hooks: [
            {
              eventName: "preToolUse",
              sourcePath: "/project/.codex/config.toml",
              enabled: false,
              handler: { command: "secret" },
            },
            { eventName: "stop", sourcePath: "/private/credentials", enabled: true },
          ],
        },
      ],
    },
    "root",
  );
  expect(evidence.snapshot("root")?.components?.hooks).toEqual({
    status: "reported",
    observedAt: at,
    entries: [
      {
        event: "preToolUse",
        enabled: false,
        source: { scope: "project", label: ".codex/config.toml" },
      },
      { event: "stop", enabled: true, source: { scope: "external", label: "Outside workspace" } },
    ],
  });
  const native = {
    threadId: "root",
    run: {
      id: "hook",
      eventName: "preToolUse",
      sourcePath: "/project/.codex/config.toml",
      status: "blocked",
      entries: [{ text: "secret-token" }],
    },
  };
  expect(evidence.observeCodexHook({ ...native, threadId: "foreign" }, "root")).toBe(false);
  expect(evidence.observeCodexHook(native, "root")).toBe(true);
  expect(evidence.observeCodexHook(native, "root")).toBe(false);
  expect(evidence.snapshot("root")?.components?.hookEvents).toEqual([
    {
      event: "preToolUse",
      outcome: "failed",
      diagnostic: "HOOK_BLOCKED",
      observedAt: at,
      source: { scope: "project", label: ".codex/config.toml" },
    },
  ]);
  expect(JSON.stringify(evidence.snapshot("root"))).not.toMatch(
    /secret|private|credentials|command/,
  );
});
test("missing, malformed and unsupported native hook schemas remain distinct from empty discovery", () => {
  const evidence = openRuntimeInspection("/project", () => at);
  evidence.observeThreadResponse({}, "root");
  evidence.observeCodexHooks(null, "root", "unsupported");
  expect(evidence.snapshot("root")?.components?.hooks?.status).toBe("unsupported");
  evidence.observeCodexHooks({ data: [{ cwd: "/other", hooks: [] }] }, "root");
  expect(evidence.snapshot("root")?.components?.hooks?.status).toBe("unknown");
  evidence.observeCodexHooks({ data: [{ cwd: "/project", hooks: [] }] }, "root");
  expect(evidence.snapshot("root")?.components?.hooks).toMatchObject({
    status: "reported",
    entries: [],
  });
  evidence.observeThreadResponse({}, "replacement");
  expect(evidence.observeCodexHook({ threadId: "root", run: {} }, "root")).toBe(false);
  expect(evidence.snapshot("replacement")?.components).toBeUndefined();
});
