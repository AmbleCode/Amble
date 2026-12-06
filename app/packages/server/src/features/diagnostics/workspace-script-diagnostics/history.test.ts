import { describe, expect, it } from "vitest";
import type { ServerMessage, TerminalSession } from "../../../terminal/terminal.js";
import { WorkspaceScriptExecutionHistory } from "./index.js";

function terminal(id: string) {
  const listeners = new Set<(message: ServerMessage) => void>();
  let unsubscribed = 0;
  return {
    session: {
      id,
      subscribe(next: (message: ServerMessage) => void) {
        listeners.add(next);
        return () => {
          listeners.delete(next);
          unsubscribed++;
        };
      },
    } as unknown as TerminalSession,
    output(data: string) {
      for (const listener of listeners) listener({ type: "output", data });
    },
    ready() {
      for (const listener of listeners) listener({ type: "snapshotReady" });
    },
    get unsubscribed() {
      return unsubscribed;
    },
  };
}

describe("workspace script execution history", () => {
  it("keeps exact failed-run output after disposal and a retry on the same terminal", async () => {
    const history = new WorkspaceScriptExecutionHistory();
    const tty = terminal("reused-terminal");
    const input = {
      workspaceId: "ws",
      scriptName: "check",
      type: "script" as const,
      terminalId: tty.session.id,
    };
    const failedId = history.begin(input);
    history.attach(failedId, tty.session);
    tty.output("first failure\n");
    history.finish(failedId, 7);
    let drained = false;
    const previousCapture = history.waitForPrevious("ws", "check").then(() => {
      drained = true;
      return undefined;
    });
    const exactRead = history.waitFor(failedId).then(() => history.get("ws", failedId));
    expect(drained).toBe(false);
    tty.output("last line\n");
    tty.ready();
    await previousCapture;
    expect(drained).toBe(true);
    expect((await exactRead)?.transcript).toBe("first failure\nlast line\n");
    expect(tty.unsubscribed).toBe(2);

    const retryId = history.begin(input);
    history.attach(retryId, tty.session);
    tty.output("retry passed\n");
    history.finish(retryId, 0);
    tty.ready();

    expect(retryId).not.toBe(failedId);
    expect(history.list("ws", "check").map((run) => run.executionId)).toEqual([retryId, failedId]);
    expect(history.get("ws", failedId)).toMatchObject({
      exitCode: 7,
      transcript: "first failure\nlast line\n",
      transcriptAvailable: true,
      events: [{ kind: "started" }, { kind: "stopped", message: "Script exited with code 7" }],
    });
    expect(history.get("ws", retryId)?.transcript).toBe("retry passed\n");
    expect(history.get("other-ws", failedId)).toBeNull();
  });

  it("bounds each transcript and the per-script history, and purges archived workspace records", () => {
    const history = new WorkspaceScriptExecutionHistory();
    const tty = terminal("terminal");
    const ids: string[] = [];
    for (let index = 0; index < 21; index++) {
      const id = history.begin({
        workspaceId: "ws",
        scriptName: "build",
        type: "service",
        terminalId: tty.session.id,
      });
      history.attach(id, tty.session);
      if (index === 20) tty.output("x".repeat(70_000) + "last line");
      history.finish(id, index);
      tty.ready();
      ids.push(id);
    }
    expect(history.list("ws", "build")).toHaveLength(20);
    expect(history.get("ws", ids[0])).toBeNull();
    const newest = history.get("ws", ids[20]);
    expect(newest?.transcript?.endsWith("last line")).toBe(true);
    expect(Buffer.byteLength(newest?.transcript ?? "", "utf8")).toBeLessThanOrEqual(64 * 1024);
    expect(newest?.transcriptTruncated).toBe(true);
    history.removeWorkspace("ws");
    expect(history.list("ws", "build")).toEqual([]);
    expect(history.get("ws", ids[20])).toBeNull();
  });

  it("reports unavailable output truthfully and aborts an unlaunched run", () => {
    const history = new WorkspaceScriptExecutionHistory();
    const id = history.begin({
      workspaceId: "ws",
      scriptName: "lint",
      type: "script",
      terminalId: "tty",
    });
    history.finish(id, null);
    expect(history.get("ws", id)).toMatchObject({ transcript: null, transcriptAvailable: false });
    const aborted = history.begin({
      workspaceId: "ws",
      scriptName: "lint",
      type: "script",
      terminalId: "tty",
    });
    history.abort(aborted);
    expect(history.get("ws", aborted)).toBeNull();
  });

  it("keeps the UTF-8 byte bound even when truncation crosses a multibyte character", () => {
    const history = new WorkspaceScriptExecutionHistory();
    const tty = terminal("terminal");
    const id = history.begin({
      workspaceId: "ws",
      scriptName: "utf8",
      type: "script",
      terminalId: tty.session.id,
    });
    history.attach(id, tty.session);
    tty.output("€".repeat(30_000));
    history.finish(id, 0);
    tty.ready();
    const transcript = history.get("ws", id)?.transcript ?? "";
    expect(Buffer.byteLength(transcript, "utf8")).toBeLessThanOrEqual(64 * 1024);
    expect(transcript.startsWith("€")).toBe(true);
    expect(history.get("ws", id)?.transcriptTruncated).toBe(true);
  });

  it("releases active terminal subscriptions when the daemon closes", () => {
    const history = new WorkspaceScriptExecutionHistory();
    const tty = terminal("terminal");
    const id = history.begin({
      workspaceId: "ws",
      scriptName: "watch",
      type: "service",
      terminalId: tty.session.id,
    });
    history.attach(id, tty.session);
    history.dispose();
    tty.output("late output");
    expect(tty.unsubscribed).toBe(1);
    expect(history.get("ws", id)).toBeNull();
  });
});
