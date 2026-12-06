// @vitest-environment jsdom
import { cleanup, render, renderHook } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import type { ReactNode } from "react";
import type { StreamItem } from "@/types/stream";
import type { StreamHistoryRowRevision } from "./strategy";
import type { StreamLayoutItem } from "./layout";
import { useRevisedHistoryRows } from "./history-row-revision";
import { renderStreamRow } from "./stream-row";

// The row skips renders while the renderer keeps its identity, so adapt each test renderer once.
const adaptedRenderers = new WeakMap<
  object,
  (item: StreamItem, layoutItem: StreamLayoutItem) => ReactNode
>();
function adaptRenderer(renderLayout: (layoutItem: StreamLayoutItem) => ReactNode) {
  let adapted = adaptedRenderers.get(renderLayout);
  if (!adapted) {
    adapted = (_item, layoutItem) => renderLayout(layoutItem);
    adaptedRenderers.set(renderLayout, adapted);
  }
  return adapted;
}

function renderHistoryStreamItem(input: {
  item: StreamItem;
  layoutItemById: Map<string, StreamLayoutItem>;
  renderStreamItem: (layoutItem: StreamLayoutItem) => ReactNode;
}): ReactNode {
  return renderStreamRow({
    item: input.item,
    layoutItemById: input.layoutItemById,
    renderStreamItem: adaptRenderer(input.renderStreamItem),
    viewportRef: { current: null },
  });
}
const _renderLiveHeadStreamItem = renderHistoryStreamItem;

afterEach(cleanup);

function message(id: string, text = id): StreamItem {
  return { kind: "assistant_message", id, text, timestamp: new Date(0) };
}

function revision(expanded: string[] = []): StreamHistoryRowRevision {
  return {
    contentById: new Set<string>(),
    displayStateById: new Set(expanded),
    globalDisplayState: false,
  };
}

it("retains expanded row identity through active-history promotion and unrelated expansion", () => {
  const stable = message("expanded");
  const other = message("other");
  const state = revision([stable.id]);
  const { result, rerender } = renderHook(
    ({ items, state: currentState }) => useRevisedHistoryRows(items, currentState),
    { initialProps: { items: [stable, other], state } },
  );
  const initial = result.current;
  let items = [stable, other];
  for (let index = 0; index < 100; index += 1) {
    items = [message(`promoted:${index}`)].concat(items);
    rerender({ items, state });
    expect(result.current.find((item) => item.id === stable.id)).toBe(initial[0]);
  }
  rerender({ items, state: revision([stable.id, other.id]) });
  expect(result.current.find((item) => item.id === stable.id)).toBe(initial[0]);
  expect(result.current.find((item) => item.id === other.id)).not.toBe(initial[1]);
});

it("immediately revises content, expansion, breakpoint and source replacement", () => {
  const original = message("row");
  const state = revision();
  const { result, rerender } = renderHook(
    ({ items, state: currentState }) => useRevisedHistoryRows(items, currentState),
    { initialProps: { items: [original], state } },
  );
  const regular = result.current[0];
  rerender({ items: [original], state: revision([original.id]) });
  const expanded = result.current[0];
  expect(expanded).not.toBe(regular);
  rerender({ items: [original], state });
  expect(result.current[0]).toBe(regular);
  rerender({ items: [original], state: { ...state, globalDisplayState: true } });
  expect(result.current[0]).not.toBe(regular);
  rerender({ items: [original], state: { ...state, contentById: new Set([original.id]) } });
  const contentRevision = result.current[0];
  expect(contentRevision).not.toBe(regular);
  rerender({ items: [original], state: { ...state, contentById: new Set([original.id]) } });
  expect(result.current[0]).not.toBe(contentRevision);
  const replacement = message(original.id, "final content");
  rerender({ items: [replacement], state });
  expect(result.current[0]).not.toBe(regular);
  expect(result.current[0]).toMatchObject({ text: "final content" });
});

it("keeps a mounted row render and unsent edit stable across 100 promoted blocks", () => {
  const item = message("interactive");
  const state = revision([item.id]);
  const row: StreamLayoutItem = {
    item,
    aboveItem: null,
    belowItem: null,
    gapBelow: 0,
    assistantSpacing: "default",
    completedFooter: null,
    toolSequence: "none",
    isFirstInUserGroup: false,
    isLastInUserGroup: false,
    isLastInToolSequence: false,
    frameOrder: "content-then-footer",
    phase: "complete",
  };
  const layoutItemById = new Map([[item.id, row]]);
  const renderStreamItem = vi.fn(() => <input aria-label="Unsent answer" defaultValue="draft" />);
  function Transcript({ items }: { items: StreamItem[] }) {
    const revised = useRevisedHistoryRows(items, state);
    return renderHistoryStreamItem({
      item: revised.find((candidate) => candidate.id === item.id)!,
      layoutItemById,
      renderStreamItem,
    });
  }
  let items = [item];
  const view = render(<Transcript items={items} />);
  const input = view.getByRole("textbox") as HTMLInputElement;
  input.value = "unsent edited answer";
  for (let index = 0; index < 100; index += 1) {
    items = [message(`block:${index}`)].concat(items);
    view.rerender(<Transcript items={items} />);
  }
  expect(renderStreamItem).toHaveBeenCalledTimes(1);
  expect(view.getByRole("textbox")).toBe(input);
  expect(input.value).toBe("unsent edited answer");
});

it("isolates concurrent display variants and targets content revisions to their row", () => {
  const item = message("shared");
  const unrelated = message("unrelated");
  const items = [item, unrelated];
  const states = [
    revision(),
    revision([item.id]),
    { ...revision(), globalDisplayState: true },
    { ...revision([item.id]), globalDisplayState: true },
  ];
  const first = renderHook(({ state }) => useRevisedHistoryRows(items, state), {
    initialProps: { state: states[0]! },
  });
  const second = renderHook(() => useRevisedHistoryRows(items, states[3]!));
  const simultaneous = second.result.current[0];
  const identities: StreamItem[] = [];
  for (const state of states) {
    first.rerender({ state });
    identities.push(first.result.current[0]!);
  }
  expect(new Set(identities).size).toBe(4);
  expect(identities[3]).toBe(simultaneous);
  for (const [index, state] of states.entries()) {
    first.rerender({ state });
    expect(first.result.current[0]).toBe(identities[index]);
  }
  const previous = first.result.current;
  first.rerender({ state: { ...states[3]!, contentById: new Set([item.id]) } });
  expect(first.result.current[0]).not.toBe(previous[0]);
  expect(first.result.current[1]).toBe(previous[1]);
  expect(second.result.current[0]).toBe(simultaneous);
});
