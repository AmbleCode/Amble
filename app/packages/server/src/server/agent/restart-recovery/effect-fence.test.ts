// Cases follow hermes-agent tests/agent/subagents/test_resume_effect_fence.py and
// test_effect_occurrences.py (MIT), Copyright (c) 2025 Nous Research, run against Amble's timeline
// rows and permission hook. hermes-conduit: effect fence.
import { readFile, readdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createTempDir, removeTempDir } from "../../../test-utils/temp-dir.js";
import type { AgentTimelineItem } from "../agent-sdk-types.js";
import { pendingCalls } from "./effect-occurrences.js";
import {
  createEffectFencePreToolUseHook,
  EffectFenceStore,
  reconcileUncertain,
  withFenceNote,
} from "./effect-fence.js";
import { RESTART_RECOVERY_PROMPT } from "./contracts.js";

type Row = AgentTimelineItem;
const user: Row = { type: "user_message", text: "do it" } as Row;

function call(
  callId: string,
  detail: Record<string, unknown>,
  status: "running" | "completed" | "failed" | "canceled" = "running",
  name = "Bash",
): Row {
  return {
    type: "tool_call",
    callId,
    name,
    status,
    error: status === "failed" ? "x" : null,
    detail,
  } as Row;
}

const shell = (command: string) => ({ type: "shell", command });

let directory: string;
beforeEach(async () => {
  directory = await createTempDir("fence-", { cleanup: "manual" });
});
afterEach(async () => {
  await removeTempDir(directory);
});

describe("pairing results to call occurrences (hermes-conduit)", () => {
  it("lets a reused call id and an interrupted result hide nothing", () => {
    const rows = [
      user,
      call("c1", shell("git push")),
      call("c1", shell("git push"), "completed"),
      // The provider reuses the id for a later call that never ended.
      call("c1", shell("curl -X POST https://x/pay")),
      call("c2", shell("deploy"), "canceled"),
    ];
    expect(pendingCalls(rows).map((pending) => pending.occurrence)).toEqual(["c1#2", "c2"]);
  });

  it("never pairs across a user turn", () => {
    const rows = [
      call("c1", shell("old")),
      { type: "user_message", text: "again" } as Row,
      call("c1", shell("new"), "completed"),
    ];
    expect(pendingCalls(rows)).toEqual([]);
    expect(pendingCalls([call("c1", shell("old")), user])).toEqual([]);
  });

  it("treats a call's later rows as the same occurrence", () => {
    const rows = [user, call("c1", shell("make deploy")), call("c1", shell("make deploy"))];
    expect(pendingCalls(rows)).toHaveLength(1);
  });
});

describe("reconcileUncertain", () => {
  it("fences a mutating call with no ending and leaves reads and finished calls alone", async () => {
    const records = await reconcileUncertain(
      [
        user,
        call("a", shell("curl -X POST https://api/pay")),
        call("b", shell("git status")),
        call("c", shell("pytest -q")),
        call("d", shell("make deploy"), "completed"),
        call("e", { type: "read", filePath: "/x" }, "running", "Read"),
      ],
      directory,
    );
    expect(records.map((record) => record.occurrence)).toEqual(["a"]);
    expect(JSON.stringify(records)).not.toContain("https://api/pay\0");
  });

  it("lifts the fence when a readback proves a write absent, and keeps it when present or unknown", async () => {
    const target = path.join(directory, "out.txt");
    const write = (content: string) =>
      call("w", { type: "write", filePath: target, content }, "running", "Write");
    expect(await reconcileUncertain([user, write("hello")], directory)).toEqual([]);
    await writeFile(target, "hello");
    expect(await reconcileUncertain([user, write("hello")], directory)).toHaveLength(1);
    await writeFile(target, "something else");
    expect(await reconcileUncertain([user, write("hello")], directory)).toHaveLength(1);
  });

  it("reads an edit: old text still there is absent, new text there is present", async () => {
    const target = path.join(directory, "a.ts");
    const edit = call(
      "e",
      { type: "edit", filePath: target, oldString: "foo", newString: "bar" },
      "running",
      "Edit",
    );
    await writeFile(target, "foo");
    expect(await reconcileUncertain([user, edit], directory)).toEqual([]);
    await writeFile(target, "bar");
    expect(await reconcileUncertain([user, edit], directory)).toHaveLength(1);
  });
});

describe("the fence at the tool hook", () => {
  const hookFor = async (rows: Row[]) => {
    const store = new EffectFenceStore(directory);
    await store.replace("agent-1", await reconcileUncertain(rows, directory));
    const hook = createEffectFencePreToolUseHook(
      () => "agent-1",
      () => store,
    );
    const run = (tool_name: string, tool_input: unknown) =>
      hook({ hook_event_name: "PreToolUse", tool_name, tool_input });
    return { store, run };
  };
  const rows = [user, call("a", shell("curl -X POST https://api/pay"))];

  it("puts an identical repeat to the person, and lets reads and different calls run", async () => {
    const { run } = await hookFor(rows);
    expect(await run("Bash", { command: "curl -X POST https://api/pay" })).toMatchObject({
      hookSpecificOutput: { permissionDecision: "ask" },
    });
    // Spacing differences are the same call.
    expect(await run("Bash", { command: "curl  -X POST   https://api/pay" })).toMatchObject({
      hookSpecificOutput: { permissionDecision: "ask" },
    });
    expect(await run("Bash", { command: "curl https://api/pay/status" })).toEqual({});
    expect(await run("Read", { file_path: "/x" })).toEqual({});
  });

  it("is lifted for good once the person approves the call", async () => {
    const { run, store } = await hookFor(rows);
    const [record] = await store.list("agent-1");
    await store.approve("agent-1", record!.digest);
    expect(await run("Bash", { command: "curl -X POST https://api/pay" })).toEqual({});
  });

  it("belongs to the agent it was recorded for and survives a second restart", async () => {
    const { store } = await hookFor(rows);
    const hook = createEffectFencePreToolUseHook(
      () => "agent-2",
      () => store,
    );
    expect(
      await hook({
        hook_event_name: "PreToolUse",
        tool_name: "Bash",
        tool_input: { command: "curl -X POST https://api/pay" },
      }),
    ).toEqual({});
    const reloaded = new EffectFenceStore(directory);
    expect(await reloaded.list("agent-1")).toHaveLength(1);
    expect(await readdir(directory)).toHaveLength(1);
  });

  it("keeps a digest on disk, never the command", async () => {
    await hookFor(rows);
    const [file] = await readdir(directory);
    const text = await readFile(path.join(directory, file!), "utf8");
    expect(text).not.toContain("api/pay");
    expect(text).not.toContain("POST");
    expect(text).toMatch(/[a-f0-9]{64}/);
  });

  it("stops fencing after its lifetime", async () => {
    const { store } = await hookFor(rows);
    const operation = { tool: "shell", key: "curl -X POST https://api/pay" };
    expect(await store.fenced("agent-1", operation)).not.toBeNull();
    expect(await store.fenced("agent-1", operation, () => Date.now() + 7 * 3600_000)).toBeNull();
  });

  it("changes nothing when nothing was fenced or the input cannot be read", async () => {
    const { run } = await hookFor([user]);
    expect(await run("Bash", { command: "make deploy" })).toEqual({});
    const hook = createEffectFencePreToolUseHook(
      () => undefined,
      () => null,
    );
    expect(await hook(null)).toEqual({});
  });
});

describe("the resume prompt", () => {
  it("names what was fenced in the built-in prompt and leaves a written prompt alone", async () => {
    const fenced = await reconcileUncertain([user, call("a", shell("make deploy"))], directory);
    expect(withFenceNote(RESTART_RECOVERY_PROMPT, RESTART_RECOVERY_PROMPT, fenced)).toContain(
      "a shell command starting with `make`",
    );
    expect(withFenceNote("my own prompt", RESTART_RECOVERY_PROMPT, fenced)).toBe("my own prompt");
    expect(withFenceNote(RESTART_RECOVERY_PROMPT, RESTART_RECOVERY_PROMPT, [])).toBe(
      RESTART_RECOVERY_PROMPT,
    );
  });
});
