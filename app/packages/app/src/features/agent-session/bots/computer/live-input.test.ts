import { expect, test } from "vitest";
import type { LiveInputEvent } from "./live-browser";
import { createInputQueue, liveKeyName, textChange } from "./live-input";

test("input leaves one at a time, in order, without a backlog of moves and scrolls", async () => {
  const sent: LiveInputEvent[] = [];
  let release: () => void = () => undefined;
  const send = createInputQueue(
    (event) =>
      new Promise<void>((resolve) => {
        sent.push(event);
        release = resolve;
      }),
  );
  const move = (x: number): LiveInputEvent => ({ type: "mouse", action: "move", x, y: 0 });
  const wheel = (deltaY: number): LiveInputEvent => ({
    type: "wheel",
    x: 1,
    y: 1,
    deltaX: 0,
    deltaY,
  });
  send(move(1));
  send(move(2));
  send(move(3));
  send(wheel(10));
  send(wheel(15));
  send({ type: "text", text: "a" });
  expect(sent).toEqual([move(1)]);
  for (let index = 0; index < 4; index += 1) {
    release();
    await new Promise((resolve) => setTimeout(resolve, 0));
  }
  expect(sent).toEqual([move(1), move(3), wheel(25), { type: "text", text: "a" }]);
});

test("keys the computer cannot press are not sent", () => {
  expect(liveKeyName(" ")).toBe("Space");
  expect(liveKeyName("é")).toBe("é");
  expect(liveKeyName("ArrowUp")).toBe("ArrowUp");
  expect(liveKeyName("Unidentified")).toBeNull();
  expect(liveKeyName("CapsLock")).toBeNull();
});

test("a phone field's rewrite becomes rub-outs and typing", () => {
  expect(textChange(" ", " h")).toEqual({ erased: 0, typed: "h" });
  expect(textChange(" helo", " hello ")).toEqual({ erased: 1, typed: "lo " });
  expect(textChange(" ", "")).toEqual({ erased: 1, typed: "" });
});
