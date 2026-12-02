import { expect, test, vi } from "vitest";
import { assertHostOperation } from "@getpaseo/server/host-distribution";
import { createProviderInstallHandler } from "../../providers/provider-install/handlers.js";
import type { ProviderInstaller } from "../../providers/provider-install/installer.js";

const frame = {};
const event = { sender: { getType: () => "window", mainFrame: frame }, senderFrame: frame };
const denied = () =>
  assertHostOperation({ edition: "mac-app-store-host", resourcesPath: null }, "provider-install");

test("installer IPC authenticates and validates before Store denial, with no installer side effect", () => {
  const installer = { get: vi.fn(() => ({ job: null })), start: vi.fn(), cancel: vi.fn() };
  const gate = vi.fn(denied);
  const handler = createProviderInstallHandler(
    installer as unknown as ProviderInstaller,
    (input) => input === event,
    () => 1,
    gate,
  );
  expect(() =>
    handler(
      { ...event },
      new Proxy(
        {},
        {
          ownKeys() {
            throw new Error("parsed");
          },
        },
      ),
    ),
  ).toThrow("UNTRUSTED");
  expect(() => handler(event, {})).toThrow("INVALID_REQUEST");
  expect(gate).not.toHaveBeenCalled();
  expect(handler(event, { action: "status" })).toEqual({ job: null });
  expect(() =>
    handler(event, { action: "install", providerId: "codex", serverId: "local" }),
  ).toThrow("MAC_APP_STORE_UNAVAILABLE");
  expect(installer.start).not.toHaveBeenCalled();
});
