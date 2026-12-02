/** @vitest-environment jsdom */
import React, { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { DocumentSheet } from "./document-sheet.native";

const fixture = vi.hoisted(() => ({
  change: null as ((index: number) => void) | null,
  back: null as (() => boolean) | null,
  dismissOnClose: true,
  present: vi.fn(),
  dismiss: vi.fn(),
  close: vi.fn(),
  snap: vi.fn(),
}));
vi.mock("react-native", () => ({
  View: ({ children }: { children?: React.ReactNode }) => <div>{children}</div>,
}));
vi.mock("react-native-unistyles", () => ({
  StyleSheet: {
    create: (fn: (theme: unknown) => unknown) => fn({ spacing: { 2: 8, 3: 12, 4: 16 } }),
  },
}));
vi.mock("react-native-safe-area-context", () => ({ useSafeAreaInsets: () => ({ bottom: 20 }) }));
vi.mock("@/components/adaptive-modal-sheet", () => ({
  SheetBackground: () => null,
  SheetHandle: () => null,
  SheetHeaderView: ({ onClose }: { onClose(): void }) => (
    <button type="button" onClick={onClose}>
      Close header
    </button>
  ),
}));
vi.mock("@/components/ui/isolated-bottom-sheet-modal", async () => {
  const { forwardRef, useImperativeHandle } = await import("react");
  return {
    IsolatedBottomSheetModal: forwardRef(function Sheet(
      {
        children,
        onChange,
        enableDismissOnClose,
      }: {
        children?: React.ReactNode;
        onChange(index: number): void;
        enableDismissOnClose: boolean;
      },
      ref,
    ) {
      fixture.change = onChange;
      fixture.dismissOnClose = enableDismissOnClose;
      useImperativeHandle(ref, () => ({
        present: fixture.present,
        dismiss: fixture.dismiss,
        close: fixture.close,
        snapToIndex: fixture.snap,
      }));
      return <div>{children}</div>;
    }),
    SheetVisibleFrame: ({
      children,
      footer,
    }: {
      children?: React.ReactNode;
      footer?: React.ReactNode;
    }) => (
      <div>
        {children}
        {footer}
      </div>
    ),
    systemBackPress: {
      subscribe: (handler: () => boolean) => {
        fixture.back = handler;
        return () => {
          fixture.back = null;
        };
      },
    },
  };
});

let root: Root | null;
let container: HTMLDivElement;
beforeEach(() => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
  fixture.present.mockImplementation(() => fixture.change?.(0));
  fixture.close.mockImplementation(() => fixture.change?.(-1));
});
afterEach(async () => {
  await act(async () => root?.unmount());
  root = null;
  container.remove();
  vi.clearAllMocks();
  fixture.change = null;
  fixture.back = null;
});
const HEADER = { title: "AGENTS.md" };
const FOOTER = <span>Footer</span>;
async function mount(onClose: () => Promise<boolean>, active = true) {
  await act(async () =>
    root!.render(
      <DocumentSheet header={HEADER} footer={FOOTER} active={active} onClose={onClose}>
        <textarea defaultValue="unsaved instruction draft" />
      </DocumentSheet>,
    ),
  );
}

test("native drag/backdrop close keeps the same editor when its guard is cancelled", async () => {
  const close = vi.fn(async () => false);
  await mount(close);
  const editor = container.querySelector("textarea");
  expect(fixture.dismissOnClose).toBe(false);
  await act(async () => fixture.change?.(-1));
  expect(close).toHaveBeenCalledOnce();
  expect(fixture.snap).toHaveBeenCalledWith(0);
  expect(container.querySelector("textarea")).toBe(editor);
  expect(editor?.value).toBe("unsaved instruction draft");
});

test("native Back uses the guarded close and inactive editors release Back", async () => {
  const close = vi.fn(async () => false);
  await mount(close);
  await act(async () => {
    expect(fixture.back?.()).toBe(true);
  });
  expect(close).toHaveBeenCalledOnce();
  await mount(close, false);
  expect(fixture.back).toBeNull();
});

test("accepted close does not restore the sheet; unmount dismisses its native layer", async () => {
  await mount(async () => true);
  await act(async () => fixture.change?.(-1));
  expect(fixture.snap).not.toHaveBeenCalled();
  await act(async () => root!.unmount());
  root = null;
  expect(fixture.dismiss).toHaveBeenCalledOnce();
});

test("a late cancelled close cannot restore an editor after its scope unmounts", async () => {
  let finish!: (closed: boolean) => void;
  const pending = new Promise<boolean>((resolve) => {
    finish = resolve;
  });
  await mount(() => pending);
  await act(async () => fixture.change?.(-1));
  await act(async () => root!.unmount());
  root = null;
  await act(async () => {
    finish(false);
    await pending;
  });
  expect(fixture.snap).not.toHaveBeenCalled();
});
