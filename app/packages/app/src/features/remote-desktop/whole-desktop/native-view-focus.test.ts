import { afterEach, expect, it, vi } from "vitest";
import { createNativeViewFocusBridge } from "./native-view-focus";
afterEach(() => vi.useRealTimers());
const region = { x: 0.25, y: 0.25, width: 0.5, height: 0.5 };
it("requires a page acknowledgement and ignores a different request", async () => {
  let script = "";
  const bridge = createNativeViewFocusBridge((value) => {
    script = value;
  });
  const pending = bridge.focus(region);
  const requestId = JSON.parse(script.match(/ambleFocusDesktopRegion\(("[^"]+")/)![1]!);
  bridge.receive("unrelated", 4);
  bridge.receive(requestId, 2);
  expect(await pending).toEqual({ scale: 2 });
  bridge.dispose();
});
it("fails on timeout, disposal or missing page dimensions and isolates replacement pages", async () => {
  vi.useFakeTimers();
  let script = "";
  const bridge = createNativeViewFocusBridge((value) => {
    script = value;
  });
  const first = bridge.focus(region);
  const assertion = expect(first).rejects.toThrow("not confirmed");
  await vi.advanceTimersByTimeAsync(3000);
  await assertion;
  const second = bridge.focus(region);
  const disposed = expect(second).rejects.toThrow("not confirmed");
  bridge.dispose();
  await disposed;
  await expect(bridge.focus(region)).rejects.toThrow("ended");
  const previous = script;
  const replacement = createNativeViewFocusBridge((value) => {
    script = value;
  });
  const third = replacement.focus(region);
  const denied = expect(third).rejects.toThrow("not confirmed");
  expect(script).not.toBe(previous);
  replacement.receive(JSON.parse(script.match(/ambleFocusDesktopRegion\(("[^"]+")/)![1]!), null);
  await denied;
  replacement.dispose();
});
