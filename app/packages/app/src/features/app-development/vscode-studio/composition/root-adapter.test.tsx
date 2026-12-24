/** @vitest-environment jsdom */
import { cleanup, render } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { createStudioPresentationLifetime } from "./presentation/lifetime";

const fixture = vi.hoisted(() => ({
  pathname: "/open-project",
  router: { replace: vi.fn() },
  presentation: null as ReturnType<typeof createStudioPresentationLifetime> | null,
}));
vi.mock("expo-router", () => ({
  usePathname: () => fixture.pathname,
  useRouter: () => fixture.router,
}));
vi.mock("./index", () => ({ useStudioComposition: () => null }));
vi.mock("./presentation", () => ({
  useStudioPresentation: () => fixture.presentation,
  StudioPresentationBoundary: () => null,
}));
import { StudioRootAdapter } from "./root-adapter";

function setup() {
  fixture.pathname = "/open-project";
  fixture.router.replace.mockReset();
  const listeners = new Set<(message: unknown) => void>();
  fixture.presentation = createStudioPresentationLifetime({
    ports: {
      sessionId: "panel",
      subscribeMessage(listener) {
        listeners.add(listener);
        listener({
          channel: "amble.studio",
          version: 1,
          sessionId: "panel",
          kind: "initialize",
          visible: true,
          theme: "dark",
          route: "/settings",
        });
        return () => {
          listeners.delete(listener);
        };
      },
      postMessage: vi.fn(),
      setVisible: vi.fn(),
    },
    flushComposerDrafts: async () => {},
    flushFileDrafts: async () => {},
    disposeResources: vi.fn(),
  });
  return {
    emit(route: string) {
      for (const listener of Array.from(listeners))
        listener({
          channel: "amble.studio",
          version: 1,
          sessionId: "panel",
          kind: "navigate",
          route,
        });
    },
  };
}
afterEach(() => {
  cleanup();
  fixture.presentation?.runtime.dispose();
});
it("retains the destination until an asynchronous recovery replacement reaches it", () => {
  setup();
  const view = render(<StudioRootAdapter />);
  expect(fixture.router.replace).toHaveBeenCalledExactlyOnceWith("/settings");
  expect(fixture.presentation!.runtime.getSnapshot().route).toBe("/settings");
  view.rerender(<StudioRootAdapter />);
  expect(fixture.presentation!.runtime.getSnapshot().route).toBe("/settings");
  fixture.pathname = "/settings";
  view.rerender(<StudioRootAdapter />);
  expect(fixture.router.replace).toHaveBeenCalledTimes(1);
  fixture.pathname = "/activity";
  view.rerender(<StudioRootAdapter />);
  expect(fixture.presentation!.runtime.getSnapshot().route).toBe("/activity");
});
it.each(["/activity", "/settings/hosts"])(
  "records %s when a saved destination redirects or is cancelled",
  (outcome) => {
    setup();
    const view = render(<StudioRootAdapter />);
    expect(fixture.presentation!.runtime.getSnapshot().route).toBe("/settings");
    fixture.pathname = outcome;
    view.rerender(<StudioRootAdapter />);
    expect(fixture.presentation!.runtime.getSnapshot().route).toBe(outcome);
  },
);
it("clears a failed navigation request so subsequent choices can be recorded", () => {
  const { emit } = setup();
  fixture.pathname = "/settings";
  const view = render(<StudioRootAdapter />);
  fixture.router.replace.mockImplementationOnce(() => {
    throw new Error("replacement failed");
  });
  expect(() => emit("/activity")).toThrow("replacement failed");
  fixture.pathname = "/history";
  view.rerender(<StudioRootAdapter />);
  expect(fixture.presentation!.runtime.getSnapshot().route).toBe("/history");
});
