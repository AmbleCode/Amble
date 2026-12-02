import { expect, test, vi } from "vitest";
import {
  ManagerLifecycleRequestSchema,
  ManagerLifecycleResultSchema,
} from "@getpaseo/protocol/manager-lifecycle";
import { stopManagerDaemonIfIdle } from "./policy.js";

const instance = {
  pid: 101,
  startedAt: "2026-10-13T00:00:00.000Z",
  hostname: "Host",
  uid: 0,
  listen: "pipe://native",
  serverId: "physical",
  desktopManaged: true,
};
const identity = { hostId: "physical", pid: instance.pid, startedAt: instance.startedAt };
function fixture(kind: "retained" | "shutdown_requested" = "retained") {
  const current = vi.fn(async () => instance);
  const request = vi.fn<(input: unknown, signal: AbortSignal) => Promise<unknown>>(
    async (input) => {
      const parsed = ManagerLifecycleRequestSchema.parse(input);
      return ManagerLifecycleResultSchema.parse({
        version: 1,
        requestId: parsed.requestId,
        instance: identity,
        kind,
        ...(kind === "retained" ? { reason: "approved_manager_work" } : {}),
      });
    },
  );
  return {
    current,
    request,
    waitForExit: vi.fn(async () => ({ action: "stopped" as const, pid: 101 })),
    newRequestId: () => "quit-identity",
    onShutdownRequested: vi.fn(),
  };
}
test("actual native retained reply preserves daemon without feedback or wait", async () => {
  const ports = fixture();
  await expect(stopManagerDaemonIfIdle(instance, "desktop_quit", ports)).resolves.toEqual({
    kind: "manager_retained",
    reason: "approved_manager_work",
  });
  expect(ports.request).toHaveBeenCalledWith(
    { version: 1, requestId: "quit-identity", purpose: "desktop_quit", expectedInstance: identity },
    expect.any(AbortSignal),
  );
  expect(ports.waitForExit).not.toHaveBeenCalled();
  expect(ports.onShutdownRequested).not.toHaveBeenCalled();
});
test("shutdown acknowledgement waits for captured exit before reporting stopped", async () => {
  const ports = fixture("shutdown_requested");
  await expect(stopManagerDaemonIfIdle(instance, "automatic_replacement", ports)).resolves.toEqual({
    kind: "stopped",
  });
  expect(ports.waitForExit).toHaveBeenCalledOnce();
  expect(ports.onShutdownRequested).toHaveBeenCalledOnce();
  expect(ports.request.mock.calls[0]![0]).toMatchObject({ purpose: "automatic_replacement" });
});
test.each(["MANAGER_UNAVAILABLE", "MANAGER_ACCESS_DENIED", "MANAGER_REVISION_CONFLICT"] as const)(
  "native refusal %s is uncertain without wait or signal fallback",
  async (code) => {
    const ports = fixture();
    ports.request.mockResolvedValue(
      ManagerLifecycleResultSchema.parse({
        version: 1,
        requestId: "quit-identity",
        instance: identity,
        kind: "refused",
        code,
      }),
    );
    await expect(stopManagerDaemonIfIdle(instance, "desktop_quit", ports)).resolves.toEqual({
      kind: "uncertain",
      code,
    });
    expect(ports.waitForExit).not.toHaveBeenCalled();
    expect(ports.onShutdownRequested).not.toHaveBeenCalled();
  },
);
test.each(["pid", "startedAt", "hostId", "requestId"])(
  "reply %s mismatch is not a stop acknowledgement",
  async (field) => {
    const ports = fixture("shutdown_requested");
    const result = {
      version: 1,
      requestId: "quit-identity",
      instance: identity,
      kind: "shutdown_requested",
    };
    let replacement: string | number = "other";
    if (field === "pid") replacement = 202;
    else if (field === "startedAt") replacement = "2026-10-13T01:00:00.000Z";
    const changed =
      field === "requestId"
        ? { ...result, requestId: "other" }
        : {
            ...result,
            instance: {
              ...identity,
              [field]: replacement,
            },
          };
    ports.request.mockResolvedValue(ManagerLifecycleResultSchema.parse(changed));
    await expect(stopManagerDaemonIfIdle(instance, "desktop_quit", ports)).resolves.toEqual({
      kind: "uncertain",
      code: "MANAGER_REVISION_CONFLICT",
    });
    expect(ports.waitForExit).not.toHaveBeenCalled();
  },
);
test("current daemon replacement fences request and retained response", async () => {
  const ports = fixture();
  ports.current.mockResolvedValueOnce({ ...instance, pid: 202 });
  await expect(stopManagerDaemonIfIdle(instance, "desktop_quit", ports)).resolves.toMatchObject({
    kind: "uncertain",
  });
  expect(ports.request).not.toHaveBeenCalled();
  ports.current
    .mockResolvedValueOnce(instance)
    .mockResolvedValueOnce({ ...instance, serverId: "other" });
  await expect(stopManagerDaemonIfIdle(instance, "desktop_quit", ports)).resolves.toMatchObject({
    kind: "uncertain",
  });
});
test.each(["missing", "timeout", "malformed"])(
  "%s endpoint never falls back to unconditional shutdown",
  async (failure) => {
    const ports = fixture();
    if (failure === "malformed")
      ports.request.mockImplementation(async () => ({ kind: "stopped" }));
    else ports.request.mockRejectedValue(new Error(failure));
    await expect(stopManagerDaemonIfIdle(instance, "desktop_quit", ports)).resolves.toEqual({
      kind: "uncertain",
      code: "MANAGER_UNAVAILABLE",
    });
    expect(ports.waitForExit).not.toHaveBeenCalled();
  },
);
test.each(["DAEMON_REPLACED", "STOP_NOT_CONFIRMED"])(
  "wait-only %s is not reported stopped",
  async (code) => {
    const ports = fixture("shutdown_requested");
    ports.waitForExit.mockRejectedValue(Object.assign(new Error(code), { code }));
    await expect(stopManagerDaemonIfIdle(instance, "desktop_quit", ports)).resolves.toEqual({
      kind: "uncertain",
      code: code === "DAEMON_REPLACED" ? "MANAGER_REVISION_CONFLICT" : "MANAGER_UNAVAILABLE",
    });
  },
);
