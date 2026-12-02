/** @vitest-environment jsdom */
import { afterEach, expect, test, vi } from "vitest";
import { attachWorkspacePairDropZone, workspacePairSideAt } from "./workspace-pair-drop-zone";
import { WORKSPACE_PAIR_DRAG_TYPE } from "./workspace-pair-store";

const active = { serverId: "host-a", workspaceId: "workspace-a" };
const candidate = { serverId: "host-b", workspaceId: "workspace-b" };
const element = document.createElement("div");

afterEach(() => element.remove());

function drag(type: string, payload: string, x: number, name: "dragover" | "drop") {
  const event = new Event(name, { bubbles: true, cancelable: true }) as DragEvent;
  Object.defineProperties(event, {
    clientX: { value: x },
    dataTransfer: {
      value: { types: [type], getData: () => payload },
    },
  });
  element.dispatchEvent(event);
  return event;
}

test("accepts only a known distinct workspace at a side edge", () => {
  document.body.appendChild(element);
  vi.spyOn(element, "getBoundingClientRect").mockReturnValue({
    left: 100,
    width: 800,
  } as DOMRect);
  const hover = vi.fn();
  const drop = vi.fn();
  const dispose = attachWorkspacePairDropZone(element, {
    primary: active,
    exists: (selection) => selection.workspaceId === candidate.workspaceId,
    hover,
    drop,
  });
  const payload = JSON.stringify(candidate);
  expect(drag(WORKSPACE_PAIR_DRAG_TYPE, payload, 110, "dragover").defaultPrevented).toBe(true);
  expect(hover).toHaveBeenLastCalledWith("left");
  drag(WORKSPACE_PAIR_DRAG_TYPE, payload, 500, "drop");
  expect(drop).not.toHaveBeenCalled();
  drag(WORKSPACE_PAIR_DRAG_TYPE, JSON.stringify(active), 890, "drop");
  expect(drop).not.toHaveBeenCalled();
  drag(WORKSPACE_PAIR_DRAG_TYPE, payload, 890, "drop");
  expect(drop).toHaveBeenCalledExactlyOnceWith(candidate, "right");
  dispose();
  drag(WORKSPACE_PAIR_DRAG_TYPE, payload, 110, "drop");
  expect(drop).toHaveBeenCalledTimes(1);
});

test("drop regions stay out of the center and outside a narrow pane", () => {
  expect(workspacePairSideAt({ left: 100, width: 800 } as DOMRect, 500)).toBeNull();
  expect(workspacePairSideAt({ left: 100, width: 800 } as DOMRect, 50)).toBeNull();
  expect(workspacePairSideAt({ left: 100, width: 300 } as DOMRect, 110)).toBeNull();
});
