/** @vitest-environment jsdom */
import React from "react";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { LocalModelRecommendationResult } from "@getpaseo/protocol/local-model-recommendation";
import { ModelRecommendationSection } from "./surface";

vi.mock("@/runtime/host-features", () => ({ useHostFeature: () => true }));
vi.mock("@/utils/open-external-url", () => ({ openExternalUrl: vi.fn() }));
vi.mock("@/components/ui/button", () => ({
  Button: ({ children, onPress }: React.PropsWithChildren<{ onPress: () => void }>) => (
    <button type="button" onClick={onPress}>
      {children}
    </button>
  ),
}));

const now = Date.parse("2026-10-05T12:00:00.000Z");
const result: LocalModelRecommendationResult = {
  generatedAt: new Date(now).toISOString(),
  expiresAt: new Date(now + 1000).toISOString(),
  hardware: {
    platform: "darwin",
    arch: "arm64",
    cpuCount: 10,
    totalMemoryBytes: 32 * 1024 ** 3,
    freeMemoryBytes: 16 * 1024 ** 3,
    accelerator: "apple-silicon",
    unifiedMemory: true,
  },
  budget: {
    totalMemoryBytes: 32 * 1024 ** 3,
    freeMemoryBytes: 16 * 1024 ** 3,
    budgetBytes: 8 * 1024 ** 3,
    limitedBy: "total",
    totalShare: 0.25,
    freeShare: 0.6,
  },
  recommendations: [],
  fallback: "remote",
  catalogVersion: "granite-4.2-2026-09",
  provisional: true,
};

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(now);
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

async function mount(client: {
  recommendLocalModel: () => Promise<LocalModelRecommendationResult>;
}) {
  const view = render(<ModelRecommendationSection serverId="host" client={client} />);
  await act(async () => {});
  return view;
}

it("refreshes at a normal expiry and disposes the next timer on close", async () => {
  const recommendLocalModel = vi
    .fn()
    .mockResolvedValueOnce(result)
    .mockResolvedValueOnce({ ...result, expiresAt: new Date(now + 2000).toISOString() });
  const view = await mount({ recommendLocalModel });
  await act(async () => vi.advanceTimersByTimeAsync(999));
  expect(recommendLocalModel).toHaveBeenCalledTimes(1);
  await act(async () => vi.advanceTimersByTimeAsync(1));
  expect(recommendLocalModel).toHaveBeenCalledTimes(2);
  expect(recommendLocalModel).toHaveBeenLastCalledWith({ refresh: true });
  view.unmount();
  await vi.advanceTimersByTimeAsync(2000);
  expect(recommendLocalModel).toHaveBeenCalledTimes(2);
});

it("keeps a persistently expired result usable after one automatic refresh", async () => {
  const expired = { ...result, expiresAt: new Date(now - 1000).toISOString() };
  const recommendLocalModel = vi.fn().mockResolvedValue(expired);
  await mount({ recommendLocalModel });
  await act(async () => vi.advanceTimersByTimeAsync(100));
  expect(recommendLocalModel).toHaveBeenCalledTimes(2);
  expect(screen.getByRole("button", { name: "Check again" }).isConnected).toBe(true);
  await act(async () => vi.advanceTimersByTimeAsync(5000));
  expect(recommendLocalModel).toHaveBeenCalledTimes(2);
});

it("allows explicit retry and restores scheduling when the host returns a future expiry", async () => {
  const expired = { ...result, expiresAt: new Date(now - 1000).toISOString() };
  const recommendLocalModel = vi.fn().mockResolvedValue(expired);
  await mount({ recommendLocalModel });
  await act(async () => vi.advanceTimersByTimeAsync(100));
  await act(async () => fireEvent.click(screen.getByRole("button", { name: "Check again" })));
  expect(recommendLocalModel).toHaveBeenCalledTimes(3);
  await act(async () => vi.advanceTimersByTimeAsync(100));
  expect(recommendLocalModel).toHaveBeenCalledTimes(3);
  recommendLocalModel.mockResolvedValue({
    ...result,
    generatedAt: new Date(Date.now()).toISOString(),
    expiresAt: new Date(Date.now() + 1000).toISOString(),
  });
  await act(async () => fireEvent.click(screen.getByRole("button", { name: "Check again" })));
  expect(recommendLocalModel).toHaveBeenCalledTimes(4);
  await act(async () => vi.advanceTimersByTimeAsync(1000));
  expect(recommendLocalModel).toHaveBeenCalledTimes(5);
});

it("shows what fits the graphics card as an estimate", async () => {
  const graphics = {
    gpus: [{ name: "Test card", memoryBytes: 16 * 1024 ** 3 }],
    memoryBytes: 16 * 1024 ** 3,
    fits: [
      { id: "a", label: "Small model", estimatedBytes: 1, fits: true },
      { id: "b", label: "Big model", estimatedBytes: 2, fits: false },
    ],
  };
  await mount({ recommendLocalModel: vi.fn().mockResolvedValue({ ...result, graphics }) });
  expect(screen.queryByText("Graphics card fit (estimate)")).not.toBeNull();
  expect(screen.queryByText(/Test card · 16 GB graphics memory/)).not.toBeNull();
  expect(screen.queryByText("Fits: Small model")).not.toBeNull();
  expect(screen.queryByText(/likely slower: Big model/)).not.toBeNull();
});

it("says unknown, with no number, when graphics memory cannot be read", async () => {
  const graphics = { gpus: [{ name: "Intel graphics" }], fits: [] };
  await mount({ recommendLocalModel: vi.fn().mockResolvedValue({ ...result, graphics }) });
  expect(screen.queryByText("Intel graphics · graphics memory unknown")).not.toBeNull();
});
