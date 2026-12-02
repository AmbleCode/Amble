import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, expect, test, vi } from "vitest";
import { page } from "vitest/browser";
import { Pressable, Text, View } from "react-native";
import { ViewSwitchGesture } from "./view-switch";

const container = document.createElement("div");
document.body.append(container);
const root = createRoot(container);
const chromeStyle = { flexDirection: "row" as const, minHeight: 44 };
const tabStyle = { flex: 1, minHeight: 44 };
const contentStyle = { height: 200 };
afterEach(async () => {
  await act(async () => root.render(null));
});
let touchTimestamp = 1000;
function touch(target: Element, type: string, x: number, y = 20) {
  const point = new Touch({ identifier: 0, target, clientX: x, clientY: y, pageX: x, pageY: y });
  const ending = type === "touchend" || type === "touchcancel";
  const event = new TouchEvent(type, {
    bubbles: true,
    cancelable: true,
    touches: ending ? [] : [point],
    targetTouches: ending ? [] : [point],
    changedTouches: [point],
  });
  Object.defineProperty(event, "timeStamp", { value: (touchTimestamp += 20) });
  target.dispatchEvent(event);
}

function multipleTouches(target: Element, type: string, touches: Touch[], changedTouches: Touch[]) {
  const event = new TouchEvent(type, {
    bubbles: true,
    cancelable: true,
    touches,
    targetTouches: touches,
    changedTouches,
  });
  Object.defineProperty(event, "timeStamp", { value: (touchTimestamp += 20) });
  target.dispatchEvent(event);
}
async function swipe(target: Element, left: boolean) {
  await act(async () => {
    touch(target, "touchstart", left ? 240 : 40);
    touch(target, "touchmove", left ? 210 : 70);
    touch(target, "touchmove", left ? 100 : 180);
    touch(target, "touchend", left ? 100 : 180);
  });
}
function Chrome({
  scope = "host:workspace",
  onLeft,
  onRight,
}: {
  scope?: string;
  onLeft(): void;
  onRight(): void;
}) {
  return (
    <>
      <ViewSwitchGesture
        scopeKey={scope}
        onSwipeLeft={onLeft}
        onSwipeRight={onRight}
        style={chromeStyle}
      >
        <Pressable
          accessibilityRole="tab"
          accessibilityLabel="App"
          onPress={onRight}
          style={tabStyle}
        >
          <Text>App</Text>
        </Pressable>
        <Pressable
          accessibilityRole="tab"
          accessibilityLabel="Agent"
          onPress={onLeft}
          style={tabStyle}
        >
          <Text>Agent</Text>
        </Pressable>
      </ViewSwitchGesture>
      <View testID="viewed-content" style={contentStyle}>
        <Text>Interactive app content</Text>
      </View>
    </>
  );
}

test.each([390, 1024])(
  "real chrome supports directional touch swipes and tap fallback at %spx",
  async (width) => {
    await page.viewport(width, 700);
    const left = vi.fn(),
      right = vi.fn();
    await act(async () => root.render(<Chrome onLeft={left} onRight={right} />));
    const chrome = page.getByRole("tab", { name: "Agent" }).element();
    await swipe(chrome, true);
    expect(left).toHaveBeenCalledOnce();
    await swipe(page.getByRole("tab", { name: "App" }).element(), false);
    expect(right).toHaveBeenCalledOnce();
    await page.getByRole("tab", { name: "Agent" }).click();
    expect(left).toHaveBeenCalledTimes(2);
    await swipe(page.getByTestId("viewed-content").element(), true);
    expect(left).toHaveBeenCalledTimes(2);
  },
);

test("a canceled real touch sequence and changed scope cannot commit navigation", async () => {
  const left = vi.fn(),
    right = vi.fn();
  await act(async () => root.render(<Chrome onLeft={left} onRight={right} />));
  const target = page.getByRole("tab", { name: "Agent" }).element();
  await act(async () => {
    touch(target, "touchstart", 240);
    touch(target, "touchmove", 210);
    touch(target, "touchcancel", 100);
  });
  expect(left).not.toHaveBeenCalled();
  await act(async () => {
    touch(target, "touchstart", 240);
    touch(target, "touchmove", 210);
  });
  await act(async () =>
    root.render(<Chrome scope="another-workspace" onLeft={left} onRight={right} />),
  );
  await act(async () => {
    touch(target, "touchmove", 100);
    touch(target, "touchend", 100);
  });
  expect(left).not.toHaveBeenCalled();
});

test("rejected vertical and multitouch streams stay canceled until a fresh touch begins", async () => {
  const left = vi.fn(),
    right = vi.fn();
  await act(async () => root.render(<Chrome onLeft={left} onRight={right} />));
  const target = page.getByRole("tab", { name: "App" }).element();
  await act(async () => {
    touch(target, "touchstart", 40);
    touch(target, "touchmove", 50, 100);
    touch(target, "touchmove", 180, 20);
    touch(target, "touchend", 180, 20);
  });
  expect(right).not.toHaveBeenCalled();
  const point = (identifier: number, clientX: number) =>
    new Touch({ identifier, target, clientX, clientY: 20, pageX: clientX, pageY: 20 });
  await act(async () => {
    multipleTouches(
      target,
      "touchstart",
      [point(0, 40), point(1, 60)],
      [point(0, 40), point(1, 60)],
    );
    multipleTouches(target, "touchend", [point(0, 40)], [point(1, 60)]);
    touch(target, "touchmove", 80);
    touch(target, "touchmove", 180);
    touch(target, "touchend", 180);
  });
  expect(right).not.toHaveBeenCalled();
  await swipe(target, false);
  expect(right).toHaveBeenCalledOnce();
});
