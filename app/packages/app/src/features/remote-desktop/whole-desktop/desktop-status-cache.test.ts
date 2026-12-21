import { expect, test } from "vitest";
import type { StreamDesktopAvailability } from "@getpaseo/protocol/whole-desktop";
import {
  forgetDesktopStatus,
  rememberDesktopStatus,
  takeFreshDesktopStatus,
} from "./desktop-status-cache";

const availability: StreamDesktopAvailability = {
  available: true,
  protocol: "native",
  reason: null,
  screens: [{ id: "screen-1", label: "Display", width: 1920, height: 1080 }],
};

test("a fresh remembered status is handed to the viewer only once", () => {
  const client = {};
  rememberDesktopStatus(client, availability);
  expect(takeFreshDesktopStatus(client)).toBe(availability);
  expect(takeFreshDesktopStatus(client)).toBeNull();
});

test("stale or forgotten status is never reused", () => {
  const staleClient = {};
  rememberDesktopStatus(staleClient, availability);
  expect(takeFreshDesktopStatus(staleClient, -1)).toBeNull();

  const forgottenClient = {};
  rememberDesktopStatus(forgottenClient, availability);
  forgetDesktopStatus(forgottenClient);
  expect(takeFreshDesktopStatus(forgottenClient)).toBeNull();

  const unavailableClient = {};
  rememberDesktopStatus(unavailableClient, {
    available: false,
    protocol: null,
    reason: "not-configured",
  });
  expect(takeFreshDesktopStatus(unavailableClient)).toBeNull();
});
