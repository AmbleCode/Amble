import { describe, expect, it } from "vitest";
import type { ToolCallDetail } from "@getpaseo/protocol/agent-types";
import type { StreamItem } from "@/types/stream";
import { botsComputerPaneKeys as K } from "./computer-pane-keys";
import {
  browserActionOf,
  COMPUTER_ACTIVITY_LIMIT,
  computerActivityRow,
  deriveComputerActivity,
} from "./computer-activity";

let clock = 0;
function call(
  name: string,
  detail: ToolCallDetail,
  status: "running" | "completed" | "failed" | "canceled" = "completed",
  id = `t${(clock += 1)}`,
): StreamItem {
  return {
    kind: "tool_call",
    id,
    timestamp: new Date(1_700_000_000_000 + clock * 1000),
    payload: {
      source: "agent",
      data: { provider: "claude", callId: id, name, status, error: null, detail },
    },
  } as StreamItem;
}
const unknown = (input: unknown, output: unknown = null): ToolCallDetail => ({
  type: "unknown",
  input,
  output,
});

describe("computer activity", () => {
  it("recognizes browser tools under every prefix and ignores the rest", () => {
    expect(browserActionOf("mcp__amble__browser_navigate")).toBe("navigate");
    expect(browserActionOf("music_browser_click")).toBe("click");
    expect(browserActionOf("computer_scroll")).toBe("scroll");
    expect(browserActionOf("mcp__x__request_browser_help")).toBe("help");
    expect(browserActionOf("browser_unheard_of")).toBeNull();
    expect(browserActionOf("Bash")).toBeNull();
  });

  it("lists browser actions, commands and file reads, newest first", () => {
    const rows = deriveComputerActivity([
      call("browser_navigate", unknown({ url: "https://example.com/a/b?token=secret#x" })),
      call("Bash", { type: "shell", command: "npm test\nsecond line", exitCode: 0 }),
      call("Read", { type: "read", filePath: "/repo/README.md" }),
    ]);
    expect(rows.map((row) => row.kind)).toEqual(["file", "command", "browser"]);
    expect(rows[2]).toMatchObject({
      label: K.activity.label.openPage,
      target: "https://example.com/a/b",
      status: "done",
    });
    expect(rows[1]).toMatchObject({ target: "npm test", exitCode: 0, status: "done" });
    expect(rows[0]).toMatchObject({ label: K.activity.label.file, target: "/repo/README.md" });
  });

  it("never shows what was typed", () => {
    const row = computerActivityRow(
      call(
        "browser_type",
        unknown({ element: "Password field", text: "hunter2", value: "hunter2" }),
      ),
    );
    expect(row?.target).toBe("Password field");
    expect(JSON.stringify(row)).not.toContain("hunter2");
  });

  it("marks a non-zero exit code as failed and keeps the code", () => {
    const row = computerActivityRow(call("Bash", { type: "shell", command: "false", exitCode: 1 }));
    expect(row).toMatchObject({ status: "failed", exitCode: 1 });
  });

  it("maps running, failed and canceled calls", () => {
    const status = (value: "running" | "failed" | "canceled") =>
      computerActivityRow(call("browser_click", unknown({}), value))?.status;
    expect(status("running")).toBe("running");
    expect(status("failed")).toBe("failed");
    expect(status("canceled")).toBe("stopped");
  });

  it("reads the host's refusal codes the way the chat card does", () => {
    const paused = call("mcp__x__computer_click", unknown({}, { code: "SONG_COMPUTER_PAUSED" }));
    expect(computerActivityRow(paused)?.status).toBe("stopped");
    const denied = call("mcp__x__computer_click", unknown({}, { code: "SONG_COMPUTER_DENIED" }));
    expect(computerActivityRow(denied)?.status).toBe("failed");
  });

  it("counts one tool call once even when tail and head both hold it", () => {
    const running = call("Bash", { type: "shell", command: "ls" }, "running", "same");
    const done = call("Bash", { type: "shell", command: "ls", exitCode: 0 }, "completed", "same");
    const rows = deriveComputerActivity([running], [done]);
    expect(rows).toHaveLength(1);
    expect(rows[0]!.status).toBe("done");
  });

  it("skips other tools, sub-agent calls, orchestrator calls and messages", () => {
    const rows = deriveComputerActivity([
      call("Edit", { type: "edit", filePath: "a.ts" }),
      call("Task", { type: "sub_agent", description: "child" }),
      { kind: "user_message", id: "u", text: "hi", timestamp: new Date() } as StreamItem,
      {
        kind: "tool_call",
        id: "o",
        timestamp: new Date(),
        payload: { source: "orchestrator", data: {} },
      } as unknown as StreamItem,
    ]);
    expect(rows).toEqual([]);
  });

  it("is bounded", () => {
    const items = Array.from({ length: COMPUTER_ACTIVITY_LIMIT + 20 }, (_, index) =>
      call("Read", { type: "read", filePath: `/f${index}` }),
    );
    const rows = deriveComputerActivity(items);
    expect(rows).toHaveLength(COMPUTER_ACTIVITY_LIMIT);
    expect(rows[0]!.target).toBe(`/f${COMPUTER_ACTIVITY_LIMIT + 19}`);
  });
});
