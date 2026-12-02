import { expect, it } from "vitest";
import { resolveSendBehaviorPlacement, type SendBehaviorPlacement } from "./layout";
const measured = { availableHeight: 28, width: 92, menuWidth: 28, height: 28, finePointer: true };
const resolve = (placement: SendBehaviorPlacement, availableWidth: number) =>
  resolveSendBehaviorPlacement({ ...measured, placement, availableWidth });
it("selects legacy, one-icon menu or all three from actual free space", () => {
  expect(resolve("legacy", 39)).toBe("legacy");
  expect(resolve("legacy", 40)).toBe("menu");
  expect(resolve("legacy", 103)).toBe("menu");
  expect(resolve("legacy", 104)).toBe("inline");
});
it("keeps 12px hysteresis between menu and all three", () => {
  for (const width of [104, 103, 100, 93, 92]) expect(resolve("inline", width)).toBe("inline");
  expect(resolve("inline", 91)).toBe("menu");
  for (const width of [92, 100, 103]) expect(resolve("menu", width)).toBe("menu");
  expect(resolve("menu", 104)).toBe("inline");
});
it("keeps 12px hysteresis between legacy and one icon", () => {
  for (const width of [40, 39, 32, 28]) expect(resolve("menu", width)).toBe("menu");
  expect(resolve("menu", 27)).toBe("legacy");
  for (const width of [28, 32, 39]) expect(resolve("legacy", width)).toBe("legacy");
  expect(resolve("legacy", 40)).toBe("menu");
});
it("can cross directly between all three and legacy", () => {
  expect(resolve("inline", 27)).toBe("legacy");
  expect(resolve("legacy", 200)).toBe("inline");
});
it("recovers immediately when content changes leave enough real space", () => {
  const input = { ...measured, contentChanged: true };
  expect(resolveSendBehaviorPlacement({ ...input, placement: "menu", availableWidth: 92 })).toBe(
    "inline",
  );
  expect(resolveSendBehaviorPlacement({ ...input, placement: "menu", availableWidth: 91 })).toBe(
    "menu",
  );
  expect(resolveSendBehaviorPlacement({ ...input, placement: "legacy", availableWidth: 28 })).toBe(
    "menu",
  );
  expect(resolveSendBehaviorPlacement({ ...input, placement: "legacy", availableWidth: 27 })).toBe(
    "legacy",
  );
});
it("retains legacy for touch, unmeasured controls and insufficient height", () => {
  const input = { ...measured, placement: "inline" as const, availableWidth: 300 };
  for (const override of [
    { finePointer: false },
    { width: 0 },
    { menuWidth: 0 },
    { height: 0 },
    { availableHeight: 27 },
  ]) {
    expect(resolveSendBehaviorPlacement({ ...input, ...override })).toBe("legacy");
  }
});
