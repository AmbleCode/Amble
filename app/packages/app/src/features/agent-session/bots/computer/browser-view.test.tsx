// @vitest-environment jsdom
import { act, renderHook } from "@testing-library/react";
import { expect, test, vi } from "vitest";
import { useBotsBrowserView } from "./browser-view";

vi.mock("../device-store", () => ({ dotsRepository: {} }));
vi.mock("./adapters", () => ({ botsDeviceBrowsers: {} }));
vi.mock("../actions", () => ({ setComputerBinding: () => undefined }));
vi.mock("../host-capabilities", () => ({ supportsBotsLiveBrowser: () => false }));
vi.mock("./resolve-computer", () => ({ resolveDotComputerServerId: () => null }));

const selection = { dotId: "scout", draftId: "draft" };

function mount() {
  const closePage = vi.fn();
  const view = renderHook(({ open }) => useBotsBrowserView(selection, { open, close: closePage }), {
    initialProps: { open: false },
  });
  return { ...view, closePage };
}

test("a page opening beside the chat takes the Computer pane's place", () => {
  const { result, rerender, closePage } = mount();
  act(() => result.current.show("scout"));
  expect(result.current.open).toBe(true);
  closePage.mockClear();
  rerender({ open: true });
  expect(result.current.open).toBe(false);
  expect(closePage).not.toHaveBeenCalled();
});

test("opening the Computer pane takes the open page's place", () => {
  const { result, rerender, closePage } = mount();
  rerender({ open: true });
  act(() => result.current.show("scout"));
  expect(closePage).toHaveBeenCalledTimes(1);
  expect(result.current.open).toBe(true);
});

test("keeps one companion view at a time: computer, terminal, files", () => {
  const { result } = mount();
  act(() => result.current.showFiles("scout"));
  expect(result.current.filesOpen).toBe(true);
  expect(result.current.open).toBe(false);
  act(() => result.current.toggle("scout"));
  expect(result.current.open).toBe(true);
  expect(result.current.filesOpen).toBe(false);
  act(() => result.current.toggle("scout"));
  expect(result.current.open).toBe(false);
  act(() =>
    result.current.openView("scout", { kind: "computer", tab: "terminal", terminalId: "term-2" }),
  );
  expect(result.current.open).toBe(true);
  expect(result.current.tab).toBe("terminal");
  expect(result.current.terminalId).toBe("term-2");
  expect(result.current.filesOpen).toBe(false);
  act(() => result.current.setTab("screen"));
  expect(result.current.tab).toBe("screen");
  act(() => result.current.toggleFiles("scout"));
  expect(result.current.filesOpen).toBe(true);
  expect(result.current.open).toBe(false);
  act(() => result.current.close());
  expect(result.current.filesOpen).toBe(false);
  expect(result.current.view).toBeNull();
});
