import { act, type ReactNode } from "react";
import { flushSync } from "react-dom";
import { createRoot } from "react-dom/client";
import { Text } from "react-native";
import { afterEach, expect, test } from "vitest";
import {
  SplitLayout,
  useWindowSegments,
} from "../../../../../../skills/amble/references/split-display";

// Runs the copyable Expo/React Native starter on react-native-web in real Chromium. Real
// Chromium segments are covered by split-display-segments.test.ts; this frame is nested, so
// the segments are supplied directly.
const container = document.createElement("div");
container.style.cssText = "position:fixed; inset:0; background:#fff;";
document.body.append(container);
const root = createRoot(container);

const PANES: [ReactNode, ReactNode] = [<Text key="a">List</Text>, <Text key="b">Detail</Text>];
const SINGLE = <Text>One</Text>;

function Probe() {
  const { split, arrangement, hinge } = useWindowSegments();
  return <Text testID="probe">{`${split}:${arrangement}:${hinge}`}</Text>;
}

afterEach(() => {
  flushSync(() => root.render(null));
  fold(null);
});

/** Stands in for Chromium's viewport segments so the React wiring is tested deterministically. */
function fold(segments: Array<[number, number, number, number]> | null) {
  const list = segments?.map(([x, y, width, height]) => ({ x, y, width, height })) ?? null;
  Object.defineProperty(window, "viewport", { value: { segments: list }, configurable: true });
  window.dispatchEvent(new Event("resize"));
}

test("the hook reports one screen on an ordinary display", () => {
  flushSync(() => root.render(<Probe />));
  expect(container.textContent).toBe("false:single:0");
});

test("the hook follows the fold appearing and the device rotating", async () => {
  flushSync(() => root.render(<Probe />));
  await act(async () => {
    fold([
      [0, 0, 540, 720],
      [574, 0, 540, 720],
    ]);
  });
  await expect.poll(() => container.textContent).toBe("true:side-by-side:34");
  await act(async () => {
    fold([
      [0, 0, 720, 540],
      [0, 574, 720, 540],
    ]);
  });
  await expect.poll(() => container.textContent).toBe("true:stacked:34");
});

test("SplitLayout puts one pane on each screen", async () => {
  flushSync(() => root.render(<SplitLayout panes={PANES} single={SINGLE} />));
  expect(container.textContent).toBe("One");
  await act(async () => {
    fold([
      [0, 0, 540, 720],
      [574, 0, 540, 720],
    ]);
  });
  await expect.poll(() => container.textContent).toBe("ListDetail");
  const first = container
    .querySelector<HTMLElement>('[data-testid="split-pane-0"]')!
    .getBoundingClientRect();
  const second = container
    .querySelector<HTMLElement>('[data-testid="split-pane-1"]')!
    .getBoundingClientRect();
  expect(first.width).toBe(540);
  expect(second.left - first.right).toBe(34);
});
