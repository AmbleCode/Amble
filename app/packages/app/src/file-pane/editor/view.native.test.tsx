import React, { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { JSDOM } from "jsdom";
import type { EditingTextInputProps, EditingTextInputHandle } from "@/components/ui/text-input";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { FileEditorModel } from "./model";
import { FileEditorView } from "./native-view";
import type { WorkspaceFileLocation } from "@/workspace/file-open";

const input = vi.hoisted(() => ({ props: null as EditingTextInputProps | null, text: "" }));
const navigation = vi.hoisted(() => vi.fn());
vi.mock("react-native", () => ({
  View: ({ children }: { children: React.ReactNode }) => children,
}));
vi.mock("@/components/ui/text-input", async () => {
  const { forwardRef, useImperativeHandle, useRef } = await import("react");
  return {
    EditingTextInput: forwardRef<EditingTextInputHandle, EditingTextInputProps>((props, ref) => {
      const text = useRef(props.initialValue ?? "");
      input.text = text.current;
      input.props = {
        ...props,
        onChangeText(value) {
          text.current = value;
          input.text = value;
          props.onChangeText?.(value);
        },
      };
      useImperativeHandle(ref, () => ({
        getText: () => text.current,
        replaceText(value, selection) {
          text.current = value;
          input.text = value;
          navigation(value, selection);
        },
        setSelection(selection) {
          navigation(text.current, selection);
        },
        focus() {},
        blur() {},
        reset() {},
        isFocused: () => false,
        getNativeRef: () => null,
      }));
      return null;
    }),
  };
});
vi.mock("react-native-unistyles", () => ({ StyleSheet: { create: (styles: unknown) => styles } }));
vi.mock("react-i18next", () => ({ useTranslation: () => ({ t: (key: string) => key }) }));
vi.mock("@/components/ui/button", () => ({
  Button: ({ children, onPress }: { children: React.ReactNode; onPress(): void }) => (
    <button type="button" onClick={onPress}>
      {children}
    </button>
  ),
}));

let root: Root;
let container: HTMLDivElement;
let dom: JSDOM;
let model: FileEditorModel;
const write = vi.fn();
const version = {
  status: "ready" as const,
  cwd: "/project",
  path: "main.js",
  size: 8,
  modifiedAt: "2026-09-09T00:00:00.000Z",
  revision: "initial",
};

beforeEach(() => {
  vi.useFakeTimers();
  dom = new JSDOM("<!doctype html><html><body></body></html>");
  vi.stubGlobal("window", dom.window);
  vi.stubGlobal("document", dom.window.document);
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  container = document.createElement("div");
  root = createRoot(container);
  write.mockReset();
  navigation.mockReset();
  write.mockResolvedValue({
    status: "written",
    size: 8,
    modifiedAt: version.modifiedAt,
    revision: "saved",
  });
  model = new FileEditorModel({
    file: { content: "one\r\ntwo", hasBom: false, version },
    session: { write },
  });
});

afterEach(async () => {
  await act(() => root.unmount());
  model.dispose();
  dom.window.close();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

const theme = {
  background: "#000",
  foreground: "#fff",
  foregroundMuted: "#888",
  border: "#333",
  selection: "#555",
  monoFont: "monospace",
  codeFontSize: 14,
  syntax: {
    keyword: "",
    comment: "",
    string: "",
    number: "",
    literal: "",
    function: "",
    definition: "",
    class: "",
    type: "",
    tag: "",
    attribute: "",
    property: "",
    variable: "",
    operator: "",
    punctuation: "",
    diffAddition: "",
    diffDeletion: "",
    regexp: "",
    escape: "",
    meta: "",
    heading: "",
    link: "",
  },
};

const location = { path: "main.js" };
function ignore() {}

async function renderEditor(target: WorkspaceFileLocation = location) {
  await act(() =>
    root.render(
      <FileEditorView
        model={model}
        filename="main.js"
        location={target}
        navigationRevision={0}
        vimEnabled={false}
        onCursorChange={ignore}
        onVimModeChange={ignore}
        theme={theme}
      />,
    ),
  );
}

test("native source navigation reaches the column without changing the saved draft", async () => {
  await renderEditor({ path: "main.js", lineStart: 2, columnStart: 3 });
  expect(navigation).toHaveBeenLastCalledWith("one\ntwo", { start: 6, end: 6 });
  expect(model.getSnapshot().content).toBe("one\r\ntwo");
  expect(write).not.toHaveBeenCalled();
});

test("native typing autosaves through the revision owner and preserves CRLF", async () => {
  await renderEditor();
  expect(input.text).toBe("one\ntwo");
  await act(() => input.props?.onChangeText?.("one\nchanged"));
  await act(() => vi.advanceTimersByTimeAsync(800));
  expect(write).toHaveBeenCalledWith({
    content: "one\r\nchanged",
    expectedModifiedAt: version.modifiedAt,
    expectedRevision: "initial",
  });
  expect(model.getSnapshot().status).toBe("clean");
});

test("failed remote save retains native draft across rerender and offers retry", async () => {
  write.mockRejectedValueOnce(new Error("Disconnected"));
  await renderEditor();
  await act(() => input.props?.onChangeText?.("draft"));
  await act(() => vi.advanceTimersByTimeAsync(800));
  await renderEditor();
  expect(input.text).toBe("draft");
  expect(container.textContent).toContain("common.actions.retry");
  await act(() => container.querySelector("button")?.click());
  expect(model.getSnapshot().status).toBe("clean");
  expect(write).toHaveBeenLastCalledWith(
    expect.objectContaining({ content: "draft", expectedRevision: "initial" }),
  );
});

test("stale revision keeps the draft and does not retry writes automatically", async () => {
  write.mockResolvedValueOnce({ status: "conflict", version: { ...version, revision: "other" } });
  await renderEditor();
  await act(() => input.props?.onChangeText?.("draft"));
  await act(() => vi.advanceTimersByTimeAsync(800));
  await renderEditor();
  expect(model.getSnapshot().status).toBe("conflict");
  expect(input.text).toBe("draft");
  await act(() => vi.advanceTimersByTimeAsync(5000));
  expect(write).toHaveBeenCalledTimes(1);
});

test("an external update refreshes a clean native editor without writing it back", async () => {
  await renderEditor();
  await act(() =>
    model.receiveFileObservation({
      status: "ready",
      file: {
        content: "host edit\r\nsecond",
        hasBom: false,
        version: { ...version, revision: "other" },
      },
    }),
  );
  expect(input.text).toBe("host edit\nsecond");
  await act(() => vi.advanceTimersByTimeAsync(800));
  expect(write).not.toHaveBeenCalled();
});
