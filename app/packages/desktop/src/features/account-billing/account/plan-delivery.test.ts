import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, expect, test, vi } from "vitest";
import { createPendingSignOutStore } from "./pending-sign-out.js";
import { createPlanDelivery, PLAN_FREE } from "./plan-delivery.js";

const dirs: string[] = [];
afterEach(() => {
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true });
});

function fixture(directory = mkdtempSync(join(tmpdir(), "amble-plan-delivery-"))) {
  dirs.push(directory);
  const state = { signedIn: true, reachable: true };
  const post = vi.fn(async (_body: unknown) => {
    if (!state.reachable) throw new Error("not listening");
  });
  const delivery = createPlanDelivery({
    pendingFree: createPendingSignOutStore(directory, "plan-free"),
    signedIn: () => state.signedIn,
    post,
  });
  return { directory, state, post, delivery };
}

test("a quit or lapsed lease says nothing about the plan", async () => {
  const f = fixture();
  await f.delivery.deliver(null);
  expect(f.post).toHaveBeenLastCalledWith({});
});

test("a sign-out or Free answer is sent until the computer accepts it, even after a restart", async () => {
  const f = fixture();
  f.delivery.free();
  f.state.signedIn = false;
  f.state.reachable = false;
  await expect(f.delivery.deliver(null)).rejects.toThrow("not listening");
  const next = fixture(f.directory);
  next.state.signedIn = false;
  await next.delivery.deliver(null);
  expect(next.post).toHaveBeenLastCalledWith(PLAN_FREE);
  await next.delivery.deliver(null);
  expect(next.post).toHaveBeenLastCalledWith({});
});

test("a late lease from the signed-out account does not forget the sign-out", async () => {
  const f = fixture();
  f.delivery.free();
  f.state.signedIn = false;
  await f.delivery.deliver({ tier: "premium" });
  await f.delivery.deliver(null);
  expect(f.post).toHaveBeenLastCalledWith(PLAN_FREE);
});

test("signing in again replaces an undelivered sign-out", async () => {
  const f = fixture();
  f.delivery.free();
  await f.delivery.deliver({ tier: "premium" });
  await f.delivery.deliver(null);
  expect(f.post).toHaveBeenLastCalledWith({});
});
