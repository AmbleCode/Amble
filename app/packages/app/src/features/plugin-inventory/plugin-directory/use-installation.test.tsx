/** @vitest-environment jsdom */
import React from "react";
import { act, cleanup, renderHook, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { confirmDialog } from "@/utils/confirm-dialog";
import { installCompanionApp } from "../extensions/companion-app";
import { useDirectoryInstallation } from "./use-installation";
import { npmFixtureEntry } from "./fixtures.test-support";

vi.mock("@/constants/platform", () => ({ isNative: false }));
vi.mock("@/utils/confirm-dialog", () => ({ confirmDialog: vi.fn() }));
// The desktop download has its own tests and reaches the theme and the desktop bridge.
vi.mock("../extensions/companion-app", () => ({ installCompanionApp: vi.fn() }));

const entry = npmFixtureEntry;
const installed = { id: "bots", path: "/fixture/bots", enabled: true, status: "running" as const };

function setup() {
  const client = { installPluginSource: vi.fn(async () => installed) };
  const callbacks = { onStart: vi.fn(), onInstalled: vi.fn(async () => {}), onError: vi.fn() };
  const queryClient = new QueryClient({ defaultOptions: { mutations: { retry: false } } });
  const wrapper = ({ children }: { children: React.ReactNode }) => (
    <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
  );
  const hook = renderHook(
    ({ serverId, enabled }) =>
      useDirectoryInstallation({
        serverId,
        client,
        connected: true,
        supported: true,
        sourceSupported: true,
        config: { pluginsEnabled: enabled },
        plugins: [],
        entries: [entry],
        busy: false,
        ...callbacks,
      }),
    { wrapper, initialProps: { serverId: "host-a", enabled: true } },
  );
  return { ...hook, client, ...callbacks };
}

beforeEach(() => {
  vi.mocked(confirmDialog).mockReset().mockResolvedValue(true);
});
afterEach(() => {
  cleanup();
});

it("prevents duplicate submissions before React publishes pending state", async () => {
  const hook = setup();
  act(() => {
    hook.result.current.install(entry);
    hook.result.current.install(entry);
  });
  await waitFor(() => expect(hook.onInstalled).toHaveBeenCalledOnce());
  expect(hook.client.installPluginSource).toHaveBeenCalledExactlyOnceWith(entry.installInput);
  expect(confirmDialog).toHaveBeenCalledOnce();
  expect(installCompanionApp).toHaveBeenCalledExactlyOnceWith("bots");
});

it.each(["host-change", "leave-and-return", "disable-and-enable", "unmount"] as const)(
  "retires a pending confirmation after %s",
  async (change) => {
    let decide!: (value: boolean) => void;
    vi.mocked(confirmDialog).mockImplementationOnce(
      () =>
        new Promise<boolean>((resolve) => {
          decide = resolve;
        }),
    );
    const hook = setup();
    act(() => hook.result.current.install(entry));
    await waitFor(() => expect(confirmDialog).toHaveBeenCalledOnce());
    if (change === "unmount") hook.unmount();
    else if (change === "disable-and-enable") {
      hook.rerender({ serverId: "host-a", enabled: false });
      hook.rerender({ serverId: "host-a", enabled: true });
    } else {
      hook.rerender({ serverId: "host-b", enabled: true });
      if (change === "leave-and-return") hook.rerender({ serverId: "host-a", enabled: true });
    }
    await act(async () => {
      decide(true);
      await new Promise((resolve) => setTimeout(resolve, 20));
    });
    expect(hook.client.installPluginSource).not.toHaveBeenCalled();
    expect(hook.onInstalled).not.toHaveBeenCalled();
    expect(hook.onError).not.toHaveBeenCalled();
  },
);

it.each(["success", "denial"] as const)(
  "does not deliver a late %s to another selected computer",
  async (outcome) => {
    let finish!: () => void;
    const hook = setup();
    if (outcome === "success") {
      hook.client.installPluginSource.mockImplementationOnce(
        () =>
          new Promise((resolve) => {
            finish = () => resolve(installed);
          }),
      );
    } else {
      hook.client.installPluginSource.mockImplementationOnce(
        () =>
          new Promise((_resolve, reject) => {
            finish = () => reject(new Error("Permission denied"));
          }),
      );
    }
    act(() => hook.result.current.install(entry));
    await waitFor(() => expect(hook.client.installPluginSource).toHaveBeenCalledOnce());
    hook.rerender({ serverId: "host-b", enabled: true });
    await act(async () => finish());
    await waitFor(() => expect(hook.result.current.busy).toBe(false));
    expect(hook.onInstalled).not.toHaveBeenCalled();
    expect(hook.onError).not.toHaveBeenCalled();
  },
);

it("requires existing host enablement and surfaces a current host denial", async () => {
  const hook = setup();
  hook.rerender({ serverId: "host-a", enabled: false });
  act(() => hook.result.current.install(entry));
  expect(confirmDialog).not.toHaveBeenCalled();
  hook.rerender({ serverId: "host-a", enabled: true });
  const error = new Error("Permission denied");
  hook.client.installPluginSource.mockRejectedValueOnce(error);
  act(() => hook.result.current.install(entry));
  await waitFor(() => expect(hook.onError).toHaveBeenCalledExactlyOnceWith(error));
  expect(hook.onInstalled).not.toHaveBeenCalled();
});
