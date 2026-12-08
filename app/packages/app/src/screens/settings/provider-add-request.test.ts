import { afterEach, expect, test, vi } from "vitest";
import { addCatalogProvider } from "./provider-add-request";

afterEach(() => vi.useRealTimers());

test("successful add saves before refreshing and disposes its deadline", async () => {
  vi.useFakeTimers();
  const save = vi.fn(async () => {});
  const refresh = vi.fn(async () => {
    expect(save).toHaveBeenCalledOnce();
  });
  await addCatalogProvider({ save, refresh, signal: new AbortController().signal });
  expect(refresh).toHaveBeenCalledOnce();
  expect(vi.getTimerCount()).toBe(0);
});

test.each([undefined, new Error("save failed")])(
  "save rejection stays a failure and never starts discovery (%s)",
  async (error) => {
    vi.useFakeTimers();
    const refresh = vi.fn();
    await expect(
      addCatalogProvider({
        save: async () => {
          throw error;
        },
        refresh,
        signal: new AbortController().signal,
      }),
    ).rejects.toThrow(error instanceof Error ? "save failed" : "PROVIDER_ADD_FAILED");
    expect(refresh).not.toHaveBeenCalled();
    expect(vi.getTimerCount()).toBe(0);
  },
);

test("a synchronous registration failure clears the deadline", async () => {
  vi.useFakeTimers();
  await expect(
    addCatalogProvider({
      save: () => {
        throw new Error("unsupported host");
      },
      refresh: vi.fn(),
      signal: new AbortController().signal,
    }),
  ).rejects.toThrow("unsupported host");
  expect(vi.getTimerCount()).toBe(0);
});

test("an already closed catalog never dispatches a save", async () => {
  vi.useFakeTimers();
  const controller = new AbortController();
  controller.abort();
  const save = vi.fn();
  await expect(
    addCatalogProvider({ save, refresh: vi.fn(), signal: controller.signal }),
  ).rejects.toThrow("PROVIDER_ADD_CANCELLED");
  expect(save).not.toHaveBeenCalled();
  expect(vi.getTimerCount()).toBe(0);
});

test("cancelling discovery consumes a late rejection and clears the deadline", async () => {
  vi.useFakeTimers();
  const controller = new AbortController();
  let fail!: (error: Error) => void;
  const request = addCatalogProvider({
    save: async () => {},
    refresh: () =>
      new Promise<void>((_, reject) => {
        fail = reject;
      }),
    signal: controller.signal,
  });
  const cancelled = expect(request).rejects.toThrow("PROVIDER_ADD_CANCELLED");
  await Promise.resolve();
  controller.abort();
  await cancelled;
  fail(new Error("late fixture rejection"));
  await Promise.resolve();
  expect(vi.getTimerCount()).toBe(0);
});
