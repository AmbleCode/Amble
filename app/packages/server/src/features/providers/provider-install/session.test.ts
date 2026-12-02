import { expect, test, vi } from "vitest";
import type { SessionInboundMessage, SessionOutboundMessage } from "../../../server/messages.js";
import type { HostProviderInstallation } from "./service.js";
import { createProviderInstallSession } from "./session.js";

const snapshot = {
  providers: [],
  jobs: [],
} as unknown as Awaited<ReturnType<HostProviderInstallation["status"]>>;

function installer(overrides: Partial<HostProviderInstallation> = {}): HostProviderInstallation {
  return {
    status: vi.fn(async () => snapshot),
    start: vi.fn(async () => snapshot),
    respondToConsent: vi.fn(() => snapshot),
    cancel: vi.fn(() => snapshot),
    revoke: vi.fn(),
    ...overrides,
  } as unknown as HostProviderInstallation;
}

function statusRequest(): Extract<
  SessionInboundMessage,
  { type: "provider.install.status.request" }
> {
  return {
    type: "provider.install.status.request",
    requestId: "request-1",
    includeUpdates: true,
  } as Extract<SessionInboundMessage, { type: "provider.install.status.request" }>;
}

function setup(
  options: {
    installation?: HostProviderInstallation;
    allowed?: boolean;
  } = {},
) {
  const emitted: SessionOutboundMessage[] = [];
  const warn = vi.fn();
  const session = createProviderInstallSession({
    installation: options.installation,
    allows: () => options.allowed !== false,
    owner: "owner-1",
    emit: (message) => emitted.push(message),
    warn,
  });
  return { session, emitted, warn };
}

test("ignores messages outside the provider-install family", () => {
  const { session } = setup({ installation: installer() });
  const message = { type: "workspace.list.request", requestId: "r" } as SessionInboundMessage;
  expect(session.handles(message)).toBe(false);
  expect(session.dispatch(message)).toBeUndefined();
});

test("ignores provider install when the host has no installer", () => {
  const { session } = setup();
  expect(session.handles(statusRequest())).toBe(false);
  expect(session.dispatch(statusRequest())).toBeUndefined();
});

test("answers status with the snapshot and the request id", async () => {
  const installation = installer();
  const { session, emitted } = setup({ installation });
  await session.dispatch(statusRequest());
  expect(installation.status).toHaveBeenCalledWith("owner-1", true);
  expect(emitted).toEqual([
    {
      type: "provider.install.status.response",
      payload: { requestId: "request-1", ...snapshot },
    },
  ]);
});

test("refuses every request while host-owner authority is absent", async () => {
  const installation = installer();
  const { session, emitted } = setup({ installation, allowed: false });
  await session.dispatch(statusRequest());
  expect(installation.status).not.toHaveBeenCalled();
  expect(emitted[0]).toMatchObject({
    type: "rpc_error",
    payload: { requestId: "request-1", code: "PROVIDER_INSTALL_FAILED" },
  });
});

test("maps installer failures to a safe code and message", async () => {
  const failure = Object.assign(new Error("no space"), { code: "ENOSPC" });
  const installation = installer({
    status: vi.fn(async () => {
      throw failure;
    }),
  });
  const { session, emitted, warn } = setup({ installation });
  await session.dispatch(statusRequest());
  expect(warn).toHaveBeenCalledOnce();
  expect(emitted[0]).toMatchObject({
    type: "rpc_error",
    payload: { requestId: "request-1", code: "PROVIDER_INSTALL_DISK_FULL" },
  });
});
