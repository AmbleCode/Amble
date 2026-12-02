import { expect, test, vi } from "vitest";
import { waitForPreviewDocument, type PreviewLoadState } from "./readiness";

test("waits for a private document, then its completed load", async () => {
  let state: PreviewLoadState = { url: "about:blank", isLoading: false, lastError: null };
  let step = 0;
  const sleep = vi.fn(async () => {
    state = {
      url: "http://private.localhost:9000",
      profilePartition: "amble-private-test",
      isLoading: ++step === 1,
      lastError: null,
    };
  });
  await waitForPreviewDocument({ read: () => state, isActive: () => true, sleep });
  expect(sleep).toHaveBeenCalledTimes(2);
});
test("does not reveal a failed document", async () => {
  await expect(
    waitForPreviewDocument({
      read: () => ({ url: "http://private.localhost", isLoading: false, lastError: "failed" }),
      isActive: () => true,
    }),
  ).rejects.toThrow("PREVIEW_DISCONNECTED");
});
test("cancellation releases the waiter without waiting for a document", async () => {
  let active = true;
  await waitForPreviewDocument({
    read: () => undefined,
    isActive: () => active,
    sleep: async () => {
      active = false;
    },
  });
});
test("a slow document keeps waiting, says so once after 30 seconds and never times out", async () => {
  let time = 0;
  let active = true;
  const onSlow = vi.fn();
  await waitForPreviewDocument({
    read: () => undefined,
    isActive: () => active,
    onSlow,
    now: () => time,
    sleep: async () => {
      time += 10_000;
      if (time >= 600_000) active = false;
    },
  });
  expect(onSlow).toHaveBeenCalledTimes(1);
});

test("a denied lease reports its failure before any document exists", async () => {
  const sleep = vi.fn();
  await expect(
    waitForPreviewDocument({
      read: () => undefined,
      readFailure: () => "PREVIEW_PAID_REQUIRED",
      isActive: () => true,
      sleep,
    }),
  ).rejects.toThrow("PREVIEW_PAID_REQUIRED");
  expect(sleep).not.toHaveBeenCalled();
});
