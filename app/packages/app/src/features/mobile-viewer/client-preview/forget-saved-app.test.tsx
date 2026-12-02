/** @vitest-environment jsdom */
import { act, cleanup, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { canForgetSavedApp, useForgetSavedApp } from "./forget-saved-app";
import type { ClientPreviewBridge } from "./contracts";
import { i18n } from "@/i18n/i18next";

const confirmation = vi.hoisted(() => ({ ask: vi.fn() }));
vi.mock("@/utils/confirm-dialog", () => ({ confirmDialog: confirmation.ask }));
const app = { connectionId: "manual-app", label: "Field Notes", appOnly: true as const };
const accountApp = { ...app, connectionId: "account:host-app" };
const ownerApp = { connectionId: "owner:host", label: "Owner computer" };
const bridge = (forget = vi.fn(async (_id: string) => {})): ClientPreviewBridge => ({
  connections: vi.fn(async () => [app, accountApp, ownerApp]),
  forgetConnection: forget,
  hostState: vi.fn(),
  approve: vi.fn(),
  revoke: vi.fn(),
  enroll: vi.fn(),
  open: vi.fn(),
  close: vi.fn(),
  state: vi.fn(),
});
beforeEach(async () => {
  await i18n.changeLanguage("en");
  confirmation.ask.mockReset();
  confirmation.ask.mockResolvedValue(true);
});
afterEach(cleanup);

test("only manual App-only metadata is eligible and an absent owner port hides the action", () => {
  expect(canForgetSavedApp(app)).toBe(true);
  expect(canForgetSavedApp(accountApp)).toBe(false);
  expect(canForgetSavedApp(ownerApp)).toBe(false);
  const api = bridge();
  delete api.forgetConnection;
  const { result } = renderHook(() =>
    useForgetSavedApp({ bridge: api, connections: [app], onForgot: vi.fn() }),
  );
  expect(result.current.forget).toBeUndefined();
});
test("confirms exact device-local scope, removes only selected ID and delegates list refresh", async () => {
  const api = bridge();
  const refreshed = vi.fn();
  const { result } = renderHook(() =>
    useForgetSavedApp({
      bridge: api,
      connections: [app, accountApp, ownerApp],
      onForgot: refreshed,
    }),
  );
  await act(async () => result.current.forget!(app.connectionId));
  expect(confirmation.ask).toHaveBeenCalledWith(
    expect.objectContaining({
      title: "Forget Field Notes on this device?",
      message: expect.stringContaining("computer pairings stay unchanged"),
      destructive: true,
    }),
  );
  expect(api.forgetConnection).toHaveBeenCalledExactlyOnceWith(app.connectionId);
  expect(refreshed).toHaveBeenCalledExactlyOnceWith(app.connectionId);
  expect(api.revoke).not.toHaveBeenCalled();
  expect(api.hostState).not.toHaveBeenCalled();
  expect(result.current.pendingId).toBeNull();
  expect(result.current.error).toBeNull();
});
test("cancel and dismissal leave the chosen record and all owners untouched", async () => {
  confirmation.ask.mockResolvedValue(false);
  const api = bridge();
  const refreshed = vi.fn();
  const { result } = renderHook(() =>
    useForgetSavedApp({ bridge: api, connections: [app], onForgot: refreshed }),
  );
  await act(async () => result.current.forget!(app.connectionId));
  expect(api.forgetConnection).not.toHaveBeenCalled();
  expect(refreshed).not.toHaveBeenCalled();
  expect(result.current.pendingId).toBeNull();
});
test.each([accountApp.connectionId, ownerApp.connectionId, "stale-app"])(
  "refuses %s without confirmation or owner calls",
  async (id) => {
    const api = bridge();
    const { result } = renderHook(() =>
      useForgetSavedApp({
        bridge: api,
        connections: [app, accountApp, ownerApp],
        onForgot: vi.fn(),
      }),
    );
    await act(async () => result.current.forget!(id));
    expect(confirmation.ask).not.toHaveBeenCalled();
    expect(api.forgetConnection).not.toHaveBeenCalled();
  },
);
test.each([
  "PREVIEW_ACCESS_DENIED",
  "PREVIEW_CLIENT_UNAVAILABLE",
  "PREVIEW_CREDENTIALS_UNAVAILABLE",
  "private-secret-record",
])("failure %s preserves record and bounds feedback", async (code) => {
  const api = bridge(
    vi.fn(async () => {
      throw new Error(code);
    }),
  );
  const refreshed = vi.fn();
  const { result } = renderHook(() =>
    useForgetSavedApp({ bridge: api, connections: [app], onForgot: refreshed }),
  );
  await act(async () => result.current.forget!(app.connectionId));
  expect(refreshed).not.toHaveBeenCalled();
  expect(result.current.error).not.toContain("private-secret-record");
  expect(result.current.error).toMatch(/PREVIEW_[A-Z_]+/);
  expect(result.current.pendingId).toBeNull();
  expect(api.revoke).not.toHaveBeenCalled();
});
test("blocks duplicate submissions during confirmation and persistence", async () => {
  let confirm!: (value: boolean) => void;
  let saved!: () => void;
  confirmation.ask.mockImplementation(
    () =>
      new Promise<boolean>((resolve) => {
        confirm = resolve;
      }),
  );
  const api = bridge(
    vi.fn(
      () =>
        new Promise<void>((resolve) => {
          saved = resolve;
        }),
    ),
  );
  const { result } = renderHook(() =>
    useForgetSavedApp({ bridge: api, connections: [app], onForgot: vi.fn() }),
  );
  let pending!: Promise<void>;
  await act(async () => {
    pending = result.current.forget!(app.connectionId);
    await result.current.forget!(app.connectionId);
  });
  expect(confirmation.ask).toHaveBeenCalledOnce();
  expect(result.current.pendingId).toBe(app.connectionId);
  await act(async () => {
    confirm(true);
  });
  await act(async () => result.current.forget!(app.connectionId));
  expect(api.forgetConnection).toHaveBeenCalledOnce();
  await act(async () => {
    saved();
    await pending;
  });
  expect(result.current.pendingId).toBeNull();
});
test("an unmounted confirmation cannot mutate a record or another screen", async () => {
  let confirm!: (value: boolean) => void;
  confirmation.ask.mockImplementation(
    () =>
      new Promise<boolean>((resolve) => {
        confirm = resolve;
      }),
  );
  const api = bridge();
  const refreshed = vi.fn();
  const { result, unmount } = renderHook(() =>
    useForgetSavedApp({ bridge: api, connections: [app], onForgot: refreshed }),
  );
  let pending!: Promise<void>;
  await act(async () => {
    pending = result.current.forget!(app.connectionId);
  });
  unmount();
  await act(async () => {
    confirm(true);
    await pending;
  });
  expect(api.forgetConnection).not.toHaveBeenCalled();
  expect(refreshed).not.toHaveBeenCalled();
});
test("successful persistence and failed presentation refresh report the actual local result", async () => {
  const api = bridge();
  const { result } = renderHook(() =>
    useForgetSavedApp({
      bridge: api,
      connections: [app],
      onForgot: async () => {
        throw new Error("private-refresh");
      },
    }),
  );
  await act(async () => result.current.forget!(app.connectionId));
  expect(result.current.error).toContain("The saved app was removed");
  expect(result.current.error).not.toContain("private-refresh");
});
