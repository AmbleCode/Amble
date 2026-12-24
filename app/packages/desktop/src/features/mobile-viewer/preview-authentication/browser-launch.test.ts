import { afterEach, expect, test, vi } from "vitest";
import { PreviewAuthBrowserDepartures, parsePreviewAuthDeviceReturn } from "./browser-launch.js";
afterEach(() => vi.useRealTimers());
test("device-local launch returns to exact live owner once, never credentials", async () => {
  vi.useFakeTimers();
  const open = vi.fn(async () => {}),
    returned = vi.fn();
  let current = true;
  const browser = new PreviewAuthBrowserDepartures(open);
  const id = "a".repeat(32),
    other = "b".repeat(32);
  const assertCurrent = () => {
    if (!current) throw new Error("PREVIEW_AUTH_CHANGED");
  };
  await browser.launch({
    key: "viewer-one",
    attemptId: id,
    deadline: Date.now() + 30000,
    url: "https://auth.example.com/start?request=public",
    assertCurrent,
    returned,
  });
  expect(new URL(open.mock.calls[0]![0]).searchParams.get("amble_return")).toBe(
    `amble://preview-auth/return?attempt=${id}`,
  );
  browser.receive(`amble://preview-auth/return?attempt=${other}`);
  expect(returned).not.toHaveBeenCalled();
  browser.receive(`amble://preview-auth/return?attempt=${id}`);
  browser.receive(`amble://preview-auth/return?attempt=${id}`);
  expect(returned).toHaveBeenCalledTimes(1);
  await browser.launch({
    key: "viewer-one",
    attemptId: other,
    deadline: Date.now() + 30000,
    url: "https://auth.example.com/start",
    assertCurrent,
    returned,
  });
  current = false;
  browser.receive(`amble://preview-auth/return?attempt=${other}`);
  expect(returned).toHaveBeenCalledTimes(1);
});
test("expiry, closed owner, malformed return and nonpublic URL cannot deliver", async () => {
  vi.useFakeTimers();
  const returned = vi.fn(),
    browser = new PreviewAuthBrowserDepartures(async () => {}),
    id = "a".repeat(32);
  const record = {
    key: "viewer",
    attemptId: id,
    deadline: Date.now() + 1000,
    url: "https://auth.example.com/start",
    assertCurrent: () => {},
    returned,
  };
  await browser.launch(record);
  await vi.advanceTimersByTimeAsync(1001);
  browser.receive(`amble://preview-auth/return?attempt=${id}`);
  expect(returned).not.toHaveBeenCalled();
  expect(
    parsePreviewAuthDeviceReturn(`amble://preview-auth/return?attempt=${id}&code=bad`),
  ).toBeNull();
  await expect(
    browser.launch({ ...record, deadline: Date.now() + 1000, url: "https://localhost/start" }),
  ).rejects.toThrow("PREVIEW_AUTH_SETUP_REQUIRED");
  await browser.launch({ ...record, deadline: Date.now() + 1000 });
  browser.close("viewer");
  browser.receive(`amble://preview-auth/return?attempt=${id}`);
  expect(returned).not.toHaveBeenCalled();
});
