import { expect, test, vi } from "vitest";
import type * as vscode from "vscode";
import type { ViewAction, ViewUpdate } from "../view";
import { createConversationSurfaces } from "./index";

function surface() {
  let receive!: (message: unknown) => void;
  let close!: () => void;
  const sent: ViewUpdate[] = [];
  const released = vi.fn();
  const native = {
    webview: {
      html: "",
      postMessage: async (update: ViewUpdate) => {
        sent.push(update);
        return true;
      },
      onDidReceiveMessage: (listener: (raw: unknown) => void) => {
        receive = listener;
        return { dispose: released };
      },
    },
    onDidDispose: (listener: () => void) => {
      close = listener;
      return { dispose: released };
    },
  };
  return {
    native: native as unknown as {
      webview: vscode.Webview;
      onDidDispose: vscode.WebviewPanel["onDidDispose"];
    },
    sent,
    receive: (raw: unknown) => receive(raw),
    close: () => close(),
    released,
  };
}

test("two views with colliding browser IDs receive only their own send acknowledgement", async () => {
  const actions: ViewAction[] = [];
  const state: ViewUpdate = {
    type: "state",
    state: { connection: "offline", workspaces: [], agents: [], providers: [] },
  };
  const manager = createConversationSurfaces({
    html: () => "fixture",
    state: () => state,
    handle: async (action) => {
      actions.push(action);
    },
  });
  const a = surface();
  const b = surface();
  manager.attach(a.native);
  manager.attach(b.native);
  for (const view of [a, b])
    view.receive({ type: "send", agentId: "agent", text: "draft", requestId: "same-id" });
  const sends = actions.filter((action) => action.type === "send");
  expect(sends).toHaveLength(2);
  expect(sends[0].requestId).not.toBe(sends[1].requestId);
  manager.publish({
    type: "sendResult",
    requestId: sends[0].requestId,
    agentId: "agent",
    ok: true,
  });
  expect(a.sent.at(-1)).toEqual({
    type: "sendResult",
    requestId: "same-id",
    agentId: "agent",
    ok: true,
  });
  expect(b.sent).toEqual([state]);
  a.close();
  manager.publish(state);
  expect(a.sent).toHaveLength(2);
  expect(b.sent).toHaveLength(2);
  manager.dispose();
  expect(a.released).toHaveBeenCalledTimes(2);
  expect(b.released).toHaveBeenCalledTimes(2);
});
