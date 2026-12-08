// @vitest-environment jsdom
import { createContext, useCallback, useContext, useEffect, useState } from "react";
import { cleanup, fireEvent, render } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import type { ReactNode } from "react";
import type { StreamItem } from "@/types/stream";
import type { StreamLayoutItem } from "./layout";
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
const renderLiveHeadStreamItem = renderHistoryStreamItem;

afterEach(cleanup);

function message(text: string): StreamItem {
  return { kind: "assistant_message", id: "block:1", text, timestamp: new Date(0) };
}

function layout(item: StreamItem, phase: StreamLayoutItem["phase"]): StreamLayoutItem {
  return {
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
    phase,
  };
}

it("preserves mounted content and state when a live block moves to history", () => {
  const mounted = vi.fn();
  const unmounted = vi.fn();
  function Content({ row }: { row: StreamLayoutItem }) {
    const [value, setValue] = useState(0);
    const increment = useCallback(() => setValue((current) => current + 1), []);
    useEffect(() => {
      mounted();
      return unmounted;
    }, []);
    return <button type="button" onClick={increment}>{`${row.phase}:${value}`}</button>;
  }
  const renderStreamItem = (row: StreamLayoutItem) => <Content row={row} />;
  const item = message("growing");
  const live = layout(item, "streaming");
  const complete = layout(item, "complete");
  const view = render(
    renderLiveHeadStreamItem({
      item,
      layoutItemById: new Map([[item.id, live]]),
      renderStreamItem,
    }),
  );
  fireEvent.click(view.getByRole("button"));
  const button = view.getByRole("button");
  view.rerender(
    renderHistoryStreamItem({
      item,
      layoutItemById: new Map([[item.id, complete]]),
      renderStreamItem,
    }),
  );
  expect(view.getByRole("button")).toBe(button);
  expect(button.textContent).toBe("complete:1");
  expect(mounted).toHaveBeenCalledTimes(1);
  expect(unmounted).not.toHaveBeenCalled();
});

it("skips unchanged live rows but updates changed text, layout, revision and renderer", () => {
  const renderStreamItem = vi.fn((row: StreamLayoutItem) => (
    <span>{`${row.item.kind === "assistant_message" ? row.item.text : ""}:${row.phase}`}</span>
  ));
  let item = message("first");
  let row = layout(item, "streaming");
  const tree = () =>
    renderLiveHeadStreamItem({
      item,
      layoutItemById: new Map([[item.id, row]]),
      renderStreamItem,
    });
  const view = render(tree());
  view.rerender(tree());
  expect(renderStreamItem).toHaveBeenCalledTimes(1);
  item = message("updated");
  row = layout(item, "streaming");
  view.rerender(tree());
  expect(view.container.textContent).toBe("updated:streaming");
  row = layout(item, "complete");
  view.rerender(tree());
  expect(view.container.textContent).toBe("updated:complete");
  item = { ...item };
  view.rerender(tree());
  expect(renderStreamItem).toHaveBeenCalledTimes(4);
  view.rerender(
    renderLiveHeadStreamItem({
      item,
      layoutItemById: new Map([[item.id, row]]),
      renderStreamItem: () => <span>new renderer</span>,
    }),
  );
  expect(view.container.textContent).toBe("new renderer");
});

it("does not render a row missing from the current layout", () => {
  const renderStreamItem = vi.fn();
  const input = { item: message("text"), layoutItemById: new Map(), renderStreamItem };
  expect(renderHistoryStreamItem(input)).toBeNull();
  expect(renderLiveHeadStreamItem(input)).toBeNull();
  expect(renderStreamItem).not.toHaveBeenCalled();
});

it("updates descendant context even when the row props are unchanged", () => {
  const Context = createContext("initial");
  function Content() {
    return <span>{useContext(Context)}</span>;
  }
  const item = message("text");
  const row = renderLiveHeadStreamItem({
    item,
    layoutItemById: new Map([[item.id, layout(item, "streaming")]]),
    renderStreamItem: () => <Content />,
  });
  const view = render(<Context.Provider value="initial">{row}</Context.Provider>);
  view.rerender(<Context.Provider value="updated">{row}</Context.Provider>);
  expect(view.container.textContent).toBe("updated");
});
