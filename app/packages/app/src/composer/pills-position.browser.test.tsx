import React, { act } from "react";
import type { Root } from "react-dom/client";
import { createRegistriesRoot } from "@/core-actions/testing";
import { Text, View } from "react-native";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { MobilePanelsProvider } from "@/mobile-panels/provider";
import type { ComposerPillsPosition } from "@/hooks/use-settings";
import { arrangePillsAroundList } from "./pills-around-list";
import { ComposerTrackBar, ComposerTrackPill } from "./tracks";

beforeEach(() => vi.stubGlobal("React", React));

let root: Root | null = null;
let container: HTMLDivElement | null = null;

afterEach(() => {
  act(() => root?.unmount());
  container?.remove();
  root = null;
});

const SEGMENTS = [{ bucket: null, text: "3 subagents" }];
const PANE = { position: "relative", height: 400, width: 600 } as const;
const LIST = { flex: 1 } as const;

function Chat({ position }: { position: ComposerPillsPosition }) {
  const pills = (
    <ComposerTrackBar placement={position}>
      <ComposerTrackPill testID="pill" segments={SEGMENTS} panelTitle="Subagents">
        <Text>row</Text>
      </ComposerTrackPill>
    </ComposerTrackBar>
  );
  return (
    <MobilePanelsProvider>
      <View style={PANE}>
        {arrangePillsAroundList(position, pills, <View testID="list" style={LIST} />)}
      </View>
    </MobilePanelsProvider>
  );
}

function element(testID: string): HTMLElement {
  const found = document.querySelector<HTMLElement>(`[data-testid="${testID}"]`);
  if (!found) throw new Error(`${testID} did not render`);
  return found;
}

function render(position: ComposerPillsPosition) {
  act(() => root?.render(<Chat position={position} />));
  return {
    pill: element("pill").getBoundingClientRect(),
    list: element("list").getBoundingClientRect(),
  };
}

describe("composer pills position", () => {
  it("floats the pills over the end of the list, or lays them out on top of it", () => {
    container = document.createElement("div");
    document.body.appendChild(container);
    root = createRegistriesRoot(container);

    const bottom = render("bottom");
    const list = element("list");
    expect(bottom.pill.top).toBeGreaterThan(bottom.list.top + bottom.list.height / 2);
    expect(bottom.pill.bottom).toBeLessThanOrEqual(bottom.list.bottom);

    const top = render("top");
    expect(top.pill.bottom).toBeLessThanOrEqual(top.list.top);
    // The list is moved, not remounted, so its scroll position survives the change.
    expect(element("list")).toBe(list);

    const back = render("bottom");
    expect(back.pill.top).toBeGreaterThan(back.list.top + back.list.height / 2);
  });
});
