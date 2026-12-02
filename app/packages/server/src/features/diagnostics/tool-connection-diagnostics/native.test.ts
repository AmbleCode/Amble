import { expect, test, vi } from "vitest";
import { createNativeMcpHealth } from "./native.js";
import { claudeNativeMcpStatus } from "./native-status.js";
import { createToolDiagnosticsSessionHandler } from "./session.js";
import type { NativeMcpBinding } from "./native-types.js";
import type { McpServerConfig } from "@getpaseo/protocol/agent-types";

function fixture() {
  let allowed = true;
  let current = true;
  let config: McpServerConfig = {
    type: "http",
    url: "https://example.test/mcp",
    headers: { Authorization: "Bearer secret" },
  };
  const reconnect = vi.fn(async (check: () => void) => {
    check();
  });
  const read = vi.fn(async (check: () => void) => {
    check();
    return { status: "failed" as const, authentication: "unknown" as const, reconnect: true };
  });
  const binding: NativeMcpBinding = {
    provider: "claude:selected-account",
    current: () => current,
    read,
    reconnect,
  };
  const deps = {
    allowed: () => allowed,
    server: () => config,
    launch: (agentId: string) => ({
      agentId,
      provider: binding.provider,
      active: true,
      known: true,
      config,
    }),
    native: () => binding,
  };
  return {
    deps,
    read,
    reconnect,
    deny: () => {
      allowed = false;
    },
    retire: () => {
      current = false;
    },
    changeConfig: () => {
      config = { type: "http", url: "https://other.test/mcp" };
    },
  };
}
const selected = { agentId: "agent", serverName: "tools", action: "status" as const };
test("an active non-native provider is unsupported rather than reported as an inactive conversation", async () => {
  const f = fixture();
  const service = createNativeMcpHealth({
    ...f.deps,
    native: () => null,
    launch: (agentId) => ({ ...f.deps.launch(agentId), nativeMcpSupported: false }),
  });
  expect(await service.execute(selected, {}, new AbortController().signal)).toMatchObject({
    status: "unavailable",
    reason: "provider-unsupported",
    reconnect: false,
  });
  expect(f.read).not.toHaveBeenCalled();
  service.dispose();
});
test("native status preserves selected account, explicit one-shot reconnect and final delivery proof", async () => {
  const f = fixture(),
    service = createNativeMcpHealth(f.deps),
    source = {};
  expect(f.read).not.toHaveBeenCalled();
  const report = await service.execute(selected, source, new AbortController().signal);
  expect(report.provider).toBe("claude:selected-account");
  expect(JSON.stringify(report)).not.toMatch(/secret|https/);
  expect(f.reconnect).not.toHaveBeenCalled();
  expect(service.current(structuredClone(report), true)).toBe(false);
  expect(service.current(report, true)).toBe(true);
  expect(service.current(report, true)).toBe(false);
  const request = { ...selected, action: "reconnect" as const, token: report.token };
  await service.execute(request, source, new AbortController().signal);
  expect(f.reconnect).toHaveBeenCalledOnce();
  await expect(service.execute(request, source, new AbortController().signal)).rejects.toThrow(
    "TOOL_DIAGNOSTICS_UNREVIEWED",
  );
  service.dispose();
});
test.each(["source", "identity", "config", "owner", "cancel"])(
  "native recovery denies changed %s before dispatch and stale output",
  async (change) => {
    const f = fixture(),
      service = createNativeMcpHealth(f.deps),
      source = {},
      controller = new AbortController();
    const report = await service.execute(selected, source, controller.signal);
    if (change === "identity") f.retire();
    if (change === "config") f.changeConfig();
    if (change === "owner") f.deny();
    if (change === "cancel") controller.abort();
    await expect(
      service.execute(
        { ...selected, action: "reconnect", token: report.token },
        change === "source" ? {} : source,
        controller.signal,
      ),
    ).rejects.toThrow();
    expect(f.reconnect).not.toHaveBeenCalled();
    if (change !== "source") expect(service.current(report, true)).toBe(false);
    service.dispose();
  },
);
test("status rechecks original identity after a pending native read", async () => {
  const f = fixture(),
    service = createNativeMcpHealth(f.deps);
  f.read.mockImplementationOnce(async (check) => {
    f.retire();
    check();
    return { status: "failed", authentication: "unknown", reconnect: true };
  });
  await expect(service.execute(selected, {}, new AbortController().signal)).rejects.toThrow(
    "TOOL_DIAGNOSTICS_CHANGED",
  );
  service.dispose();
});
test("expired native recovery claims never dispatch", async () => {
  const f = fixture(),
    service = createNativeMcpHealth(f.deps),
    source = {};
  const report = await service.execute(selected, source, new AbortController().signal);
  const now = vi.spyOn(Date, "now").mockReturnValue(Date.now() + 61_000);
  try {
    await expect(
      service.execute(
        { ...selected, action: "reconnect", token: report.token },
        source,
        new AbortController().signal,
      ),
    ).rejects.toThrow("UNREVIEWED");
    expect(f.reconnect).not.toHaveBeenCalled();
  } finally {
    now.mockRestore();
    service.dispose();
  }
});
test("native parsing ignores credentials/errors and distinguishes missing, unsupported status and sign-in", () => {
  expect(
    claudeNativeMcpStatus(
      [
        {
          name: "tools",
          status: "needs-auth",
          config: { headers: { Authorization: "secret" } },
          error: "https://secret",
        },
      ],
      "tools",
      true,
    ),
  ).toEqual({ status: "needs-auth", authentication: "required", reconnect: false });
  expect(claudeNativeMcpStatus([], "tools", true).status).toBe("missing");
  expect(
    claudeNativeMcpStatus([{ name: "tools", status: "new-status" }], "tools", true).status,
  ).toBe("unknown");
});
test.each(["developer", "app-only", "revoked-owner"])(
  "%s cannot reach native discovery or recovery",
  async () => {
    const f = fixture();
    f.deny();
    const emit = vi.fn();
    const handler = createToolDiagnosticsSessionHandler({ ...f.deps, emit });
    await handler.handle(
      {
        type: "tool.diagnostics.native.request",
        requestId: "request",
        operationId: "operation",
        ...selected,
      },
      {},
    );
    expect(f.read).not.toHaveBeenCalled();
    expect(f.reconnect).not.toHaveBeenCalled();
    expect(emit.mock.calls[0][0]).toMatchObject({
      type: "rpc_error",
      payload: { code: "TOOL_DIAGNOSTICS_DENIED" },
    });
    handler.dispose();
  },
);
