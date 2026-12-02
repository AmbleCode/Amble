import { expect, test, vi } from "vitest";
import type * as vscode from "vscode";
import { createStudioViewSurface } from "./index";

test("moving/hiding the native view retains its surface; native disposal retires only its owner", () => {
  let visibility!: () => void;
  let closed!: () => void;
  const unregister = vi.fn();
  const show = vi.fn();
  const view = {
    visible: true,
    webview: {},
    show,
    onDidDispose: (listener: () => void) => {
      closed = listener;
      return { dispose: unregister };
    },
    onDidChangeVisibility: (listener: () => void) => {
      visibility = listener;
      return { dispose() {} };
    },
  };
  const surface = createStudioViewSurface(view as unknown as vscode.WebviewView);
  const release = vi.fn();
  const observed: boolean[] = [];
  surface.onDidDispose(release);
  surface.onDidChangeViewState(() => observed.push(surface.visible));
  surface.reveal(undefined, true);
  expect(show).toHaveBeenCalledWith(true);
  view.visible = false;
  visibility();
  view.visible = true;
  visibility();
  expect(observed).toEqual([false, true]);
  expect(release).not.toHaveBeenCalled();
  expect(surface.webview).toBe(view.webview);
  closed();
  surface.dispose();
  surface.reveal();
  expect(release).toHaveBeenCalledOnce();
  expect(unregister).toHaveBeenCalledOnce();
  expect(show).toHaveBeenCalledOnce();
});
