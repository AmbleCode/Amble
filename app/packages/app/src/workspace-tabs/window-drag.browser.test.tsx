import { act, useCallback, useMemo, useRef, useState } from "react";
import { createRoot, type Root } from "react-dom/client";
import { View } from "react-native";
import {
  DndContext,
  PointerSensor,
  KeyboardSensor,
  closestCenter,
  pointerWithin,
  useDraggable,
  useSensor,
  useSensors,
  type DragMoveEvent,
  type DragStartEvent,
  type DragEndEvent,
  type CollisionDetection,
} from "@dnd-kit/core";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { page, userEvent } from "vitest/browser";
import { FileDropZone } from "@/components/file-drop/file-drop-zone";
import { useWorkspaceFileDragSource } from "@/attachments/use-workspace-file-drag-source";
import { createWorkspaceFileAttachment } from "@/attachments/workspace-file";
import { WORKSPACE_FILE_DRAG_MIME } from "@/attachments/workspace-file-drag";
import { useWorkspaceFileSplitDragging } from "./file-split-drag";
import { useFileDrop } from "@/components/file-drop/use-file-drop";
import {
  SplitDropZone,
  resolveSplitDropPosition,
  type SplitDropZoneHover,
} from "@/components/split-drop-zone";
import { WindowTabDragSurface } from "./window-drag-surface";
import {
  collectAllPanes,
  collectAllTabs,
  findPaneContainingTab,
  useWorkspaceLayoutStore,
} from "@/stores/workspace-layout-store";
import { buildHostWorkspaceRoute } from "@/utils/host-routes";
import {
  presentBrowserWebview,
  clearResidentBrowserWebviewsForTests,
} from "@/desktop/browser/resident-webviews";
import type { WorkspaceTabTarget } from "./model";
import {
  WINDOW_TAB_DRAG_TYPE,
  useWindowTabDragSource,
  useWorkspaceWindowTabDragging,
} from "./window-drag";

vi.mock("expo-router", () => ({
  router: {},
  usePathname: () => "/",
  useLocalSearchParams: () => ({}),
  useRouter: () => ({}),
  useSegments: () => [],
}));
vi.mock("@/plugins/registry", () => ({
  pluginRegistry: { getSnapshot: () => [], subscribe: () => () => undefined },
}));
// The shared theme double omits this native constant. Keep the shipped overlay
// geometry so browser evidence covers the highlighted half, not just hook state.
vi.mock("react-native-unistyles", async (importOriginal) => {
  const original = await importOriginal<typeof import("react-native-unistyles")>();
  const { StyleSheet: nativeStyles } = await import("react-native");
  return {
    ...original,
    StyleSheet: { ...original.StyleSheet, absoluteFill: nativeStyles.absoluteFill },
  };
});
vi.mock("@react-native-async-storage/async-storage", () => ({
  default: { getItem: async () => null, setItem: async () => {}, removeItem: async () => {} },
}));
const desktop = vi.hoisted(() => ({
  prepareTabDrag: vi.fn(async () => undefined),
  endTabDrag: vi.fn(async () => false),
  dropTab: vi.fn(async (_input: { token: string }) => undefined),
}));
vi.mock("@/desktop/host", () => ({
  getDesktopHost: () => ({ window: desktop }),
  isElectronRuntime: () => true,
  isElectronRuntimeMac: () => false,
  getInstalledDesktopAppVersion: () => "0.1.8-test",
  getDesktopWindowChromeMode: () => "custom-windows",
}));

const key = "host:workspace";
const route = buildHostWorkspaceRoute("host", "workspace");
const onMove = vi.fn(async () => undefined);
const onFailure = vi.fn();
const onFiles = vi.fn();
const onWorkspaceFile = vi.fn();
let root: Root;
let container: HTMLDivElement;
let ids: string[];
let initialTabIds: string[];
const tabStyle = { width: 130, height: 36 };
const chatStyle = { width: "100%", height: 160 };
const canvasStyle = { display: "flex", flexWrap: "wrap", width: 1000 } as const;
const paneStyle = {
  position: "relative",
  width: 480,
  height: 280,
  border: "1px solid gray",
} as const;
const rowStyle = { display: "flex", height: 36 };
const contentStyle = { position: "relative", height: 242 } as const;

async function previewGuest() {
  const pane = paneElement(ids[0]);
  const guest = document.createElement("iframe");
  guest.srcdoc = '<input aria-label="App draft" value="Keep my app input">';
  const loaded = new Promise<void>((resolve) =>
    guest.addEventListener("load", () => resolve(), { once: true }),
  );
  const anchor = pane.lastElementChild as HTMLElement;
  presentBrowserWebview("split-preview-fixture", guest, anchor, anchor, { mode: "responsive" });
  await loaded;
  return guest;
}

function Tab({ id }: { id: string }) {
  const ref = useRef<View>(null);
  const dataSet = useMemo(() => ({ workspaceTabId: id }), [id]);
  useWindowTabDragSource(ref, true);
  return (
    <View ref={ref} dataSet={dataSet} style={tabStyle}>
      <span>{id}</span>
    </View>
  );
}

function Chat() {
  useFileDrop({ onFiles: () => undefined, onGenericFiles: onFiles, onWorkspaceFile });
  return <textarea aria-label="Draft" defaultValue="Keep my unsent draft" style={chatStyle} />;
}

function FileRow({ path }: { path: string }) {
  const ref = useWorkspaceFileDragSource({
    enabled: true,
    serverId: "host",
    workspaceId: "workspace",
    path,
  });
  const dataSet = useMemo(() => ({ fileSource: path }), [path]);
  return (
    <View ref={ref} dataSet={dataSet} style={tabStyle}>
      <span>{path}</span>
    </View>
  );
}

function SensorTab({ id }: { id: string }) {
  const { attributes, listeners, setNodeRef } = useDraggable({ id });
  return (
    <button type="button" ref={setNodeRef} {...attributes} {...listeners} style={tabStyle}>
      {id}
    </button>
  );
}

const sensorCollisionDetection: CollisionDetection = (args) => {
  const hits = pointerWithin(args);
  return hits.length ? hits : closestCenter(args);
};

// Native Preview deliberately retains pointer/keyboard sensors instead of OS
// window transfer. Exercise those real sensors across the resident iframe too.
function SensorCanvas({ allowSplit = true }: { allowSplit?: boolean }) {
  const [active, setActive] = useState<string | null>(null);
  const [preview, setPreview] = useState<SplitDropZoneHover | null>(null);
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 8 } }),
    useSensor(KeyboardSensor),
  );
  const layout = useWorkspaceLayoutStore((state) => state.layoutByWorkspace[key]);
  const locate = useCallback(
    (event: Pick<DragMoveEvent, "active" | "over">): SplitDropZoneHover | null => {
      const paneId = event.over?.data.current?.paneId as string | undefined;
      const rect = event.over?.rect;
      const moved = event.active.rect.current.translated;
      return paneId && rect && moved
        ? {
            paneId,
            position: allowSplit
              ? resolveSplitDropPosition({
                  width: rect.width,
                  height: rect.height,
                  x: moved.left + moved.width / 2 - rect.left,
                  y: moved.top + moved.height / 2 - rect.top,
                })
              : "center",
          }
        : null;
    },
    [allowSplit],
  );
  const cancel = useCallback(() => {
    setActive(null);
    setPreview(null);
  }, []);
  const handleStart = useCallback(
    (event: DragStartEvent) => setActive(String(event.active.id)),
    [],
  );
  const handleMove = useCallback((event: DragMoveEvent) => setPreview(locate(event)), [locate]);
  const handleEnd = useCallback(
    (event: DragEndEvent) => {
      const target = locate(event);
      if (target && target.position !== "center")
        useWorkspaceLayoutStore.getState().splitPane(key, {
          tabId: String(event.active.id),
          targetPaneId: target.paneId,
          position: target.position,
        });
      cancel();
    },
    [locate, cancel],
  );
  return (
    <DndContext
      sensors={sensors}
      collisionDetection={sensorCollisionDetection}
      onDragStart={handleStart}
      onDragMove={handleMove}
      onDragOver={handleMove}
      onDragCancel={cancel}
      onDragEnd={handleEnd}
    >
      <WindowTabDragSurface active={Boolean(active)} route={route} preview={preview} />
      <div style={canvasStyle}>
        {collectAllPanes(layout.root).map((pane) => (
          <div
            key={pane.id}
            data-window-tab-pane={route}
            data-workspace-pane-id={pane.id}
            style={paneStyle}
          >
            <div data-workspace-tab-row={route} data-workspace-pane-id={pane.id} style={rowStyle}>
              {pane.tabIds.map((id) => (
                <SensorTab key={id} id={id} />
              ))}
            </div>
            <div style={contentStyle}>
              <Chat />
              <SplitDropZone paneId={pane.id} active={Boolean(active)} preview={null} />
            </div>
          </div>
        ))}
      </div>
    </DndContext>
  );
}

// Real layout mutations, native drag hook, split preview and chat file-drop owner.
// Window IPC is the only substituted boundary.
function Canvas({ allowSplit = true, active = true }: { allowSplit?: boolean; active?: boolean }) {
  const fileSurface = useWorkspaceFileSplitDragging({
    serverId: "host",
    workspaceId: "workspace",
    active,
    allowSplit,
  });
  const { dropPreview: preview, dropSurface } = useWorkspaceWindowTabDragging({
    serverId: "host",
    workspaceId: "workspace",
    active,
    allowSplit,
    onMove,
    onFailure,
  });
  const layout = useWorkspaceLayoutStore((state) => state.layoutByWorkspace[key]);
  return (
    <DndContext>
      {dropSurface}
      {fileSurface}
      <FileRow path="docs/report.pdf" />
      <div style={canvasStyle}>
        {collectAllPanes(layout.root).map((pane) => (
          <div
            key={pane.id}
            data-window-tab-pane={route}
            data-workspace-pane-id={pane.id}
            style={paneStyle}
          >
            <div data-workspace-tab-row={route} data-workspace-pane-id={pane.id} style={rowStyle}>
              {pane.tabIds.map((id) => (
                <Tab key={id} id={id} />
              ))}
            </div>
            <div style={contentStyle}>
              <FileDropZone>
                <Chat />
              </FileDropZone>
              {preview?.paneId === pane.id ? (
                <output data-preview={preview.position}>{preview.position}</output>
              ) : null}
            </div>
          </div>
        ))}
      </div>
    </DndContext>
  );
}

beforeEach(async () => {
  await page.viewport(1280, 900);
  vi.clearAllMocks();
  useWorkspaceLayoutStore.setState({
    layoutByWorkspace: {},
    explorerSidebarPaneIdByWorkspace: {},
    sidePaneIdByWorkspace: {},
    hiddenAgentIdsByWorkspace: {},
    layoutMode: "split-panes",
  });
  ids = ["one", "two", "three", "four"].map(
    (agentId) =>
      useWorkspaceLayoutStore.getState().openTab({
        workspaceKey: key,
        target: { kind: "agent", agentId },
        intent: "new",
      })!,
  );
  initialTabIds = collectAllTabs(useWorkspaceLayoutStore.getState().layoutByWorkspace[key].root)
    .map((tab) => tab.tabId)
    .sort();
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
  await act(async () => root.render(<Canvas />));
});
afterEach(async () => {
  await act(async () => root.unmount());
  container.remove();
  clearResidentBrowserWebviewsForTests();
});

function paneFor(id: string) {
  return findPaneContainingTab(useWorkspaceLayoutStore.getState().layoutByWorkspace[key].root, id)!;
}
function paneElement(id: string) {
  return container.querySelector<HTMLElement>(
    `[data-window-tab-pane][data-workspace-pane-id="${paneFor(id).id}"]`,
  )!;
}
async function start(id: string) {
  const transfer = new DataTransfer();
  await act(async () =>
    container
      .querySelector(`[data-workspace-tab-id="${id}"]`)!
      .dispatchEvent(
        new DragEvent("dragstart", { bubbles: true, cancelable: true, dataTransfer: transfer }),
      ),
  );
  expect(transfer.getData(WINDOW_TAB_DRAG_TYPE)).not.toBe("");
  return transfer;
}
async function drag(target: Element, transfer: DataTransfer, name: string, x: number, y: number) {
  const event = new DragEvent(name, {
    bubbles: true,
    cancelable: true,
    dataTransfer: transfer,
    clientX: x,
    clientY: y,
  });
  await act(async () => target.dispatchEvent(event));
  return event;
}

function fileTransfer(path: string, serverId = "host") {
  const transfer = new DataTransfer();
  transfer.setData(
    WORKSPACE_FILE_DRAG_MIME,
    JSON.stringify({
      version: 1,
      serverId,
      workspaceId: "workspace",
      attachment: createWorkspaceFileAttachment({ path }),
    }),
  );
  return transfer;
}

test.each(["docs/report.pdf", "images/plot.png", "src/main.py", "data/results.csv"])(
  "Explorer file %s splits beside a running preview without replacing existing tabs",
  async (path) => {
    const guest = await previewGuest();
    const guestDocument = guest.contentDocument;
    const originalIds = [...paneFor(ids[0]).tabIds];
    const preferences = {
      sidePaneIdByWorkspace: { [key]: paneFor(ids[0]).id },
      hiddenAgentIdsByWorkspace: { [key]: new Set(["hidden"]) },
    };
    useWorkspaceLayoutStore.setState(preferences);
    const rect = guest.getBoundingClientRect();
    const x = rect.right - 8;
    const y = rect.top + rect.height / 2;
    const transfer = fileTransfer(path);
    await drag(document.body, transfer, "dragenter", x, y);
    expect(document.elementFromPoint(rect.left + rect.width / 2, y)).toBe(guest);
    const target = document.elementFromPoint(x, y)!;
    expect(target).not.toBe(guest);
    expect((await drag(target, transfer, "dragover", x, y)).defaultPrevented).toBe(true);
    await drag(target, transfer, "drop", x, y);
    const store = useWorkspaceLayoutStore.getState();
    const tabs = collectAllTabs(store.layoutByWorkspace[key].root);
    const file = tabs.find((tab) => tab.target.kind === "file" && tab.target.path === path)!;
    expect(file).toBeDefined();
    expect(paneFor(file.tabId).id).not.toBe(paneFor(ids[0]).id);
    expect(paneFor(ids[0]).tabIds).toEqual(originalIds);
    expect(store.sidePaneIdByWorkspace).toEqual(preferences.sidePaneIdByWorkspace);
    expect(store.hiddenAgentIdsByWorkspace).toEqual(preferences.hiddenAgentIdsByWorkspace);
    expect(container.querySelector("textarea")?.value).toBe("Keep my unsent draft");
    expect(guest.contentDocument).toBe(guestDocument);
    expect(guest.contentDocument!.querySelector("input")?.value).toBe("Keep my app input");
    expect(document.querySelector("[data-workspace-tab-drag-surface]")).toBeNull();
    expect(onWorkspaceFile).not.toHaveBeenCalled();
    expect(desktop.dropTab).not.toHaveBeenCalled();
  },
);

test("real Explorer file-row mouse dragging opens a PDF beside the resident preview", async () => {
  const guest = await previewGuest();
  const rect = guest.getBoundingClientRect();
  await userEvent.dragAndDrop(
    page.elementLocator(container.querySelector("[data-file-source]")!),
    page.elementLocator(paneElement(ids[0])),
    { targetPosition: { x: rect.width - 8, y: 100 } },
  );
  const file = collectAllTabs(useWorkspaceLayoutStore.getState().layoutByWorkspace[key].root).find(
    (tab) => tab.target.kind === "file",
  );
  expect(file?.target).toEqual({ kind: "file", path: "docs/report.pdf" });
  expect(paneFor(file!.tabId).id).not.toBe(paneFor(ids[0]).id);
  expect(onWorkspaceFile).not.toHaveBeenCalled();
  expect(document.querySelector("[data-workspace-tab-drag-surface]")).toBeNull();
});

test("workspace-file center drops still attach to chat without creating a pane", async () => {
  const transfer = fileTransfer("src/main.py");
  const textarea = paneElement(ids[0]).querySelector("textarea")!;
  const rect = textarea.getBoundingClientRect();
  const x = rect.left + rect.width / 2;
  const y = rect.top + rect.height / 2;
  await drag(textarea, transfer, "dragenter", x, y);
  expect(document.elementFromPoint(x, y)).toBe(textarea);
  await drag(textarea, transfer, "dragover", x, y);
  await drag(textarea, transfer, "drop", x, y);
  expect(onWorkspaceFile).toHaveBeenCalledOnce();
  expect(
    collectAllPanes(useWorkspaceLayoutStore.getState().layoutByWorkspace[key].root),
  ).toHaveLength(1);
  expect(document.querySelector("[data-workspace-tab-drag-surface]")).toBeNull();
});

test("splitting an already open file reuses its tab and saved view state", async () => {
  let fileId = "";
  const state = { scroll: 180, selection: { start: 3, end: 7 } };
  await act(async () => {
    fileId = useWorkspaceLayoutStore.getState().openTab({
      workspaceKey: key,
      target: { kind: "file", path: "src/main.py" },
      intent: "new",
      state,
    })!;
  });
  const guest = await previewGuest();
  const rect = guest.getBoundingClientRect();
  const transfer = fileTransfer("src/main.py");
  await drag(document.body, transfer, "dragenter", rect.right - 8, rect.top + 100);
  await drag(
    document.elementFromPoint(rect.right - 8, rect.top + 100)!,
    transfer,
    "drop",
    rect.right - 8,
    rect.top + 100,
  );
  const files = collectAllTabs(
    useWorkspaceLayoutStore.getState().layoutByWorkspace[key].root,
  ).filter((tab) => tab.target.kind === "file");
  expect(files).toHaveLength(1);
  expect(files[0].tabId).toBe(fileId);
  expect(files[0].state).toEqual(state);
  expect(paneFor(fileId).id).not.toBe(paneFor(ids[0]).id);
});

test.each(["foreign", "focus", "single"] as const)(
  "file splitting respects %s scope or layout restriction",
  async (mode) => {
    if (mode === "focus") await act(async () => root.render(<Canvas allowSplit={false} />));
    if (mode === "single") useWorkspaceLayoutStore.setState({ layoutMode: "single-pane" });
    const original = useWorkspaceLayoutStore.getState().layoutByWorkspace[key];
    const guest = await previewGuest();
    const rect = guest.getBoundingClientRect();
    const transfer = fileTransfer("src/main.py", mode === "foreign" ? "other" : "host");
    await drag(document.body, transfer, "dragenter", rect.right - 8, rect.top + 100);
    await drag(
      document.elementFromPoint(rect.right - 8, rect.top + 100)!,
      transfer,
      "drop",
      rect.right - 8,
      rect.top + 100,
    );
    expect(useWorkspaceLayoutStore.getState().layoutByWorkspace[key]).toBe(original);
    expect(document.querySelector("[data-workspace-tab-drag-surface]")).toBeNull();
  },
);
async function split(id: string, destination: string, position: "right" | "bottom") {
  const transfer = await start(id);
  const pane = paneElement(destination);
  const rect = pane.getBoundingClientRect();
  const x = position === "right" ? rect.right - 8 : rect.left + rect.width / 2;
  const y = position === "bottom" ? rect.bottom - 8 : rect.top + rect.height / 2;
  // Chat's file-drop container stops bubbling, which originally swallowed these events.
  const target = pane.querySelector("textarea")!;
  expect((await drag(target, transfer, "dragover", x, y)).defaultPrevented).toBe(true);
  expect(container.querySelector("output")?.textContent).toBe(position);
  await drag(target, transfer, "drop", x, y);
  await drag(document.body, transfer, "dragend", x, y);
}

test("dragging over chat splits into two, three and four panes without moving windows or attaching files", async () => {
  for (const [index, position] of [
    [1, "right"],
    [2, "bottom"],
    [3, "bottom"],
  ] as const) {
    await split(ids[index], index === 3 ? ids[1] : ids[0], position);
    expect(
      collectAllPanes(useWorkspaceLayoutStore.getState().layoutByWorkspace[key].root),
    ).toHaveLength(index + 1);
  }
  expect(new Set(ids.map((id) => paneFor(id).id)).size).toBe(4);
  expect(
    collectAllTabs(useWorkspaceLayoutStore.getState().layoutByWorkspace[key].root)
      .map((tab) => tab.tabId)
      .sort(),
  ).toEqual(initialTabIds);
  expect(container.querySelector("textarea")?.value).toBe("Keep my unsent draft");
  expect(onFiles).not.toHaveBeenCalled();
  expect(desktop.dropTab).not.toHaveBeenCalled();
  expect(onMove).not.toHaveBeenCalled();
  expect(onFailure).not.toHaveBeenCalled();
});

test.each(["left", "right", "top", "bottom", "center"] as const)(
  "a running preview receives a %s drop above its resident guest without reloading or losing app input",
  async (position) => {
    const guest = await previewGuest();
    const guestDocument = guest.contentDocument!;
    const rect = guest.getBoundingClientRect();
    let x = rect.left + rect.width / 2;
    let y = rect.top + rect.height / 2;
    if (position === "left") x = rect.left + 8;
    if (position === "right") x = rect.right - 8;
    if (position === "top") y = rect.top + 8;
    if (position === "bottom") y = rect.bottom - 8;
    expect(document.elementFromPoint(x, y)).toBe(guest);
    const transfer = await start(ids[1]);
    const target = document.elementFromPoint(x, y)!;
    expect(target).not.toBe(guest);
    expect((await drag(target, transfer, "dragover", x, y)).defaultPrevented).toBe(true);
    expect(container.querySelector("output")?.textContent).toBe(position);
    const surface = target.closest("[data-workspace-tab-drag-surface]")!;
    expect(surface.children.length).toBe(2);
    await page.screenshot({
      path: `../../../../../output/renderer233-clean08/preview-tab-split-20261019/preview-${position}.png`,
      save: true,
    });
    await drag(target, transfer, "drop", x, y);
    expect(
      collectAllPanes(useWorkspaceLayoutStore.getState().layoutByWorkspace[key].root),
    ).toHaveLength(position === "center" ? 1 : 2);
    expect(guest.contentDocument).toBe(guestDocument);
    expect(guestDocument.querySelector("input")?.value).toBe("Keep my app input");
    expect(document.elementFromPoint(x, y)).toBe(guest);
    expect(onMove).not.toHaveBeenCalled();
    expect(onFiles).not.toHaveBeenCalled();
  },
);

test.each(["escape", "blur", "leave", "inactive", "end"] as const)(
  "preview interaction returns after %s cancels a tab drag",
  async (action) => {
    const guest = await previewGuest();
    const rect = guest.getBoundingClientRect();
    const x = rect.left + rect.width / 2;
    const y = rect.top + rect.height / 2;
    const transfer = await start(ids[1]);
    expect(document.elementFromPoint(x, y)).not.toBe(guest);
    await act(async () => {
      if (action === "escape")
        document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
      if (action === "blur") window.dispatchEvent(new Event("blur"));
      if (action === "leave")
        document.dispatchEvent(new DragEvent("dragleave", { relatedTarget: null }));
      if (action === "inactive") root.render(<Canvas active={false} />);
      if (action === "end")
        document.dispatchEvent(new DragEvent("dragend", { dataTransfer: transfer }));
    });
    expect(document.querySelector("[data-workspace-tab-drag-surface]")).toBeNull();
    expect(document.elementFromPoint(x, y)).toBe(guest);
    expect(guest.contentDocument!.querySelector("input")?.value).toBe("Keep my app input");
    expect(
      collectAllPanes(useWorkspaceLayoutStore.getState().layoutByWorkspace[key].root),
    ).toHaveLength(1);
  },
);

test("file and text drags leave preview input with the guest", async () => {
  const guest = await previewGuest();
  for (const type of ["text/plain", "Files"]) {
    const transfer = new DataTransfer();
    if (type === "Files") transfer.items.add(new File(["hello"], "hello.txt"));
    else transfer.setData(type, "hello");
    await drag(document.body, transfer, "dragenter", 100, 100);
    expect(document.querySelector("[data-workspace-tab-drag-surface]")).toBeNull();
  }
  expect(guest.contentDocument!.querySelector("input")?.value).toBe("Keep my app input");
});

test("real mouse dragging splits over the resident preview guest", async () => {
  const guest = await previewGuest();
  const rect = guest.getBoundingClientRect();
  await userEvent.dragAndDrop(
    page.elementLocator(container.querySelector(`[data-workspace-tab-id="${ids[1]}"]`)!),
    page.elementLocator(paneElement(ids[0])),
    { targetPosition: { x: rect.width - 8, y: 100 } },
  );
  expect(
    collectAllPanes(useWorkspaceLayoutStore.getState().layoutByWorkspace[key].root),
  ).toHaveLength(2);
  expect(guest.contentDocument!.querySelector("input")?.value).toBe("Keep my app input");
  expect(document.querySelector("[data-workspace-tab-drag-surface]")).toBeNull();
});

test("pointer-sensor Native Preview dragging crosses a running guest without starting window transfer", async () => {
  let id = "";
  await act(async () => {
    id = useWorkspaceLayoutStore.getState().openTab({
      workspaceKey: key,
      target: { kind: "native_preview", previewId: "native-sensor" },
      intent: "new",
    })!;
    root.render(<SensorCanvas />);
  });
  const guest = await previewGuest();
  const guestDocument = guest.contentDocument;
  const rect = guest.getBoundingClientRect();
  await userEvent.dragAndDrop(
    page.getByRole("button", { name: id, exact: true }),
    page.elementLocator(paneElement(ids[0])),
    { targetPosition: { x: rect.width - 8, y: 100 } },
  );
  expect(paneFor(id).id).not.toBe(paneFor(ids[0]).id);
  expect(
    collectAllPanes(useWorkspaceLayoutStore.getState().layoutByWorkspace[key].root),
  ).toHaveLength(2);
  expect(guest.contentDocument).toBe(guestDocument);
  expect(guest.contentDocument!.querySelector("input")?.value).toBe("Keep my app input");
  expect(desktop.prepareTabDrag).not.toHaveBeenCalled();
  expect(document.querySelector("[data-workspace-tab-drag-surface]")).toBeNull();
});

test("keyboard sensor cancellation restores the running preview without moving a panel", async () => {
  await act(async () => root.render(<SensorCanvas />));
  const guest = await previewGuest();
  await page.getByRole("button", { name: ids[1], exact: true }).click();
  await userEvent.keyboard("[Space]");
  expect(document.querySelector("[data-workspace-tab-drag-surface]")).not.toBeNull();
  await userEvent.keyboard("[ArrowDown][Escape]");
  expect(document.querySelector("[data-workspace-tab-drag-surface]")).toBeNull();
  expect(
    collectAllPanes(useWorkspaceLayoutStore.getState().layoutByWorkspace[key].root),
  ).toHaveLength(1);
  expect(guest.contentDocument!.querySelector("input")?.value).toBe("Keep my app input");
});

test("focus mode also keeps sensor edge drops in one pane", async () => {
  await act(async () => root.render(<SensorCanvas allowSplit={false} />));
  const guest = await previewGuest();
  const rect = guest.getBoundingClientRect();
  await userEvent.dragAndDrop(
    page.getByRole("button", { name: ids[1], exact: true }),
    page.elementLocator(paneElement(ids[0])),
    { targetPosition: { x: rect.width - 8, y: 100 } },
  );
  expect(
    collectAllPanes(useWorkspaceLayoutStore.getState().layoutByWorkspace[key].root),
  ).toHaveLength(1);
  expect(document.querySelector("[data-workspace-tab-drag-surface]")).toBeNull();
});

test.each(["escape", "blur", "end", "outside", "inactive", "idle", "layout"] as const)(
  "file edge targets release preview input after %s cancellation",
  async (mode) => {
    const guest = await previewGuest();
    const rect = guest.getBoundingClientRect();
    const transfer = fileTransfer("src/main.py");
    await drag(document.body, transfer, "dragenter", rect.right - 8, rect.top + 100);
    expect(document.elementFromPoint(rect.right - 8, rect.top + 100)).not.toBe(guest);
    await act(async () => {
      if (mode === "escape")
        document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
      if (mode === "blur") window.dispatchEvent(new Event("blur"));
      if (mode === "end") document.dispatchEvent(new DragEvent("dragend", { bubbles: true }));
      if (mode === "outside")
        document.dispatchEvent(
          new DragEvent("dragleave", { clientX: -1, relatedTarget: null, bubbles: true }),
        );
      if (mode === "inactive") root.render(<Canvas active={false} />);
      if (mode === "layout") useWorkspaceLayoutStore.setState({ layoutMode: "single-pane" });
      if (mode === "idle")
        document.dispatchEvent(new PointerEvent("pointermove", { buttons: 0, bubbles: true }));
    });
    expect(document.querySelector("[data-workspace-tab-drag-surface]")).toBeNull();
    expect(document.elementFromPoint(rect.right - 8, rect.top + 100)).toBe(guest);
    expect(
      collectAllPanes(useWorkspaceLayoutStore.getState().layoutByWorkspace[key].root),
    ).toHaveLength(1);
  },
);

test.each(["left", "right", "top", "bottom", "center"] as const)(
  "native %s preview uses the shared split overlay and clears on cancellation",
  async (position) => {
    const transfer = await start(ids[1]);
    const pane = paneElement(ids[0]);
    const r = pane.getBoundingClientRect();
    let x = r.left + r.width / 2;
    let y = r.top + r.height / 2;
    if (position === "left") x = r.left + 8;
    if (position === "right") x = r.right - 8;
    if (position === "top") y = r.top + 8;
    if (position === "bottom") y = r.bottom - 8;
    await drag(pane.querySelector("textarea")!, transfer, "dragover", x, y);
    expect(container.querySelector("output")?.textContent).toBe(position);
    const layer = document.querySelector(
      `[data-workspace-tab-drag-surface="${paneFor(ids[0]).id}"]`,
    )!;
    const layerRect = layer.getBoundingClientRect();
    const highlight = layer.firstElementChild!.getBoundingClientRect();
    expect(layerRect.height).toBeGreaterThan(200);
    if (position === "left" || position === "right") {
      expect(highlight.width).toBeCloseTo(layerRect.width / 2, 0);
      expect(highlight.height).toBeCloseTo(layerRect.height, 0);
    }
    if (position === "top" || position === "bottom") {
      expect(highlight.height).toBeCloseTo(layerRect.height / 2, 0);
      expect(highlight.width).toBeCloseTo(layerRect.width, 0);
    }
    await page.screenshot({
      path: `../../../../../output/renderer233-clean08/detached-recovery-20261018/preview-${position}.png`,
      save: true,
    });
    await drag(document.body, transfer, "dragend", x, y);
    expect(container.querySelector("output")).toBeNull();
    expect(
      collectAllPanes(useWorkspaceLayoutStore.getState().layoutByWorkspace[key].root),
    ).toHaveLength(1);
  },
);

const panelTargets = {
  new_tab: { kind: "new_tab" },
  draft: { kind: "draft", draftId: "draft-panel" },
  agent: { kind: "agent", agentId: "agent-panel" },
  provider_subagent: { kind: "provider_subagent", parentAgentId: "parent", subagentId: "child" },
  terminal: { kind: "terminal", terminalId: "terminal-panel" },
  script_execution: { kind: "script_execution", executionId: "execution", scriptName: "test" },
  browser: { kind: "browser", browserId: "browser-panel" },
  chat_history: {
    kind: "chat_history",
    snapshot: { kind: "draft", attachmentId: "chat-history-panel" },
  },
  native_preview: { kind: "native_preview", previewId: "native-panel" },
  remote_desktop: { kind: "remote_desktop" },
  changes_tree: { kind: "changes_tree" },
  files: { kind: "files" },
  vscodium: { kind: "vscodium" },
  repository: { kind: "repository" },
  workspace_attention: { kind: "workspace_attention" },
  pull_request: { kind: "pull_request" },
  publish: { kind: "publish" },
  file: { kind: "file", path: "src/keep-draft.ts", lineStart: 12 },
  working_diff: { kind: "working_diff", focusPath: "src/keep-draft.ts" },
  plugin: { kind: "plugin", pluginId: "retained-plugin", panelId: "panel", context: "workspace" },
  setup: { kind: "setup", workspaceId: "workspace" },
  git_history: { kind: "git_history" },
  commit_diff: { kind: "commit_diff", sha: "a".repeat(40) },
} satisfies Record<WorkspaceTabTarget["kind"], WorkspaceTabTarget>;

test.each(
  Object.values(panelTargets).filter(
    (target) => !["changes_tree", "files", "workspace_attention"].includes(target.kind),
  ),
)(
  "$kind panels split beside a running preview and merge back with their identity and state",
  async (target) => {
    let id = "";
    await act(async () => {
      id = useWorkspaceLayoutStore
        .getState()
        .openTab({ workspaceKey: key, target, intent: "new" })!;
      useWorkspaceLayoutStore
        .getState()
        .setTabState(key, id, { unsaved: "keep", selected: "keep" });
    });
    const original = collectAllTabs(
      useWorkspaceLayoutStore.getState().layoutByWorkspace[key].root,
    ).find((tab) => tab.tabId === id)!;
    const guest = await previewGuest();
    const rect = guest.getBoundingClientRect();
    const x = rect.right - 8;
    const y = rect.top + rect.height / 2;
    let transfer = await start(id);
    let dropTarget = document.elementFromPoint(x, y)!;
    expect(dropTarget).not.toBe(guest);
    await drag(dropTarget, transfer, "dragover", x, y);
    await drag(dropTarget, transfer, "drop", x, y);
    expect(paneFor(id).id).not.toBe(paneFor(ids[0]).id);
    expect(
      collectAllPanes(useWorkspaceLayoutStore.getState().layoutByWorkspace[key].root),
    ).toHaveLength(2);
    await drag(document.body, transfer, "dragend", x, y);
    transfer = await start(id);
    const centerX = rect.left + rect.width / 2;
    dropTarget = document.elementFromPoint(centerX, y)!;
    await drag(dropTarget, transfer, "drop", centerX, y);
    // An empty launcher is consumed when merged into an occupied pane by the
    // existing layout owner. Content panels keep their exact saved identity.
    if (target.kind === "new_tab") expect(paneFor(id)).toBeNull();
    else expect(paneFor(id).id).toBe(paneFor(ids[0]).id);
    expect(
      collectAllPanes(useWorkspaceLayoutStore.getState().layoutByWorkspace[key].root),
    ).toHaveLength(1);
    if (target.kind !== "new_tab")
      expect(
        collectAllTabs(useWorkspaceLayoutStore.getState().layoutByWorkspace[key].root).find(
          (tab) => tab.tabId === id,
        ),
      ).toEqual(original);
    expect(guest.contentDocument!.querySelector("input")?.value).toBe("Keep my app input");
    expect(onMove).not.toHaveBeenCalled();
  },
);

test.each([panelTargets.changes_tree, panelTargets.workspace_attention])(
  "$kind stays in Explorer when dropped over a preview, and Explorer edge drops do not split",
  async (target) => {
    let id = "";
    await act(async () => {
      useWorkspaceLayoutStore.getState().showExplorerSidebar(key);
      id = useWorkspaceLayoutStore
        .getState()
        .openTab({ workspaceKey: key, target, intent: "new" })!;
    });
    const explorerId = useWorkspaceLayoutStore.getState().explorerSidebarPaneIdByWorkspace[key];
    expect(paneFor(id).id).toBe(explorerId);
    const original = useWorkspaceLayoutStore.getState().layoutByWorkspace[key];
    const guest = await previewGuest();
    const rect = guest.getBoundingClientRect();
    let transfer = await start(id);
    let dropTarget = document.elementFromPoint(rect.right - 8, rect.top + rect.height / 2)!;
    await drag(dropTarget, transfer, "drop", rect.right - 8, rect.top + rect.height / 2);
    expect(useWorkspaceLayoutStore.getState().layoutByWorkspace[key]).toBe(original);
    await drag(document.body, transfer, "dragend", 0, 0);
    transfer = await start(ids[1]);
    const explorer = paneElement(id).getBoundingClientRect();
    dropTarget = document.elementFromPoint(explorer.right - 8, explorer.top + explorer.height / 2)!;
    await drag(
      dropTarget,
      transfer,
      "drop",
      explorer.right - 8,
      explorer.top + explorer.height / 2,
    );
    expect(paneFor(ids[1]).id).toBe(explorerId);
    expect(
      collectAllPanes(useWorkspaceLayoutStore.getState().layoutByWorkspace[key].root),
    ).toHaveLength(2);
  },
);

test("same-pane tab-strip drops reorder without splitting", async () => {
  const transfer = await start(ids[3]);
  const row = paneElement(ids[0]).querySelector("[data-workspace-tab-row]")!;
  const r = row.getBoundingClientRect();
  await drag(row, transfer, "drop", r.left + 1, r.top + 8);
  expect(paneFor(ids[0]).tabIds.filter((id) => ids.includes(id))).toEqual([
    ids[3],
    ...ids.slice(0, 3),
  ]);
});

test.each(["pointer", "blur", "escape", "leave", "end"] as const)(
  "a tab-row drop highlight clears on %s and stays clear during idle hover",
  async (action) => {
    const transfer = await start(ids[1]);
    const pane = paneElement(ids[0]);
    const row = pane.querySelector<HTMLElement>("[data-workspace-tab-row]")!;
    const r = row.getBoundingClientRect();
    for (let count = 0; count < 3; count++)
      await drag(row, transfer, "dragover", r.left + 12, r.top + 12);
    expect(row.style.outline).not.toBe("");
    await act(async () => {
      if (action === "pointer")
        row.dispatchEvent(new PointerEvent("pointermove", { bubbles: true, buttons: 0 }));
      if (action === "blur") window.dispatchEvent(new Event("blur"));
      if (action === "escape")
        row.dispatchEvent(new KeyboardEvent("keydown", { bubbles: true, key: "Escape" }));
      // Chat intercepts bubble-phase drag leave/end events; cleanup must see capture.
      const target = pane.querySelector("textarea")!;
      if (action === "leave")
        target.dispatchEvent(
          new DragEvent("dragleave", { bubbles: true, relatedTarget: document.body }),
        );
      if (action === "end") {
        target.addEventListener("dragend", (event) => event.stopPropagation(), { once: true });
        target.dispatchEvent(new DragEvent("dragend", { bubbles: true }));
      }
    });
    expect(row.style.outline).toBe("");
    await act(async () =>
      row.dispatchEvent(new PointerEvent("pointermove", { bubbles: true, buttons: 0 })),
    );
    expect(row.style.outline).toBe("");
    expect(container.querySelector("output")).toBeNull();
    expect(desktop.dropTab).not.toHaveBeenCalled();
    await page.screenshot({
      path: `../../../../../output/renderer233-clean08/detached-recovery-20261018/idle-${action}.png`,
      save: true,
    });
  },
);

test("center drops merge into an existing pane without creating a third", async () => {
  await split(ids[1], ids[0], "right");
  const transfer = await start(ids[2]);
  const pane = paneElement(ids[1]);
  const r = pane.getBoundingClientRect();
  await drag(
    pane.querySelector("textarea")!,
    transfer,
    "drop",
    r.left + r.width / 2,
    r.top + r.height / 2,
  );
  expect(paneFor(ids[2]).id).toBe(paneFor(ids[1]).id);
  expect(
    collectAllPanes(useWorkspaceLayoutStore.getState().layoutByWorkspace[key].root),
  ).toHaveLength(2);
});

test("focus mode keeps native edge drops in the current pane", async () => {
  await act(async () => root.render(<Canvas allowSplit={false} />));
  await previewGuest();
  const transfer = await start(ids[1]);
  const pane = paneElement(ids[0]);
  const r = pane.getBoundingClientRect();
  await drag(
    document.elementFromPoint(r.right - 2, r.top + r.height / 2)!,
    transfer,
    "dragover",
    r.right - 2,
    r.top + r.height / 2,
  );
  expect(container.querySelector("output")?.textContent).toBe("center");
  await drag(
    document.elementFromPoint(r.right - 2, r.top + r.height / 2)!,
    transfer,
    "drop",
    r.right - 2,
    r.top + r.height / 2,
  );
  expect(paneFor(ids[1]).id).toBe(paneFor(ids[0]).id);
});

test("file attachments still reach the chat file-drop owner", async () => {
  const transfer = new DataTransfer();
  transfer.items.add(new File(["hello"], "notes.txt", { type: "text/plain" }));
  const target = paneElement(ids[0]).querySelector("textarea")!;
  await drag(target, transfer, "dragover", 100, 100);
  await drag(target, transfer, "drop", 100, 100);
  expect(onFiles).toHaveBeenCalledOnce();
  expect(container.querySelector("output")).toBeNull();
});

test("foreign workspace payloads cannot mutate the layout", async () => {
  const transfer = new DataTransfer();
  transfer.setData(
    WINDOW_TAB_DRAG_TYPE,
    JSON.stringify({
      route: buildHostWorkspaceRoute("other", "workspace"),
      token: crypto.randomUUID(),
    }),
  );
  const pane = paneElement(ids[0]);
  await drag(pane.querySelector("textarea")!, transfer, "drop", 100, 100);
  expect(desktop.dropTab).not.toHaveBeenCalled();
  expect(
    collectAllPanes(useWorkspaceLayoutStore.getState().layoutByWorkspace[key].root),
  ).toHaveLength(1);
});

test("tabs arriving over chat still use the trusted window-transfer bridge", async () => {
  const transfer = new DataTransfer();
  const token = crypto.randomUUID();
  transfer.setData(WINDOW_TAB_DRAG_TYPE, JSON.stringify({ route, token }));
  const pane = paneElement(ids[0]);
  const r = pane.getBoundingClientRect();
  const target = pane.querySelector("textarea")!;
  await drag(target, transfer, "dragover", r.left + r.width / 2, r.top + r.height / 2);
  await drag(target, transfer, "drop", r.left + r.width / 2, r.top + r.height / 2);
  expect(desktop.dropTab).toHaveBeenCalledExactlyOnceWith({
    route,
    token,
    paneId: paneFor(ids[0]).id,
    index: paneFor(ids[0]).tabIds.length,
  });
  expect(onFiles).not.toHaveBeenCalled();
  expect(onMove).not.toHaveBeenCalled();
});

test("overlapping workspace listeners submit an incoming drop once without a false failure", async () => {
  await act(async () =>
    root.render(
      <>
        <Canvas />
        <Canvas />
      </>,
    ),
  );
  const handled = new Set<string>();
  desktop.dropTab.mockImplementation(async ({ token }: { token: string }) => {
    if (handled.has(token)) throw new Error("PREVIEW_IPC_DENIED: Invalid tab drop request");
    handled.add(token);
  });
  try {
    const transfer = new DataTransfer();
    const token = crypto.randomUUID();
    transfer.setData(WINDOW_TAB_DRAG_TYPE, JSON.stringify({ route, token }));
    const pane = paneElement(ids[0]);
    const r = pane.getBoundingClientRect();
    await drag(pane.querySelector("textarea")!, transfer, "drop", r.left + 100, r.top + 100);
    expect(handled.has(token)).toBe(true);
    expect(onFailure).not.toHaveBeenCalled();
    expect(desktop.dropTab).toHaveBeenCalledOnce();
  } finally {
    desktop.dropTab.mockImplementation(async () => undefined);
  }
});

test("overlapping workspace listeners prepare one drag and retain local reorder ownership", async () => {
  await act(async () =>
    root.render(
      <>
        <Canvas />
        <Canvas />
      </>,
    ),
  );
  const transfer = await start(ids[3]);
  expect(desktop.prepareTabDrag).toHaveBeenCalledOnce();
  const row = paneElement(ids[0]).querySelector("[data-workspace-tab-row]")!;
  const r = row.getBoundingClientRect();
  await drag(row, transfer, "drop", r.left + 1, r.top + 8);
  expect(paneFor(ids[0]).tabIds.filter((id) => ids.includes(id))).toEqual([
    ids[3],
    ...ids.slice(0, 3),
  ]);
  expect(desktop.dropTab).not.toHaveBeenCalled();
  expect(onFailure).not.toHaveBeenCalled();
});

test("a denied incoming drop still reports a failure with overlapping listeners", async () => {
  await act(async () =>
    root.render(
      <>
        <Canvas />
        <Canvas />
      </>,
    ),
  );
  desktop.dropTab.mockRejectedValueOnce(new Error("PREVIEW_IPC_DENIED: Invalid tab drop request"));
  const transfer = new DataTransfer();
  transfer.setData(WINDOW_TAB_DRAG_TYPE, JSON.stringify({ route, token: crypto.randomUUID() }));
  const pane = paneElement(ids[0]);
  const r = pane.getBoundingClientRect();
  await drag(pane.querySelector("textarea")!, transfer, "drop", r.left + 100, r.top + 100);
  expect(desktop.dropTab).toHaveBeenCalledOnce();
  expect(onFailure).toHaveBeenCalledOnce();
  expect(
    collectAllTabs(useWorkspaceLayoutStore.getState().layoutByWorkspace[key].root)
      .map((tab) => tab.tabId)
      .sort(),
  ).toEqual(initialTabIds);
});
