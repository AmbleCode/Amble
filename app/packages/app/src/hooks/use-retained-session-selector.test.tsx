// @vitest-environment jsdom
import { act, cleanup, render } from "@testing-library/react";
import { afterEach, expect, test, vi } from "vitest";
import { RetainedPanelActivity } from "@/components/retained-panel";
import { useSessionStore } from "@/stores/session-store";
import { useRetainedSessionSelector } from "./use-retained-session-selector";

vi.mock("@/stores/session-store", async () => {
  const { create } = await import("zustand");
  return {
    useSessionStore: create(() => ({
      sessions: { a: { clientGeneration: 0 }, b: { clientGeneration: 20 } },
    })),
  };
});
afterEach(cleanup);

test("hidden presentation skips selection and renders, catches up immediately and retains local draft", () => {
  const select = vi.fn(
    (state: ReturnType<typeof useSessionStore.getState>) => state.sessions.a?.clientGeneration ?? 0,
  );
  let renders = 0;
  function Content() {
    const value = useRetainedSessionSelector("a", select);
    renders++;
    return (
      <>
        <span data-testid="value">{value}</span>
        <input defaultValue="saved draft" />
      </>
    );
  }
  const view = render(
    <RetainedPanelActivity active>
      <Content />
    </RetainedPanelActivity>,
  );
  const input = view.container.querySelector("input");
  view.rerender(
    <RetainedPanelActivity active={false}>
      <Content />
    </RetainedPanelActivity>,
  );
  const hiddenRenders = renders,
    hiddenSelections = select.mock.calls.length;
  for (let generation = 1; generation <= 100; generation++) {
    act(() =>
      useSessionStore.setState(({ sessions }) => ({
        sessions: {
          ...sessions,
          a: { ...sessions.a!, clientGeneration: generation },
        },
      })),
    );
  }
  expect(renders).toBe(hiddenRenders);
  expect(select).toHaveBeenCalledTimes(hiddenSelections);
  expect(view.getByTestId("value").textContent).toBe("0");
  view.rerender(
    <RetainedPanelActivity active>
      <Content />
    </RetainedPanelActivity>,
  );
  expect(view.getByTestId("value").textContent).toBe("100");
  expect(view.container.querySelector("input")).toBe(input);
  expect(input?.value).toBe("saved draft");
  act(() =>
    useSessionStore.setState(({ sessions }) => ({
      sessions: {
        ...sessions,
        a: { ...sessions.a!, clientGeneration: 101 },
      },
    })),
  );
  expect(view.getByTestId("value").textContent).toBe("101");
});

test("a hidden ancestor wins over an active child and changing scope never returns another host's value", () => {
  function Content({ host }: { host: string }) {
    const value = useRetainedSessionSelector(
      host,
      (state) => state.sessions[host]?.clientGeneration ?? 0,
    );
    return <span data-testid="value">{value}</span>;
  }
  const tree = (host: string) => (
    <RetainedPanelActivity active={false}>
      <RetainedPanelActivity active>
        <Content host={host} />
      </RetainedPanelActivity>
    </RetainedPanelActivity>
  );
  const view = render(tree("a"));
  const original = view.getByTestId("value").textContent;
  act(() =>
    useSessionStore.setState(({ sessions }) => ({
      sessions: {
        ...sessions,
        a: { ...sessions.a!, clientGeneration: 500 },
      },
    })),
  );
  expect(view.getByTestId("value").textContent).toBe(original);
  view.rerender(tree("b"));
  expect(view.getByTestId("value").textContent).toBe("20");
});
