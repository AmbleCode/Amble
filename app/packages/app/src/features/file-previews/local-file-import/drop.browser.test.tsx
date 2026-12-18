import React, { act, useCallback } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, expect, test, vi } from "vitest";
import { useLocalFileImport } from "./use-local-file-import.web";
import { View, Text } from "react-native";
vi.mock("react-i18next", () => ({ useTranslation: () => ({ t: translate }) }));
function translate(key: string, values: Record<string, unknown> = {}) {
  const labels: Record<string, string> = {
    drop: "Drop files into {{directory}}",
    progress: "Importing {{name}}...",
    complete: "Imported {{count}} file(s). Failed: {{failed}}.",
    replaceTitle: "Replace file?",
    replaceMessage: "Replace {{path}}?",
    replace: "Replace",
  };
  return (labels[key.split(".").at(-1)!] ?? key).replace(/{{(\w+)}}/g, (_, name) =>
    String(values[name] ?? ""),
  );
}
const fixture = vi.hoisted(() => ({
  importFile: vi.fn(),
  refresh: vi.fn(),
  error: vi.fn(),
  confirm: vi.fn(),
}));
vi.mock("@/stores/session-store", () => ({
  useSessionStore: {
    getState: () => ({ sessions: { local: { client: { importFile: fixture.importFile } } } }),
  },
}));
vi.mock("@/contexts/toast-context", () => {
  const toast = { error: fixture.error };
  return { useToast: () => toast, useOptionalToast: () => toast };
});
vi.mock("@/utils/confirm-dialog", () => ({ confirmDialog: fixture.confirm }));
const mounted: Array<() => void> = [];
afterEach(async () => {
  await act(async () => {
    mounted.splice(0).forEach((fn) => fn());
  });
  vi.resetAllMocks();
});
const folderData = { importDirectory: "assets" };
function Harness({ enabled = true, scope = "/project" }: { enabled?: boolean; scope?: string }) {
  const refresh = useCallback(async (directory: string) => fixture.refresh(directory), []);
  const fileImport = useLocalFileImport({
    enabled,
    serverId: "local",
    workspaceRoot: scope,
    directory: ".",
    refresh,
  });
  return (
    <View ref={fileImport.ref} testID="drop-root">
      <View dataSet={folderData} testID="folder">
        <Text>assets</Text>
      </View>
      <Text testID="feedback">{fileImport.feedback}</Text>
    </View>
  );
}
async function mount(enabled = true) {
  const container = document.createElement("div");
  document.body.appendChild(container);
  const root = createRoot(container);
  await act(async () => root.render(<Harness enabled={enabled} />));
  mounted.push(() => {
    root.unmount();
    container.remove();
  });
  return { container, root };
}
async function drop(
  target: Element,
  file = new File([new Uint8Array([0, 255, 128])], "image.bin"),
) {
  const transfer = new DataTransfer();
  transfer.items.add(file);
  await act(async () =>
    target.dispatchEvent(
      new DragEvent("drop", { bubbles: true, cancelable: true, dataTransfer: transfer }),
    ),
  );
}
test("drop on folder copies binary bytes to that folder and refreshes", async () => {
  fixture.importFile.mockResolvedValue({ status: "imported" });
  const { container } = await mount();
  await drop(container.querySelector('[data-testid="folder"]')!);
  await vi.waitFor(() => expect(fixture.refresh).toHaveBeenCalledWith("assets"));
  expect(fixture.importFile).toHaveBeenCalledWith({
    cwd: "/project",
    path: "assets/image.bin",
    contentBase64: "AP+A",
    expectedRevision: null,
  });
  expect(container.textContent).toContain("Imported 1");
});
test("empty area targets open directory; remote drops are refused", async () => {
  fixture.importFile.mockResolvedValue({ status: "imported" });
  const local = await mount();
  await drop(local.container.querySelector('[data-testid="drop-root"]')!);
  await vi.waitFor(() => expect(fixture.importFile).toHaveBeenCalled());
  expect(fixture.importFile.mock.calls[0][0].path).toBe("image.bin");
  fixture.importFile.mockClear();
  const remote = await mount(false);
  await drop(remote.container.querySelector('[data-testid="drop-root"]')!);
  expect(fixture.importFile).not.toHaveBeenCalled();
});
test("replacement uses exactly the confirmed revision; cancellation preserves existing file", async () => {
  fixture.importFile
    .mockResolvedValueOnce({ status: "exists", revision: "before" })
    .mockResolvedValueOnce({ status: "imported" });
  fixture.confirm.mockResolvedValue(true);
  const { container } = await mount();
  await drop(container.querySelector('[data-testid="folder"]')!);
  await vi.waitFor(() => expect(fixture.importFile).toHaveBeenCalledTimes(2));
  expect(fixture.importFile.mock.calls[1][0].expectedRevision).toBe("before");
  await vi.waitFor(() => expect(fixture.refresh).toHaveBeenCalled());
  fixture.importFile.mockReset();
  fixture.importFile.mockResolvedValue({ status: "exists", revision: "before" });
  fixture.confirm.mockResolvedValue(false);
  await drop(container.querySelector('[data-testid="folder"]')!);
  await vi.waitFor(() => expect(fixture.confirm).toHaveBeenCalledTimes(2));
  expect(fixture.importFile).toHaveBeenCalledTimes(1);
});
test("scope switch cancels an in-flight replacement and suppresses old feedback", async () => {
  let resolve!: (result: unknown) => void;
  fixture.importFile.mockImplementation(
    () =>
      new Promise((r) => {
        resolve = r;
      }),
  );
  const { container, root } = await mount();
  await drop(container.querySelector('[data-testid="folder"]')!);
  await vi.waitFor(() => expect(fixture.importFile).toHaveBeenCalled());
  await act(async () => root.render(<Harness scope="/other" />));
  await act(async () => resolve({ status: "exists", revision: "old" }));
  expect(fixture.confirm).not.toHaveBeenCalled();
  expect(fixture.refresh).not.toHaveBeenCalled();
  expect(container.textContent).not.toContain("Importing");
});

test("oversized drop explains the bound and sends no import request", async () => {
  const { container } = await mount();
  const file = new File(["small"], "too-large.bin");
  Object.defineProperty(file, "size", { value: 8 * 1024 * 1024 + 1 });
  await drop(container.querySelector('[data-testid="folder"]')!, file);
  await vi.waitFor(() => expect(fixture.error).toHaveBeenCalled());
  expect(fixture.importFile).not.toHaveBeenCalled();
  expect(fixture.refresh).not.toHaveBeenCalled();
});
test("pending drop ignores a duplicate and preserves the original destination", async () => {
  let resolve!: (result: unknown) => void;
  fixture.importFile.mockImplementation(
    () =>
      new Promise((r) => {
        resolve = r;
      }),
  );
  const { container } = await mount();
  await drop(container.querySelector('[data-testid="folder"]')!);
  await vi.waitFor(() => expect(fixture.importFile).toHaveBeenCalledTimes(1));
  await drop(container.querySelector('[data-testid="drop-root"]')!);
  expect(fixture.importFile).toHaveBeenCalledTimes(1);
  await act(async () => resolve({ status: "imported" }));
  await vi.waitFor(() => expect(fixture.refresh).toHaveBeenCalledWith("assets"));
});
