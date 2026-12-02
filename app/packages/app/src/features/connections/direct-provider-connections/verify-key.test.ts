import { afterEach, expect, test, vi } from "vitest";
import { assertKeyVerificationIdle, verifySavedProviderKey } from "./verify-key";

afterEach(() => vi.useRealTimers());

const key = { id: "key", provider: "codex" as const, name: "Work", enabled: false };
const authenticated = {
  installed: true,
  auth: "authenticated" as const,
  login: "idle" as const,
  canLogin: false,
  instructions: "",
};

test("native sign-in account verification keeps its existing wait lifecycle", async () => {
  vi.useFakeTimers();
  let finish!: (value: typeof authenticated) => void;
  const disableProvider = vi.fn(async () => {});
  let settled = false;
  const pending = verifySavedProviderKey(
    { ...key, kind: "cli-account" },
    {
      checkProvider: () =>
        new Promise((resolve) => {
          finish = resolve;
        }),
      enableProvider: async () => {},
      disableProvider,
      refreshProviders: async () => [{ provider: "key", status: "ready", modelCount: 1 }],
      isCurrent: () => true,
    },
  ).then(() => {
    settled = true;
    return undefined;
  });
  await vi.advanceTimersByTimeAsync(30_000);
  expect(settled).toBe(false);
  expect(disableProvider).not.toHaveBeenCalled();
  finish(authenticated);
  await pending;
  expect(settled).toBe(true);
  expect(vi.getTimerCount()).toBe(0);
});

test("a hung credential check times out without enabling or disabling an untouched key", async () => {
  vi.useFakeTimers();
  const enableProvider = vi.fn(async () => {});
  const disableProvider = vi.fn(async () => {});
  let failure: unknown;
  const pending = verifySavedProviderKey(key, {
    checkProvider: () => new Promise(() => {}),
    enableProvider,
    disableProvider,
    refreshProviders: vi.fn(),
    isCurrent: () => true,
  }).catch((error) => {
    failure = error;
  });
  await vi.advanceTimersByTimeAsync(30_000);
  expect(failure).toBeInstanceOf(Error);
  expect((failure as Error).message).toContain("PROVIDER_KEY_CHECK_FAILED");
  expect(enableProvider).not.toHaveBeenCalled();
  expect(disableProvider).not.toHaveBeenCalled();
  expect(vi.getTimerCount()).toBe(0);
  await pending;
});

test("a check that never enabled an already-enabled key leaves it enabled on timeout", async () => {
  vi.useFakeTimers();
  const enableProvider = vi.fn(async () => {});
  const disableProvider = vi.fn(async () => {});
  const pending = verifySavedProviderKey(
    { ...key, enabled: true },
    {
      checkProvider: () => new Promise(() => {}),
      enableProvider,
      disableProvider,
      refreshProviders: vi.fn(),
      isCurrent: () => true,
    },
  ).catch(() => {});
  await vi.advanceTimersByTimeAsync(30_000);
  expect(enableProvider).not.toHaveBeenCalled();
  expect(disableProvider).not.toHaveBeenCalled();
  expect(vi.getTimerCount()).toBe(0);
  await pending;
});

test("cancel during activation settles immediately and retires the late activation exactly once", async () => {
  vi.useFakeTimers();
  const controller = new AbortController();
  let finish!: () => void;
  const disableProvider = vi.fn(async () => {});
  const refreshProviders = vi.fn(async () => [{ provider: "key", status: "ready", modelCount: 1 }]);
  let settled = false;
  const pending = verifySavedProviderKey(key, {
    checkProvider: async () => authenticated,
    enableProvider: () =>
      new Promise<void>((resolve) => {
        finish = resolve;
      }),
    disableProvider,
    refreshProviders,
    isCurrent: () => true,
    signal: controller.signal,
  }).catch(() => {
    settled = true;
  });
  await vi.advanceTimersByTimeAsync(0);
  controller.abort();
  await vi.advanceTimersByTimeAsync(0);
  expect(settled).toBe(true);
  // Activation has not completed, so there is nothing to disable yet and no
  // early disable can land before the enable.
  expect(disableProvider).not.toHaveBeenCalled();
  finish();
  await vi.advanceTimersByTimeAsync(0);
  expect(disableProvider).toHaveBeenCalledExactlyOnceWith("key");
  expect(refreshProviders).not.toHaveBeenCalled();
  expect(vi.getTimerCount()).toBe(0);
  await pending;
});

test("a hung model refresh times out, retires activation once and ignores its late success", async () => {
  vi.useFakeTimers();
  let finish!: (catalog: { provider: string; status: string; modelCount: number }[]) => void;
  const disableProvider = vi.fn(async () => {});
  let settled = false;
  const pending = verifySavedProviderKey(key, {
    checkProvider: async () => authenticated,
    enableProvider: async () => {},
    disableProvider,
    refreshProviders: () =>
      new Promise((resolve) => {
        finish = resolve;
      }),
    isCurrent: () => true,
  }).catch(() => {
    settled = true;
  });
  await vi.advanceTimersByTimeAsync(30_000);
  expect(settled).toBe(true);
  expect(disableProvider).toHaveBeenCalledExactlyOnceWith("key");
  finish([{ provider: "key", status: "ready", modelCount: 1 }]);
  await vi.advanceTimersByTimeAsync(0);
  expect(disableProvider).toHaveBeenCalledExactlyOnceWith("key");
  expect(vi.getTimerCount()).toBe(0);
  await pending;
});

test("a failed catalog read retires an activation this check performed", async () => {
  const disableProvider = vi.fn(async () => {});
  await expect(
    verifySavedProviderKey(key, {
      checkProvider: async () => authenticated,
      enableProvider: async () => {},
      disableProvider,
      refreshProviders: async () => [{ provider: "key", status: "ready", modelCount: 0 }],
      isCurrent: () => true,
    }),
  ).rejects.toThrow("PROVIDER_KEY_CHECK_FAILED");
  expect(disableProvider).toHaveBeenCalledExactlyOnceWith("key");
});

test("a failed check does not disable a key that was already enabled", async () => {
  const enableProvider = vi.fn(async () => {});
  const disableProvider = vi.fn(async () => {});
  await expect(
    verifySavedProviderKey(
      { ...key, enabled: true },
      {
        checkProvider: async () => ({ ...authenticated, auth: "required" as const }),
        enableProvider,
        disableProvider,
        refreshProviders: vi.fn(),
        isCurrent: () => true,
      },
    ),
  ).rejects.toThrow("PROVIDER_KEY_CHECK_FAILED");
  expect(enableProvider).not.toHaveBeenCalled();
  expect(disableProvider).not.toHaveBeenCalled();
});

test("a retry waits for the old activation and its retirement before enabling the same host key", async () => {
  vi.useFakeTimers();
  const controller = new AbortController();
  let finishEnable!: () => void;
  let enabled = false;
  const disableProvider = vi.fn(async () => {
    enabled = false;
  });
  const deps = {
    checkProvider: async () => authenticated,
    disableProvider,
    refreshProviders: async () => [{ provider: "key", status: "ready", modelCount: 1 }],
    isCurrent: () => true,
    verificationScope: "same-host-retry",
  };
  const first = verifySavedProviderKey(key, {
    ...deps,
    signal: controller.signal,
    enableProvider: () =>
      new Promise<void>((resolve) => {
        finishEnable = () => {
          enabled = true;
          resolve();
        };
      }),
  }).catch(() => {});
  await vi.advanceTimersByTimeAsync(0);
  controller.abort();
  await vi.advanceTimersByTimeAsync(0);
  await first;
  expect(() =>
    assertKeyVerificationIdle("same-host-retry", { provider: "codex", name: "Work", id: null }),
  ).toThrow("previous key check");
  const enableProvider = vi.fn(async () => {
    enabled = true;
  });
  await expect(verifySavedProviderKey(key, { ...deps, enableProvider })).rejects.toThrow(
    "previous key check",
  );
  finishEnable();
  await vi.advanceTimersByTimeAsync(0);
  expect(disableProvider).toHaveBeenCalledExactlyOnceWith("key");
  await vi.advanceTimersByTimeAsync(0);
  await verifySavedProviderKey(key, { ...deps, enableProvider });
  await vi.advanceTimersByTimeAsync(30_000);
  expect(enableProvider).toHaveBeenCalledTimes(1);
  expect(enabled).toBe(true);
  expect(vi.getTimerCount()).toBe(0);
});

test("native account activation checks login and fresh models; the same login cannot prove a saved API key", async () => {
  const checkProvider = vi.fn(async () => ({
    installed: true,
    auth: "authenticated" as const,
    login: "idle" as const,
    canLogin: true,
    instructions: "",
  }));
  const enableProvider = vi.fn(async () => {});
  const disableProvider = vi.fn(async () => {});
  const refreshProviders = vi.fn(async () => [
    { provider: "account", status: "ready", modelCount: 2 },
  ]);
  const deps = {
    checkProvider,
    enableProvider,
    disableProvider,
    refreshProviders,
    isCurrent: () => true,
  };
  const entry = { id: "account", provider: "codex" as const, name: "Work", enabled: false };
  await verifySavedProviderKey({ ...entry, kind: "cli-account" }, deps);
  expect(enableProvider).toHaveBeenCalledExactlyOnceWith("account");
  enableProvider.mockClear();
  await expect(verifySavedProviderKey(entry, deps)).rejects.toThrow("CHECK_FAILED");
  expect(enableProvider).not.toHaveBeenCalled();
  // The check never enabled this API key, so it has nothing to retire.
  expect(disableProvider).not.toHaveBeenCalled();
});
test("failed or stale catalog activation leaves the account inactive", async () => {
  const disableProvider = vi.fn(async () => {});
  await expect(
    verifySavedProviderKey(
      { id: "account", provider: "codex", name: "Work", enabled: false, kind: "cli-account" },
      {
        checkProvider: async () => ({
          installed: true,
          auth: "authenticated",
          login: "idle",
          canLogin: true,
          instructions: "",
        }),
        enableProvider: async () => {},
        disableProvider,
        refreshProviders: async () => [{ provider: "account", status: "ready", modelCount: 0 }],
        isCurrent: () => true,
      },
    ),
  ).rejects.toThrow("CHECK_FAILED");
  expect(disableProvider).toHaveBeenCalledExactlyOnceWith("account");
});
