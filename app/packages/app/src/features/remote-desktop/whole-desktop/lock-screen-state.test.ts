import { describe, expect, test } from "vitest";
import {
  INITIAL_LOCK_SCREEN,
  nextLockScreenState,
  type LockScreenEvent,
} from "./lock-screen-state";

const client = {};
const status = (locked: boolean): LockScreenEvent => ({ type: "status", client, locked });
const service = (unlocked: boolean): LockScreenEvent => ({ type: "service", unlocked });
const after = (...events: LockScreenEvent[]) =>
  events.reduce(nextLockScreenState, INITIAL_LOCK_SCREEN);

describe("covering the stream with the lock screen", () => {
  test("a daemon report alone never uncovers it", () => {
    expect(after(status(true)).covered).toBe(true);
    expect(after(status(true), status(false), status(false)).covered).toBe(true);
  });

  test("the service's word uncovers it, in either order", () => {
    expect(after(status(true), status(false), service(true)).covered).toBe(false);
    expect(after(status(true), service(true), status(false)).covered).toBe(false);
  });

  test("the service's word about an earlier lock is forgotten", () => {
    expect(
      after(status(true), service(true), status(false), status(true), status(false)).covered,
    ).toBe(true);
  });

  test("the person can ask for the screen back only once it is reported unlocked", () => {
    expect(after(status(true), { type: "return" }).covered).toBe(true);
    expect(after(status(true), status(false), { type: "return" }).covered).toBe(false);
  });
});
