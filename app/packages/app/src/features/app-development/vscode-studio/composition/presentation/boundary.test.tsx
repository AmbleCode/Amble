/** @vitest-environment jsdom */
import { createContext, useContext, useEffect } from "react";
import { act, cleanup, render } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
const fixture = vi.hoisted(() => ({
  listeners: new Set<(message: unknown) => void>(),
  postMessage: vi.fn(),
  dispose: vi.fn(),
  visible: vi.fn(),
  composer: vi.fn(async () => {}),
  files: vi.fn(async () => {}),
}));
vi.mock("../index", () => ({ useStudioComposition: () => studio }));
vi.mock("@/stores/draft-store", () => ({ flushDraftStorePersistence: fixture.composer }));
vi.mock("@/file-pane/editor", () => ({ flushFileDraftPersistence: fixture.files }));
vi.mock("@/appearance/provider", () => ({
  AppearanceColorSchemeContext: createContext(undefined),
}));
import { AppearanceColorSchemeContext } from "@/appearance/provider";
import { RetainedPanelActivity, useRetainedPanelActive } from "@/components/retained-panel";
import { StudioPresentationBoundary, useStudioPresentation } from "./index";
const studio = {
  boot: {
    initial: { sessionId: "panel" },
    api: { postMessage: fixture.postMessage },
    subscribe(listener: (message: unknown) => void) {
      fixture.listeners.add(listener);
      listener({
        channel: "amble.studio",
        version: 1,
        sessionId: "panel",
        kind: "initialize",
        visible: true,
        theme: "dark",
        route: "/open-project",
      });
      return () => {
        fixture.listeners.delete(listener);
      };
    },
  },
  store: { setAppVisible: fixture.visible },
  dispose: fixture.dispose,
};
function Child() {
  const presentation = useStudioPresentation()!;
  const active = useRetainedPanelActive();
  const scheme = useContext(AppearanceColorSchemeContext);
  useEffect(() => presentation.attachNavigator(() => {}), [presentation]);
  return <div data-testid="child" data-active={String(active)} data-scheme={scheme} />;
}
const emit = (message: object) => {
  for (const listener of fixture.listeners)
    listener({ channel: "amble.studio", version: 1, sessionId: "panel", ...message });
};
afterEach(cleanup);
it("keeps the panel lifetime and checkpoint while renderer children recover", async () => {
  const view = render(
    <StudioPresentationBoundary>
      <Child key="first" />
    </StudioPresentationBoundary>,
  );
  act(() => emit({ kind: "theme", theme: "high-contrast-light" }));
  view.rerender(
    <StudioPresentationBoundary>
      <Child key="recovered" />
    </StudioPresentationBoundary>,
  );
  expect(view.getByTestId("child").dataset.scheme).toBe("light");
  expect(fixture.dispose).not.toHaveBeenCalled();
  act(() => emit({ kind: "visibility", visible: false }));
  expect(view.getByTestId("child").dataset.active).toBe("false");
  act(() => emit({ kind: "visibility", visible: true }));
  view.rerender(
    <StudioPresentationBoundary>
      <RetainedPanelActivity active={false}>
        <Child />
      </RetainedPanelActivity>
    </StudioPresentationBoundary>,
  );
  expect(view.getByTestId("child").dataset.active).toBe("false");
  await act(async () =>
    emit({ channel: "amble.studio.persistence", kind: "checkpoint", requestId: "persist_1" }),
  );
  expect(fixture.composer).toHaveBeenCalledTimes(1);
  expect(fixture.files).toHaveBeenCalledTimes(1);
  expect(fixture.postMessage).toHaveBeenCalledWith(expect.objectContaining({ kind: "saved" }));
  act(() => emit({ kind: "dispose" }));
  expect(fixture.dispose).toHaveBeenCalledTimes(1);
});
