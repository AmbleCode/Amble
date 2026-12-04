/** @vitest-environment jsdom */
import { renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { emptyDotsData, type DotChat, type DotsData } from "./model";
import { useBotsRestoring } from "./use-song-restoring";

const saved = (dotId: string, draftId: string, createdAt: number): DotChat => ({
  draftId,
  dotId,
  pageId: null,
  title: "Saved",
  createdAt,
  serverId: "host",
  workspaceId: "workspace",
  agentId: `agent-${draftId}`,
});

function deepFreeze<T>(value: T): T {
  if (value && typeof value === "object") {
    for (const entry of Object.values(value)) deepFreeze(entry);
    Object.freeze(value);
  }
  return value;
}

function data(patch: Partial<DotsData> = {}): DotsData {
  return deepFreeze({
    ...emptyDotsData(),
    dots: [
      { id: "writer", name: "Writer", instructions: "", spaceId: null },
      { id: "editor", name: "Editor", instructions: "", spaceId: null },
    ],
    selectedDotId: "writer",
    tasks: { writer: "An unsent task", editor: "Another unsent task" },
    chats: [saved("writer", "old", 1), saved("writer", "new", 2), saved("editor", "e1", 3)],
    ...patch,
  });
}

type Input = Parameters<typeof useBotsRestoring>[0];
const base = (settle: Input["settle"], patch: Partial<Input> = {}): Input => ({
  ready: true,
  data: data(),
  conversations: {},
  settled: new Set<string>(),
  hostStatus: () => "online",
  settle,
  ...patch,
});

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

describe("useBotsRestoring", () => {
  it("shows the opening state after a reload and settles the newest chat after five seconds", () => {
    const settle = vi.fn();
    const { result } = renderHook(() => useBotsRestoring(base(settle)));
    expect(result.current).toBe(true);
    vi.advanceTimersByTime(4999);
    expect(settle).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    expect(settle).toHaveBeenCalledTimes(1);
    expect(settle.mock.calls[0]![0]).toMatchObject({ dotId: "writer", draftId: "new" });
  });

  it("starts a fresh bound when the person switches to another Bot", () => {
    const settle = vi.fn();
    const { rerender } = renderHook((input: Input) => useBotsRestoring(input), {
      initialProps: base(settle),
    });
    vi.advanceTimersByTime(3000);
    rerender(base(settle, { data: data({ selectedDotId: "editor" }) }));
    vi.advanceTimersByTime(3000);
    // The first Bot's timer was cleared; the second has not reached its bound yet.
    expect(settle).not.toHaveBeenCalled();
    vi.advanceTimersByTime(2000);
    expect(settle).toHaveBeenCalledTimes(1);
    expect(settle.mock.calls[0]![0]).toMatchObject({ dotId: "editor", draftId: "e1" });
  });

  it("stops once the conversation opens and never settles it", () => {
    const settle = vi.fn();
    const { result, rerender } = renderHook((input: Input) => useBotsRestoring(input), {
      initialProps: base(settle),
    });
    rerender(base(settle, { conversations: { writer: { id: "open" } } }));
    expect(result.current).toBe(false);
    vi.advanceTimersByTime(10_000);
    expect(settle).not.toHaveBeenCalled();
  });

  it("is not restoring before the saved data is ready, on a page, or without a saved chat", () => {
    const settle = vi.fn();
    for (const input of [
      base(settle, { ready: false }),
      base(settle, { data: data({ selectedPageId: "page" }) }),
      base(settle, { data: data({ chats: [] }) }),
      base(settle, { settled: new Set(["writer:new"]) }),
    ]) {
      const { result, unmount } = renderHook(() => useBotsRestoring(input));
      expect(result.current).toBe(false);
      unmount();
    }
    vi.advanceTimersByTime(10_000);
    expect(settle).not.toHaveBeenCalled();
  });

  it("clears its bound when the screen goes away", () => {
    const settle = vi.fn();
    const { unmount } = renderHook(() => useBotsRestoring(base(settle)));
    unmount();
    vi.advanceTimersByTime(10_000);
    expect(settle).not.toHaveBeenCalled();
  });

  it("never touches an unsent draft while a saved chat restores", () => {
    const settle = vi.fn();
    const input = base(settle);
    renderHook(() => useBotsRestoring(input));
    vi.advanceTimersByTime(5000);
    // The saved data is frozen: any write to a draft would have thrown.
    expect(input.data.tasks).toEqual({ writer: "An unsent task", editor: "Another unsent task" });
    expect(Object.keys(settle.mock.calls[0]![0])).not.toContain("tasks");
  });
});
