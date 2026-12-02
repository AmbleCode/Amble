// Modified by Amble Contributors. See app/MODIFICATIONS.md.
// @vitest-environment jsdom
import React, { act, createRef } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { BottomSheetScope } from "@/components/ui/bottom-sheet-scope";
import { EditingTextInput } from "./text-input.native";
import type { EditingTextInputHandle } from "./types";
import { KeyboardController } from "react-native-keyboard-controller";

const bottomSheetTextInputRender = vi.hoisted(() => vi.fn());
vi.mock("react-native-keyboard-controller", () => ({
  KeyboardController: { dismiss: vi.fn(async () => {}) },
}));

vi.mock("@gorhom/bottom-sheet", async () => {
  const ReactModule = await import("react");
  return {
    BottomSheetTextInput: ReactModule.forwardRef<HTMLInputElement, Record<string, unknown>>(
      (props, ref) => {
        bottomSheetTextInputRender(props);
        return ReactModule.createElement("input", {
          ...props,
          ref,
          "data-bottom-sheet-input": true,
        });
      },
    ),
  };
});

vi.mock("@mattermost/react-native-paste-input", async () => {
  const ReactModule = await import("react");
  return {
    default: ReactModule.forwardRef<HTMLInputElement, Record<string, unknown>>((props, ref) =>
      ReactModule.createElement("input", { ...props, ref }),
    ),
  };
});

let container: HTMLDivElement | null = null;
let root: Root | null = null;

beforeEach(() => {
  bottomSheetTextInputRender.mockClear();
  vi.mocked(KeyboardController.dismiss).mockClear();
  container = document.createElement("div");
  document.body.appendChild(container);
  root = createRoot(container);
});

afterEach(() => {
  if (root && container) {
    act(() => {
      root?.unmount();
    });
    container.remove();
  }
  root = null;
  container = null;
});

function noop() {}

function createHandleRecorder() {
  const handleRef = createRef<EditingTextInputHandle>();
  const received: (EditingTextInputHandle | null)[] = [];
  function assignHandle(handle: EditingTextInputHandle | null) {
    received.push(handle);
    handleRef.current = handle;
  }
  return { handleRef, received, assignHandle };
}

const attachNoContentDrag = () => () => {};

describe("EditingTextInputNative", () => {
  it("restores selection without replacing the native buffer or editing handle", () => {
    const handleRef = createRef<EditingTextInputHandle>();
    act(() =>
      root?.render(<EditingTextInput ref={handleRef} initialValue="retained draft" multiline />),
    );
    const input = container?.querySelector("textarea");
    if (!input) throw new Error("Expected native editing surface");
    const setSelection = vi.fn();
    Object.assign(input, { setSelection });
    const handle = handleRef.current;
    act(() => handle?.setSelection({ start: 2, end: 7 }));
    expect(setSelection).toHaveBeenCalledWith(2, 7);
    expect(handleRef.current).toBe(handle);
    expect(handle?.getText()).toBe("retained draft");
  });
  it("uses the bottom-sheet input only inside a bottom sheet", () => {
    act(() => {
      root?.render(
        <>
          <EditingTextInput testID="outside" />
          <BottomSheetScope attachContentDrag={attachNoContentDrag}>
            <EditingTextInput testID="inside" />
          </BottomSheetScope>
        </>,
      );
    });

    expect(
      container?.querySelector('[data-testid="outside"]')?.getAttribute("data-bottom-sheet-input"),
    ).toBeNull();
    expect(bottomSheetTextInputRender).toHaveBeenCalledOnce();
    expect(bottomSheetTextInputRender.mock.calls[0]?.[0]).toMatchObject({ testID: "inside" });
  });

  it("keeps its editing handle and selection when native editing rerenders the leaf", () => {
    const { handleRef, received, assignHandle } = createHandleRecorder();
    act(() =>
      root?.render(<EditingTextInput ref={assignHandle} initialValue="initial" multiline />),
    );
    const input = container?.querySelector("textarea");
    if (!input) throw new Error("Expected native editing surface");
    const handle = handleRef.current;
    act(() => {
      handle?.focus();
      const setValue = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value")?.set;
      if (!setValue) throw new Error("Expected input value setter");
      setValue.call(input, "native edit");
      input.setSelectionRange(2, 5);
      input.dispatchEvent(new InputEvent("input", { bubbles: true, data: "native edit" }));
    });
    expect(handleRef.current).toBe(handle);
    expect(received).toEqual([handle]);
    expect(handle?.getText()).toBe("native edit");
    expect([input.selectionStart, input.selectionEnd]).toEqual([2, 5]);
    expect(document.activeElement).toBe(input);
    act(() => root?.unmount());
    root = null;
    expect(received).toEqual([handle, null]);
  });

  it("clears text via clear() when replaceText receives an empty string", () => {
    const handleRef = createRef<EditingTextInputHandle>();

    act(() => {
      root?.render(<EditingTextInput ref={handleRef} initialValue="initial" onChangeText={noop} />);
    });

    expect(handleRef.current?.getText()).toBe("initial");

    act(() => {
      handleRef.current?.replaceText("");
    });

    expect(handleRef.current?.getText()).toBe("");
  });

  it("replaces the native input when resetting the editor", () => {
    const handleRef = createRef<EditingTextInputHandle>();

    act(() => {
      root?.render(
        <EditingTextInput
          ref={handleRef}
          initialValue="line one\nline two\nline three"
          onChangeText={noop}
        />,
      );
    });
    const grownInput = container?.querySelector("input");
    const handle = handleRef.current;

    act(() => {
      handleRef.current?.reset();
    });

    expect(container?.querySelector("input")).not.toBe(grownInput);
    expect(handleRef.current).toBe(handle);
  });

  it("restores focus after replacing a reset native input", () => {
    const handleRef = createRef<EditingTextInputHandle>();

    act(() => {
      root?.render(<EditingTextInput ref={handleRef} initialValue="message" />);
    });
    const originalInput = container?.querySelector("input");
    if (!originalInput) throw new Error("Expected native input");
    Object.assign(originalInput, { isFocused: () => true });
    originalInput.focus();

    act(() => {
      handleRef.current?.reset();
    });

    expect(document.activeElement).toBe(container?.querySelector("input"));
  });

  it("focuses the replacement input when focus is requested before an editor reset remounts", () => {
    const handleRef = createRef<EditingTextInputHandle>();

    act(() => {
      root?.render(<EditingTextInput ref={handleRef} initialValue="stale" />);
    });
    const originalInput = container?.querySelector("input");
    if (!originalInput) throw new Error("Expected native input");
    const originalFocus = vi.spyOn(originalInput, "focus");

    act(() => {
      handleRef.current?.reset();
      handleRef.current?.focus();
    });

    const replacementInput = container?.querySelector("input");
    expect(replacementInput).not.toBe(originalInput);
    expect(originalFocus).not.toHaveBeenCalled();
    expect(document.activeElement).toBe(replacementInput);
  });

  it("drops a pending focus restore when blur is requested before an editor reset remounts", () => {
    const handleRef = createRef<EditingTextInputHandle>();

    act(() => {
      root?.render(<EditingTextInput ref={handleRef} initialValue="stale" />);
    });
    const originalInput = container?.querySelector("input");
    if (!originalInput) throw new Error("Expected native input");
    Object.assign(originalInput, { isFocused: () => true });
    originalInput.focus();

    act(() => {
      handleRef.current?.reset();
      handleRef.current?.blur();
    });

    expect(document.activeElement).not.toBe(container?.querySelector("input"));
  });

  it.each([false, true])(
    "Send dismisses the keyboard before reset even while native focus is stale (paste=%s)",
    (paste) => {
      const handleRef = createRef<EditingTextInputHandle>();
      act(() =>
        root?.render(
          <EditingTextInput
            ref={handleRef}
            initialValue="keep on failure"
            {...(paste ? { onPasteImages: noop } : {})}
          />,
        ),
      );
      const originalInput = container?.querySelector("input");
      if (!originalInput) throw new Error("Expected native input");
      originalInput.focus();
      Object.assign(originalInput, { isFocused: () => true });
      // Native blur completes asynchronously; the reset still sees the old focus.
      vi.spyOn(originalInput, "blur").mockImplementation(() => {});
      act(() => handleRef.current?.blur());
      expect(KeyboardController.dismiss).toHaveBeenCalledOnce();
      expect(handleRef.current?.getText()).toBe("keep on failure");
      act(() => handleRef.current?.reset());
      expect(container?.querySelector("input")).not.toBe(originalInput);
      expect(document.activeElement).not.toBe(container?.querySelector("input"));
      // A later explicit tap/focus can open the editor normally.
      act(() => handleRef.current?.focus());
      expect(document.activeElement).toBe(container?.querySelector("input"));
    },
  );

  it("updates textRef and text when replaceText receives non-empty text", () => {
    const handleRef = createRef<EditingTextInputHandle>();

    act(() => {
      root?.render(<EditingTextInput ref={handleRef} initialValue="hello" />);
    });

    expect(handleRef.current?.getText()).toBe("hello");

    act(() => {
      handleRef.current?.replaceText("world", { start: 0, end: 5 });
    });

    expect(handleRef.current?.getText()).toBe("world");
  });
});
