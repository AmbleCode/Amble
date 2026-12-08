import React, { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { JSDOM } from "jsdom";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { FileCheckpointHistory } from "./history";
import { FileEditorModel } from "./model";
import type {
  FileCheckpointRequest,
  FileCheckpointResult,
} from "@getpaseo/protocol/file-checkpoints";

const confirm = vi.hoisted(() => vi.fn());
vi.mock("@/utils/confirm-dialog", () => ({ confirmDialog: confirm }));
vi.mock("react-i18next", () => ({ useTranslation: () => ({ t: (value: string) => value }) }));
vi.mock("react-native", () => ({
  View: ({ children }: { children: React.ReactNode }) => children,
  ScrollView: ({ children }: { children: React.ReactNode }) => children,
  Text: ({ children }: { children: React.ReactNode }) => children,
}));
vi.mock("react-native-unistyles", () => ({ StyleSheet: { create: () => ({}) } }));
vi.mock("@/components/ui/button", () => ({
  Button: ({
    children,
    onPress,
    disabled,
  }: {
    children: React.ReactNode;
    onPress(): void;
    disabled?: boolean;
  }) => (
    <button type="button" onClick={onPress} disabled={disabled}>
      {children}
    </button>
  ),
}));

let dom: JSDOM;
let root: Root;
let container: HTMLDivElement;
let model: FileEditorModel;
const checkpoint = {
  id: "550e8400-e29b-41d4-a716-446655440000",
  createdAt: "2026-09-09T00:00:00Z",
  action: "before-save" as const,
  size: 6,
  validation: "not-run" as const,
};
const fileCheckpoint =
  vi.fn<
    (input: Omit<FileCheckpointRequest, "type" | "requestId">) => Promise<FileCheckpointResult>
  >();
const readFile = async () => ({
  bytes: new TextEncoder().encode("current"),
  mime: "text/plain",
  size: 7,
  encoding: "utf-8" as const,
  kind: "text" as const,
  path: "main.ts",
  modifiedAt: "now",
  revision: "current",
});
const client = { fileCheckpoint, readFile };
const refresh = vi.fn();
beforeEach(async () => {
  vi.useFakeTimers();
  dom = new JSDOM("<!doctype html><body></body>");
  vi.stubGlobal("window", dom.window);
  vi.stubGlobal("document", dom.window.document);
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  container = document.createElement("div");
  root = createRoot(container);
  confirm.mockReset().mockResolvedValue(false);
  refresh.mockReset();
  fileCheckpoint.mockReset();
  fileCheckpoint.mockImplementation(async ({ operation }) => {
    if (operation.action === "read") return { status: "read", checkpoint, content: "before" };
    if (operation.action === "restore")
      return { status: "restored", modifiedAt: "now", revision: "restored", size: 6 };
    return { status: "listed", checkpoints: [checkpoint] };
  });
  model = new FileEditorModel({
    file: {
      content: "current",
      hasBom: false,
      version: {
        status: "ready",
        cwd: "/project",
        path: "main.ts",
        size: 7,
        modifiedAt: "now",
        revision: "current",
      },
    },
    session: { write: vi.fn() },
  });
  await act(() =>
    root.render(
      <FileCheckpointHistory
        client={client}
        cwd="/project"
        path="main.ts"
        buffer={model}
        refresh={refresh}
      />,
    ),
  );
});
afterEach(async () => {
  await act(() => root.unmount());
  model.dispose();
  dom.window.close();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});
async function click(label: string) {
  const button = Array.from(container.querySelectorAll("button")).find((entry) =>
    entry.textContent?.includes(label),
  );
  if (!button) throw new Error("button missing");
  await act(() => button.click());
}
async function inspect() {
  await click("File checkpoints");
  await click("before-save");
}
test("checkpoint review does not restore and canceled confirmation leaves the host unchanged", async () => {
  await inspect();
  expect(container.textContent).toContain("before");
  await click("Restore selected checkpoint");
  expect(confirm).toHaveBeenCalledOnce();
  expect(fileCheckpoint.mock.calls.some(([input]) => input.operation.action === "restore")).toBe(
    false,
  );
});
test("confirmed restore carries the reviewed current revision and refreshes the existing file owner", async () => {
  confirm.mockResolvedValue(true);
  await inspect();
  await click("Restore selected checkpoint");
  expect(fileCheckpoint).toHaveBeenCalledWith({
    cwd: "/project",
    path: "main.ts",
    operation: { action: "restore", checkpointId: checkpoint.id, expectedRevision: "current" },
  });
  expect(refresh).toHaveBeenCalledOnce();
});
test("unsaved local edits disable destructive restore", async () => {
  await inspect();
  await act(() => model.edit("unsaved"));
  await click("Restore selected checkpoint");
  expect(confirm).not.toHaveBeenCalled();
  expect(fileCheckpoint.mock.calls.some(([input]) => input.operation.action === "restore")).toBe(
    false,
  );
});
