/** @vitest-environment jsdom */
import { act, cleanup, render } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { StudioHostRouteBoundary } from "./index";
import type { StudioComposition } from "../index";

vi.mock("react-native", () => ({
  Text: ({ children }: { children: React.ReactNode }) => <span>{children}</span>,
  View: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
}));
afterEach(cleanup);

function connectionFixture(initial: ReturnType<StudioComposition["getConnectionState"]>) {
  let state = initial;
  const listeners = new Set<() => void>();
  return {
    getConnectionState: () => state,
    subscribeConnection(listener: () => void) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    update(value: typeof state) {
      state = value;
      for (const notify of Array.from(listeners)) notify();
    },
  };
}

it("does not mount a missing-host redirect while the authenticated registry is pending", () => {
  const connection = connectionFixture("connecting");
  let registered = false;
  const resolveHost = vi.fn(() => (registered ? "Retained workspace" : "Redirect to Library"));
  function Guard() {
    return <div>{resolveHost()}</div>;
  }
  const view = render(
    <StudioHostRouteBoundary connection={connection}>
      <Guard />
    </StudioHostRouteBoundary>,
  );
  expect(resolveHost).not.toHaveBeenCalled();
  expect(view.container.textContent).toContain("Connecting to the selected Amble host");
  act(() => {
    registered = true;
    connection.update("connected");
  });
  expect(view.container.textContent).toBe("Retained workspace");
  expect(resolveHost).toHaveBeenCalledOnce();
});
it.each(["disconnected", "failed"] as const)(
  "retains the ordinary host guard after %s",
  (state) => {
    const connection = connectionFixture(state);
    const view = render(
      <StudioHostRouteBoundary connection={connection}>
        <div>Existing guard/recovery</div>
      </StudioHostRouteBoundary>,
    );
    expect(view.container.textContent).toBe("Existing guard/recovery");
  },
);
it("keeps ordinary browser host routes unchanged", () => {
  const view = render(
    <StudioHostRouteBoundary connection={null}>
      <div>Ordinary host route</div>
    </StudioHostRouteBoundary>,
  );
  expect(view.container.textContent).toBe("Ordinary host route");
});
