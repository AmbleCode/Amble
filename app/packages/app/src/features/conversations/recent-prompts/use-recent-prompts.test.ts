/**
 * @vitest-environment jsdom
 */
import { act, renderHook } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { createUserMessage, type StreamItem } from "@/types/stream";
import { resetStarredPromptsStoreForTest } from "./starred-store";
import {
  useRecentPrompts,
  type RecentPromptsScope,
  type UseRecentPromptsOptions,
} from "./use-recent-prompts";

const AT = new Date("2024-01-01T00:00:00.000Z");

function prompt(id: string, text: string): StreamItem {
  return createUserMessage({ id, text, timestamp: AT });
}

interface Harness {
  options: UseRecentPromptsOptions;
  readTimeline: ReturnType<typeof vi.fn>;
  readDraft: ReturnType<typeof vi.fn>;
  replaceDraft: ReturnType<typeof vi.fn>;
  focus: ReturnType<typeof vi.fn>;
}

function createHarness(overrides: Partial<UseRecentPromptsOptions> = {}): Harness {
  const readTimeline = vi.fn((_scope: RecentPromptsScope): StreamItem[] => [
    prompt("p1", "first"),
    prompt("p2", "second"),
  ]);
  const readDraft = vi.fn((): string => "existing draft");
  const replaceDraft = vi.fn((_text: string): void => {});
  const focus = vi.fn((): void => {});
  const options: UseRecentPromptsOptions = {
    serverId: "host-a",
    agentId: "agent-a",
    enabled: true,
    readTimelineItems: readTimeline,
    readDraft,
    replaceDraft,
    focus,
    ...overrides,
  };
  return { options, readTimeline, readDraft, replaceDraft, focus };
}

function renderController(options: UseRecentPromptsOptions) {
  return renderHook((props: UseRecentPromptsOptions) => useRecentPrompts(props), {
    initialProps: options,
  });
}

describe("useRecentPrompts", () => {
  beforeEach(() => {
    resetStarredPromptsStoreForTest();
  });
  it("reads the scoped timeline on open only, newest-first, and never on plain rerenders", () => {
    const harness = createHarness();
    const { result, rerender } = renderController(harness.options);

    expect(result.current.isOpen).toBe(false);
    expect(harness.readTimeline).not.toHaveBeenCalled();

    act(() => result.current.open());

    expect(harness.readTimeline).toHaveBeenCalledTimes(1);
    expect(harness.readTimeline).toHaveBeenCalledWith({ serverId: "host-a", agentId: "agent-a" });
    expect(result.current.items.map((item) => item.text)).toEqual(["second", "first"]);

    rerender({ ...harness.options });

    expect(harness.readTimeline).toHaveBeenCalledTimes(1);
  });

  it("appends the prompt to the latest draft and focuses instead of sending", () => {
    const harness = createHarness();
    const { result } = renderController(harness.options);

    act(() => result.current.open());
    harness.readDraft.mockReturnValue("latest draft");
    act(() => result.current.selectPrompt("p1"));

    expect(harness.replaceDraft).toHaveBeenCalledTimes(1);
    expect(harness.replaceDraft).toHaveBeenCalledWith("latest draft\n\nfirst");
    expect(harness.focus).toHaveBeenCalledTimes(1);
    expect(result.current.isOpen).toBe(false);

    const controllerKeys = Object.keys(result.current);
    expect(controllerKeys).not.toContain("send");
    expect(controllerKeys).not.toContain("submit");
  });

  it("rejects a selection stale after leaving the scope and returning (A -> B -> A)", () => {
    const harness = createHarness();
    const { result, rerender } = renderController(harness.options);

    act(() => result.current.open());
    const staleSelect = result.current.selectPrompt;

    rerender({ ...harness.options, serverId: "host-b", agentId: "agent-b" });
    rerender({ ...harness.options, serverId: "host-a", agentId: "agent-a" });
    act(() => staleSelect("p1"));

    expect(harness.replaceDraft).not.toHaveBeenCalled();
    expect(harness.focus).not.toHaveBeenCalled();
  });

  it("rejects a selection captured while open once the input becomes locked", () => {
    const harness = createHarness();
    const { result, rerender } = renderController(harness.options);

    act(() => result.current.open());
    const staleSelect = result.current.selectPrompt;

    rerender({ ...harness.options, enabled: false });
    act(() => staleSelect("p1"));

    expect(harness.replaceDraft).not.toHaveBeenCalled();
    expect(result.current.isOpen).toBe(false);
  });

  it("rejects a selection captured before close and before unmount", () => {
    const first = createHarness();
    const firstRender = renderController(first.options);
    act(() => firstRender.result.current.open());
    const beforeClose = firstRender.result.current.selectPrompt;
    act(() => firstRender.result.current.close());
    act(() => beforeClose("p1"));
    expect(first.replaceDraft).not.toHaveBeenCalled();

    const second = createHarness();
    const secondRender = renderController(second.options);
    act(() => secondRender.result.current.open());
    const beforeUnmount = secondRender.result.current.selectPrompt;
    secondRender.unmount();
    act(() => beforeUnmount("p1"));
    expect(second.replaceDraft).not.toHaveBeenCalled();
  });

  it("cannot open and does not read the timeline while disabled", () => {
    const harness = createHarness({ enabled: false });
    const { result } = renderController(harness.options);

    act(() => result.current.open());

    expect(result.current.isOpen).toBe(false);
    expect(harness.readTimeline).not.toHaveBeenCalled();
  });

  it("opens to the empty state and ignores unknown prompt ids", () => {
    const harness = createHarness();
    harness.readTimeline.mockReturnValue([]);
    const { result } = renderController(harness.options);

    act(() => result.current.open());

    expect(result.current.isOpen).toBe(true);
    expect(result.current.items).toEqual([]);

    act(() => result.current.selectPrompt("missing"));

    expect(harness.replaceDraft).not.toHaveBeenCalled();
  });

  it("pins starred prompts at the top, stars drafts, and merges cross-chat remote history", async () => {
    const fetchRemotePrompts = vi.fn(async () => [
      {
        id: "remote-1",
        text: "Check CI logs across repos",
        excerpt: "Check CI logs across repos",
        createdAt: 1_000,
        agentId: "agent-other",
        workspaceId: "ws-1",
      },
    ]);
    const harness = createHarness({
      workspaceId: "ws-1",
      readAllPrompts: () => [],
      fetchRemotePrompts,
    });
    const { result } = renderController(harness.options);

    await act(async () => {
      result.current.open();
      await Promise.resolve();
    });

    expect(fetchRemotePrompts).toHaveBeenCalledWith("all");
    expect(result.current.items.map((item) => item.text)).toContain("Check CI logs across repos");

    act(() => {
      expect(result.current.starDraft()).toBe(true);
    });
    expect(result.current.items[0]).toMatchObject({
      text: "existing draft",
      section: "starred",
    });

    act(() => {
      result.current.toggleStar(result.current.items[0]!);
    });
    expect(
      result.current.items.some((item) => item.text === "existing draft" && item.starredId),
    ).toBe(false);
  });
});
