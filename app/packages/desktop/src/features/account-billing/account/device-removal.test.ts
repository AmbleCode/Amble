import { expect, test, vi } from "vitest";
import { createAccountDeviceRemovalWatch } from "./device-removal.js";
import { publicAccountStatus } from "./status.js";

function fixture() {
  let state: unknown = { state: "none" };
  const local = vi.fn(async (_route: string): Promise<unknown> => {
    if (state instanceof Error) throw state;
    return state;
  });
  const report = vi.fn();
  const watch = createAccountDeviceRemovalWatch({ localRequest: local, report });
  return {
    watch,
    local,
    report,
    daemon(next: "none" | "pending" | "unsaved" | Error) {
      state = next instanceof Error ? next : { state: next };
    },
  };
}
const signedOut = publicAccountStatus({ phase: "signed-out" });

test("a pending removal names the problem and the next step, until the computer finishes it", async () => {
  const f = fixture();
  f.daemon("pending");
  await f.watch.check();
  expect(f.local).toHaveBeenCalledWith("/device-removal");
  const status = f.watch.annotate(signedOut);
  expect(status.warning).toContain("could not be removed from this computer");
  expect(status.warning).toContain("Free up disk space, then restart Amble");
  expect(status).toMatchObject({ phase: "signed-out", code: "ACCOUNT_AUTH_REQUIRED" });
  expect(f.report).toHaveBeenCalledWith("ACCOUNT_DEVICE_REMOVAL_INCOMPLETE");
  f.daemon("none");
  await f.watch.check();
  expect(f.watch.annotate(signedOut)).toBe(signedOut);
});

test("an unsaved removal asks the owner to remove the devices after restarting", async () => {
  const f = fixture();
  f.daemon("unsaved");
  await f.watch.check();
  expect(f.watch.annotate(signedOut).warning).toContain(
    "restart Amble, then remove those devices in this computer's Devices settings",
  );
});

test("a removal request that fails stays unconfirmed until an account binds again", async () => {
  const f = fixture();
  f.daemon(new Error("ACCOUNT_ACCESS_UNAVAILABLE"));
  await f.watch.failed();
  expect(f.watch.annotate(signedOut).warning).toContain("could not confirm");
  expect(f.report).toHaveBeenCalledWith("ACCOUNT_DEVICE_REMOVAL_UNCONFIRMED");
  // A computer that lost the request has nothing pending; that confirms nothing.
  f.daemon("none");
  await f.watch.check();
  expect(f.watch.annotate(signedOut).warning).toContain("could not confirm");
  f.watch.bound();
  expect(f.watch.annotate(signedOut)).toBe(signedOut);
});

test("the computer's own answer replaces an unconfirmed warning", async () => {
  const f = fixture();
  f.daemon("pending");
  await f.watch.failed();
  expect(f.watch.annotate(signedOut).warning).toContain("could not be removed");
});

test("an older computer without the route, or an unreadable answer, adds no warning", async () => {
  const f = fixture();
  f.daemon(new Error("PREVIEW_OWNER_REQUEST_DENIED"));
  await f.watch.check();
  f.local.mockResolvedValueOnce({ unexpected: true });
  await f.watch.check();
  expect(f.watch.annotate(signedOut)).toBe(signedOut);
  expect(f.report).not.toHaveBeenCalled();
});

test("a sign-out the computer completed ends an unconfirmed warning", async () => {
  const f = fixture();
  await f.watch.failed();
  expect(f.watch.annotate(signedOut).warning).toContain("could not confirm");
  await f.watch.signedOut();
  expect(f.watch.annotate(signedOut)).toBe(signedOut);
  // What the computer still reports as pending is shown regardless.
  f.daemon("pending");
  await f.watch.signedOut();
  expect(f.watch.annotate(signedOut).warning).toContain("could not be removed");
});
