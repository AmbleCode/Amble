import { expect, test } from "vitest";
import {
  diagnoseNativePreview,
  diagnoseNativePreviewAsync,
  nativePreviewBrowserOperation,
  observeNativePreviewResponse,
  type NativePreviewDiagnostic,
} from "./diagnostics.js";

test("diagnostics retain only fixed stages, outcomes and allowlisted codes", async () => {
  const events: NativePreviewDiagnostic[] = [];
  expect(
    diagnoseNativePreview(
      (event) => events.push(event),
      "admission-parse",
      () => 3,
    ),
  ).toBe(3);
  const secret = new Error("credential=private; ws://private; SDP; frame contents");
  await expect(
    diagnoseNativePreviewAsync(
      (event) => events.push(event),
      "browser-request",
      async () => {
        throw secret;
      },
      "open-tester",
    ),
  ).rejects.toBe(secret);
  expect(events).toEqual([
    { phase: "admission-parse", outcome: "started" },
    { phase: "admission-parse", outcome: "completed" },
    { phase: "browser-request", outcome: "started", operation: "open-tester" },
    {
      phase: "browser-request",
      outcome: "failed",
      operation: "open-tester",
      code: "PREVIEW_ACCESS_DENIED",
    },
  ]);
  expect(events.every(Object.isFrozen)).toBe(true);
  expect(JSON.stringify(events)).not.toContain("private");
  const denied = new Error("PREVIEW_DISCONNECTED");
  expect(() =>
    diagnoseNativePreview(
      (event) => events.push(event),
      "native-binding",
      () => {
        throw denied;
      },
    ),
  ).toThrow(denied);
  expect(events.at(-1)?.code).toBe("PREVIEW_DISCONNECTED");
});

test("observer failures cannot alter success, original failure or later cleanup", async () => {
  const observer = () => {
    throw new Error("observer failed");
  };
  expect(diagnoseNativePreview(observer, "admission-parse", () => 4)).toBe(4);
  expect(await diagnoseNativePreviewAsync(observer, "transport-connect", async () => 5)).toBe(5);
  const original = new Error("private failure");
  let cleaned = false;
  await expect(
    diagnoseNativePreviewAsync(observer, "native-open-response", async () => {
      try {
        throw original;
      } finally {
        cleaned = true;
      }
    }),
  ).rejects.toBe(original);
  expect(cleaned).toBe(true);
  const hostile = new Error();
  Object.defineProperty(hostile, "message", {
    get() {
      throw new Error("private getter");
    },
  });
  let caught: unknown;
  try {
    diagnoseNativePreview(observer, "native-binding", () => {
      throw hostile;
    });
  } catch (error) {
    caught = error;
  }
  expect(caught).toBe(hostile);
});

test("native response observation retains only the shared denial schema's fixed code", () => {
  const events: NativePreviewDiagnostic[] = [];
  const observe = (event: NativePreviewDiagnostic) => {
    events.push(event);
  };
  observeNativePreviewResponse(observe, {
    type: "amble.preview.denied",
    code: "PAIRING_REAPPROVAL_REQUIRED",
  });
  observeNativePreviewResponse(observe, {
    type: "amble.preview.denied",
    code: "private credential",
  });
  observeNativePreviewResponse(observe, {
    type: "amble.native.opened",
    binding: "private content",
  });
  observeNativePreviewResponse(observe, {
    type: "amble.preview.denied",
    code: "PREVIEW_ACCESS_DENIED",
    private: "secret",
  });
  expect(events).toEqual([
    {
      phase: "native-response",
      outcome: "failed",
      response: "preview-denied",
      code: "PAIRING_REAPPROVAL_REQUIRED",
    },
    { phase: "native-response", outcome: "completed", response: "unknown" },
    { phase: "native-response", outcome: "completed", response: "native-opened" },
    { phase: "native-response", outcome: "completed", response: "unknown" },
  ]);
  expect(JSON.stringify(events)).not.toMatch(/private|secret/);
  expect(() =>
    observeNativePreviewResponse(() => {
      throw new Error("observer");
    }, {}),
  ).not.toThrow();
});

test("HTTP operation observation never exposes request contents or arbitrary names", () => {
  expect(
    nativePreviewBrowserOperation({ operation: "identity-begin", credential: "private" }),
  ).toBe("identity-begin");
  expect(nativePreviewBrowserOperation({ operation: "private" })).toBe("unknown");
  expect(nativePreviewBrowserOperation(null)).toBe("unknown");
  expect(
    nativePreviewBrowserOperation({
      get operation() {
        throw new Error("private");
      },
    }),
  ).toBe("unknown");
});
