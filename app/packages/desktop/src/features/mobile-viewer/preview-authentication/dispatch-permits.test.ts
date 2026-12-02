import { expect, test } from "vitest";
import { PreviewAuthDispatchPermits } from "./dispatch-permits.js";
test("one-use permits bind the exact guest, live owner and deadline, with bounded cleanup", () => {
  const owner = new PreviewAuthDispatchPermits();
  const guest = {};
  let current = true;
  const permit = owner.issue(guest, () => {
    if (!current) throw new Error("PREVIEW_AUTH_CHANGED");
  });
  expect(owner.consume({}, permit.id)).toBe("PREVIEW_AUTH_CHANGED");
  expect(
    owner.consume(guest, {
      toString() {
        throw new Error("must not coerce");
      },
    }),
  ).toBe("PREVIEW_AUTH_CHANGED");
  expect(owner.consume(guest, permit.id)).toBe("allowed");
  expect(owner.consume(guest, permit.id)).toBe("PREVIEW_AUTH_CHANGED");
  const transferred = owner.issue(guest, () => {
    if (!current) throw new Error("PREVIEW_AUTH_CHANGED");
  });
  current = false;
  expect(owner.consume(guest, transferred.id)).toBe("PREVIEW_AUTH_CHANGED");
  const expired = owner.issue(guest, () => {
    throw new Error("PREVIEW_AUTH_EXPIRED");
  });
  expect(owner.consume(guest, expired.id)).toBe("PREVIEW_AUTH_EXPIRED");
  const retired = owner.issue(guest, () => {});
  owner.retire(guest);
  expect(owner.consume(guest, retired.id)).toBe("PREVIEW_AUTH_CHANGED");
  const disposed = owner.issue(guest, () => {});
  disposed.dispose();
  expect(owner.consume(guest, disposed.id)).toBe("PREVIEW_AUTH_CHANGED");
});
