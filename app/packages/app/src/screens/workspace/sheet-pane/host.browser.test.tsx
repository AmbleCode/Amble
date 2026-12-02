import { act } from "react";
import { createRoot } from "react-dom/client";
import { expect, it } from "vitest";
import { useOptionalSheetPaneBridge, useSheetPaneBridge } from "./host";

// The Bots conversation embeds the agent panel on a screen with no workspace, so no
// SheetPaneHostProvider (and none of the other workspace-only providers) sits above the Subagents
// track. Opening Bots used to throw "Invariant failed" from here.
function mount(node: React.ReactElement) {
  const container = document.createElement("div");
  document.body.append(container);
  const root = createRoot(container);
  return {
    render: () => act(async () => root.render(node)),
    cleanup: () => {
      root.unmount();
      container.remove();
    },
  };
}

const seen: unknown[] = [];

function OptionalProbe() {
  seen.push(useOptionalSheetPaneBridge());
  return null;
}

function RequiredProbe() {
  useSheetPaneBridge();
  return null;
}

it("the optional bridge is null, not a crash, with no workspace providers around it", async () => {
  seen.length = 0;
  const view = mount(<OptionalProbe />);
  try {
    await view.render();
    expect(seen.length).toBeGreaterThan(0);
    expect(seen.every((bridge) => bridge === null)).toBe(true);
  } finally {
    view.cleanup();
  }
});

it("the required bridge still asserts a host where sheets are opened", async () => {
  const view = mount(<RequiredProbe />);
  const errors: unknown[] = [];
  const onError = (event: ErrorEvent) => {
    errors.push(event.error);
    event.preventDefault();
  };
  window.addEventListener("error", onError);
  try {
    try {
      await view.render();
    } catch (error) {
      errors.push(error);
    }
    expect(errors.length).toBeGreaterThan(0);
  } finally {
    window.removeEventListener("error", onError);
    view.cleanup();
  }
});
