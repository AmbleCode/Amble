/** @vitest-environment jsdom */
import { afterEach, expect, test, vi } from "vitest";
import {
  attachWorkspacePairDragSource,
  canDragWorkspaceBeside,
} from "./workspace-pair-drag-source";
import { parseWorkspacePairDragData, WORKSPACE_PAIR_DRAG_TYPE } from "./workspace-pair-store";

const active = { serverId: "host-a", workspaceId: "workspace-a" };
const candidate = { serverId: "host-b", workspaceId: "workspace-b" };
const element = document.createElement("div");

afterEach(() => element.remove());

function dragStart() {
  const setData = vi.fn();
  const event = new Event("dragstart", { bubbles: true, cancelable: true }) as DragEvent;
  Object.defineProperty(event, "dataTransfer", {
    value: { setData, effectAllowed: "" },
  });
  element.dispatchEvent(event);
  return setData;
}

test("a row publishes the workspace the deck drop zone expects", () => {
  document.body.appendChild(element);
  const dispose = attachWorkspacePairDragSource(element, candidate);
  const setData = dragStart();
  expect(setData).toHaveBeenCalledExactlyOnceWith(
    WORKSPACE_PAIR_DRAG_TYPE,
    JSON.stringify(candidate),
  );
  expect(parseWorkspacePairDragData(setData.mock.calls[0]?.[1] ?? "")).toEqual(candidate);
  dispose();
  expect(dragStart()).not.toHaveBeenCalled();
});

test("only a distinct workspace on a roomy desktop row can be dragged beside", () => {
  const base = { isWeb: true, isCompact: false, active, selection: candidate };
  expect(canDragWorkspaceBeside(base)).toBe(true);
  expect(canDragWorkspaceBeside({ ...base, isWeb: false })).toBe(false);
  expect(canDragWorkspaceBeside({ ...base, isCompact: true })).toBe(false);
  expect(canDragWorkspaceBeside({ ...base, active: null })).toBe(false);
  expect(canDragWorkspaceBeside({ ...base, selection: active })).toBe(false);
});
