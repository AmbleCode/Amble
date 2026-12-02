import { expect, test, vi } from "vitest";
import { captureAccountSessionScope } from "./index";
import { notifyAccountSession } from "../session-events";

const account = vi.hoisted(() => ({ generation: 0 }));
vi.mock("../runtime", () => ({
  getAccountSessionGeneration: () => account.generation,
  getAccountBridge: () => undefined,
  getAccountAccessToken: async () => null,
  isAccountSessionCurrent: () => false,
}));

test("same-generation retirement permanently denies the captured operation", () => {
  const scope = captureAccountSessionScope();
  expect(scope.isCurrent()).toBe(true);
  notifyAccountSession("retirement");
  expect(scope.isCurrent()).toBe(false);
  notifyAccountSession("initial-discovery");
  expect(scope.isCurrent()).toBe(false);
  scope.release();
});

test("initial discovery retains authority and later independent epoch change denies it", () => {
  const scope = captureAccountSessionScope();
  account.generation += 1;
  notifyAccountSession("initial-discovery");
  expect(scope.isCurrent()).toBe(true);
  account.generation += 1;
  expect(scope.isCurrent()).toBe(false);
  scope.release();
});

test("released scopes cannot become current again and fresh operations remain independent", () => {
  const old = captureAccountSessionScope();
  old.release();
  old.release();
  const fresh = captureAccountSessionScope();
  expect(old.isCurrent()).toBe(false);
  expect(fresh.isCurrent()).toBe(true);
  fresh.release();
});
