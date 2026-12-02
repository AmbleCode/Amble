/** @vitest-environment jsdom */
import { act, cleanup, render } from "@testing-library/react";
import { afterEach, expect, test, vi } from "vitest";
const fixture = vi.hoisted(() => ({ message: null as null | ((message: unknown) => void) }));
vi.mock("./surface", () => ({
  ViewportSurface: (props: { onDocumentMessage(message: unknown): void }) => {
    fixture.message = props.onDocumentMessage;
    return null;
  },
}));
vi.mock("./zoom-controls", () => ({ LayoutZoomControls: () => null }));
vi.mock("./native-document", () => ({ nativeLayoutDocument: vi.fn() }));
const { OfficeLayoutView } = await vi.importActual<typeof import("./view")>("./view.tsx");
afterEach(cleanup);
test("native ready metadata is rejected after hide while current reactivation accepts it", () => {
  const onPages = vi.fn(),
    bytes = new Uint8Array([1]);
  const view = render(
    <OfficeLayoutView bytes={bytes} format="PPT" slide={1} enabled onPages={onPages} />,
  );
  const ready = { type: "layout.ready", scale: 1, pages: 2, partial: 0 };
  act(() => fixture.message!(ready));
  expect(onPages).toHaveBeenCalledExactlyOnceWith(2);
  const old = fixture.message!;
  view.rerender(
    <OfficeLayoutView bytes={bytes} format="PPT" slide={1} enabled={false} onPages={onPages} />,
  );
  act(() => {
    old({ ...ready, pages: 1 });
    fixture.message!({ ...ready, pages: 1 });
  });
  expect(onPages).toHaveBeenCalledTimes(1);
  view.rerender(
    <OfficeLayoutView bytes={bytes} format="PPT" slide={1} enabled onPages={onPages} />,
  );
  act(() => fixture.message!(ready));
  expect(onPages).toHaveBeenCalledTimes(2);
});
