import React, { act } from "react";
import { createRoot } from "react-dom/client";
import { expect, test, vi } from "vitest";
import { DocumentEditor } from "../document-editor.web";
import type { Page } from "../model";
vi.mock("react-native-unistyles", async () => {
  const { lightTheme } = await import("@/styles/theme");
  return {
    useUnistyles: () => ({ theme: lightTheme, rt: {} }),
    UnistylesRuntime: { themeName: "light", setTheme: () => undefined },
    StyleSheet: {
      create: (value: object | ((theme: typeof lightTheme) => object)) =>
        typeof value === "function" ? value(lightTheme) : value,
    },
    withUnistyles: (
      Component: React.ElementType,
      mapping?: (theme: typeof lightTheme, rt?: object) => object,
    ) =>
      function Themed({
        uniProps,
        ...props
      }: {
        uniProps?: (theme: typeof lightTheme, rt?: object) => object;
      }) {
        return React.createElement(Component, {
          ...props,
          ...mapping?.(lightTheme, { breakpoint: "md" }),
          ...uniProps?.(lightTheme, { breakpoint: "md" }),
        });
      },
  };
});
test("the real web source input saves on Cmd/Ctrl+S, defers composition, and follows reviewed replacements", async () => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  const container = document.createElement("div");
  container.style.width = "360px";
  document.body.append(container);
  const root = createRoot(container);
  const onSave = vi.fn();
  const onChange = vi.fn();
  const ignoreNotice = vi.fn();
  const ignorePageLink = vi.fn();
  const original: Page = {
    id: "p",
    spaceId: "s",
    parentId: null,
    title: "Source",
    revision: 2,
    updatedAt: 1,
    content: "---\r\nraw: yes\r\n---\r\n<div>preserve</div>",
  };
  const render = (page: Page) =>
    root.render(
      <DocumentEditor
        page={page}
        source
        onChange={onChange}
        onSave={onSave}
        onNotice={ignoreNotice}
        onPageLink={ignorePageLink}
      />,
    );
  try {
    await act(async () => render(original));
    const input = container.querySelector("textarea")!;
    expect(input).toBeTruthy();
    expect(onChange).not.toHaveBeenCalled();
    for (const modifiers of [{ ctrlKey: true }, { metaKey: true }]) {
      const event = new KeyboardEvent("keydown", {
        key: "s",
        ...modifiers,
        bubbles: true,
        cancelable: true,
      });
      input.dispatchEvent(event);
      expect(event.defaultPrevented).toBe(true);
    }
    expect(onSave).toHaveBeenCalledTimes(2);
    const composingSave = new KeyboardEvent("keydown", {
      key: "s",
      ctrlKey: true,
      isComposing: true,
      bubbles: true,
      cancelable: true,
    });
    input.dispatchEvent(composingSave);
    expect(composingSave.defaultPrevented).toBe(false);
    const ordinaryKey = new KeyboardEvent("keydown", { key: "s", bubbles: true, cancelable: true });
    input.dispatchEvent(ordinaryKey);
    expect(ordinaryKey.defaultPrevented).toBe(false);
    expect(onSave).toHaveBeenCalledTimes(2);
    await act(async () =>
      render({
        ...original,
        revision: 10,
        content: "Reviewed computer version\n![keep](https://example.com/x.png)",
      }),
    );
    expect(container.querySelector("textarea")).toBe(input);
    expect(input.value).toContain("Reviewed computer version");
    expect(container.querySelector("img")).toBeNull();
    expect(onChange).not.toHaveBeenCalled();
    await act(async () => render({ ...original, id: "other-page", content: "Other page source" }));
    expect(container.querySelector("textarea")?.value).toBe("Other page source");
  } finally {
    await act(async () => root.unmount());
    container.remove();
    vi.unstubAllGlobals();
  }
});
