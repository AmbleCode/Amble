import { expect, test, vi } from "vitest";
import { CodexAppServerAgentSession } from "./codex-app-server-agent.js";
import { createTestLogger } from "../../../test-utils/test-logger.js";
import { codexNativeMcpStatus } from "../../../features/diagnostics/tool-connection-diagnostics/index.js";
test("Codex qualified native status uses exactly the existing thread/server and never launches a provider", async () => {
  const spawn = vi.fn(async () => {
    throw new Error("No startup");
  });
  const session = new CodexAppServerAgentSession(
    { provider: "codex", cwd: "/project", model: "selected" },
    null,
    createTestLogger(),
    spawn,
  );
  const request = vi.fn(
    async (
      _method: string,
      _params: unknown,
      _timeout: number,
      guard: (write: () => void) => void,
    ) => {
      guard(() => {});
      return {
        data: [
          {
            name: "tools",
            authStatus: "oAuth",
            runtimeStatus: "connected",
            httpOrigin: "https://private.test",
            toolsError: "secret",
          },
        ],
      };
    },
  );
  Object.assign(session, {
    client: { request },
    currentThreadId: "selected-native-thread",
    connectionState: "connected",
    nativeMcpStatusQualified: true,
  });
  const port = session.nativeMcpSession()!;
  const report = await port.read("tools", () => {}, new AbortController().signal);
  expect(request.mock.calls[0].slice(0, 3)).toEqual([
    "mcpServerStatus/list",
    {
      threadId: "selected-native-thread",
      serverName: "tools",
      detail: "toolsAndAuthOnly",
      limit: 1,
    },
    3000,
  ]);
  expect(report).toEqual({ status: "connected", authentication: "unknown", reconnect: false });
  expect(spawn).not.toHaveBeenCalled();
  Object.assign(session, { currentThreadId: "replacement" });
  await expect(port.read("tools", () => {}, new AbortController().signal)).rejects.toThrow(
    "CHANGED",
  );
  expect(request).toHaveBeenCalledOnce();
  Object.assign(session, { nativeMcpStatusQualified: false });
  await expect(
    session.nativeMcpSession()!.read("tools", () => {}, new AbortController().signal),
  ).rejects.toThrow("UNSUPPORTED");
  expect(request).toHaveBeenCalledOnce();
});
test("Codex incomplete/legacy status never infers connection or authentication from saved credentials", () => {
  expect(
    codexNativeMcpStatus(
      { data: [{ name: "tools", authStatus: "oAuth", runtimeStatus: null }] },
      "tools",
    ),
  ).toEqual({ status: "unknown", authentication: "unknown", reconnect: false });
  expect(codexNativeMcpStatus({ data: [], nextCursor: "more" }, "tools").status).toBe("unknown");
  expect(codexNativeMcpStatus({ data: [] }, "tools").status).toBe("missing");
});
