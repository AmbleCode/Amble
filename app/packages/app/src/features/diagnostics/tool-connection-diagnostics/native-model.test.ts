import { expect, test, vi } from "vitest";
import { nativeConnectionModel } from "./native-model";
import type { ToolDiagnosticsClient } from "./model";
import type { NativeMcpReport } from "@getpaseo/protocol/tool-connection-diagnostics";
const report: NativeMcpReport = {
  agentId: "agent",
  serverName: "tools",
  provider: "claude:selected",
  observedAt: "2026-10-24T08:00:00.000Z",
  provenance: "native-conversation-mcp",
  status: "failed",
  authentication: "unknown",
  reconnect: true,
  token: "claim",
};
function client(nativeToolConnection = vi.fn(async () => report), supported = true) {
  return {
    supportsNativeMcpHealth: () => supported,
    nativeToolConnection,
  } as unknown as ToolDiagnosticsClient;
}
test("native model inspects and recovers only after separate explicit actions", async () => {
  const call = vi.fn(async () => report),
    model = nativeConnectionModel(client(call), "tools", "agent");
  expect(call).not.toHaveBeenCalled();
  await model.reconnect();
  expect(call).not.toHaveBeenCalled();
  await model.check();
  expect(call.mock.calls[0].slice(0, 4)).toEqual(["tools", "agent", "status", undefined]);
  await model.reconnect();
  expect(call.mock.calls[1].slice(0, 4)).toEqual(["tools", "agent", "reconnect", "claim"]);
  model.close();
  expect(model.getState().report).toBeNull();
  await model.reconnect();
  expect(call).toHaveBeenCalledTimes(2);
});
test("old hosts never receive native requests", async () => {
  const call = vi.fn(async () => report),
    model = nativeConnectionModel(client(call, false), "tools", "agent");
  await model.check();
  await model.reconnect();
  expect(call).not.toHaveBeenCalled();
  model.close();
});
test.each(["result", "error"])(
  "retired views abort and ignore a late %s without retaining action tokens",
  async (late) => {
    let finish!: (value: NativeMcpReport) => void;
    let reject!: (error: Error) => void;
    const call = vi.fn(
      () =>
        new Promise<NativeMcpReport>((resolve, fail) => {
          finish = resolve;
          reject = fail;
        }),
    );
    const model = nativeConnectionModel(client(call), "tools", "agent");
    const pending = model.check();
    model.close();
    if (late === "result") finish(report);
    else reject(new Error("private native error"));
    await pending;
    expect(model.getState().report).toBeNull();
    expect(model.getState().error).toBeNull();
    expect(model.getState().pending).toBe(false);
  },
);
test("another selected conversation cannot provide a recovery token", async () => {
  const model = nativeConnectionModel(
    client(vi.fn(async () => ({ ...report, agentId: "other" }))),
    "tools",
    "agent",
  );
  await model.check();
  expect(model.getState().report).toBeNull();
  expect(model.getState().pending).toBe(false);
  model.close();
});
