import { describe, expect, test } from "vitest";
import { classifyViewerRecovery, extractPreviewCode } from "./viewer-recovery-model";

describe("extractPreviewCode", () => {
  test("finds a bounded diagnostic code in user-facing text", () => {
    expect(extractPreviewCode("PREVIEW_DISCONNECTED · The host disconnected.")).toBe(
      "PREVIEW_DISCONNECTED",
    );
    expect(extractPreviewCode("no code here")).toBeNull();
    expect(extractPreviewCode(null)).toBeNull();
  });
});

describe("classifyViewerRecovery", () => {
  test("a temporary transport interruption offers a target-scoped reconnect", () => {
    const state = classifyViewerRecovery({ viewerStateCode: "PREVIEW_DISCONNECTED" });
    expect(state).toEqual({
      kind: "interrupted",
      code: "PREVIEW_DISCONNECTED",
      canReconnect: true,
      showInvitation: false,
    });
  });

  test("a confirmed revocation never offers repeated reconnect", () => {
    const state = classifyViewerRecovery({ viewerStateCode: "PREVIEW_ACCESS_REVOKED" });
    expect(state?.kind).toBe("revoked");
    expect(state?.canReconnect).toBe(false);
    expect(state?.showInvitation).toBe(true);
  });

  test("an expired session is expiry, and uses the invitation path", () => {
    const state = classifyViewerRecovery({ error: "PREVIEW_SESSION_EXPIRED · expired" });
    expect(state?.kind).toBe("expired");
    expect(state?.canReconnect).toBe(false);
    expect(state?.showInvitation).toBe(true);
  });

  test("a denied invitation is access, not revocation", () => {
    expect(classifyViewerRecovery({ viewerStateCode: "PREVIEW_ACCESS_DENIED" })?.kind).toBe(
      "access",
    );
    expect(classifyViewerRecovery({ viewerStateCode: "PREVIEW_INVITATION_INVALID" })?.kind).toBe(
      "access",
    );
  });

  test("an update-required code is update guidance, not a reconnectable interruption", () => {
    const state = classifyViewerRecovery({ viewerStateCode: "E2EE_UPDATE_REQUIRED" });
    expect(state?.kind).toBe("updateRequired");
    expect(state?.canReconnect).toBe(false);
    expect(state?.showInvitation).toBe(false);
  });

  test("a confirmed revoked viewer state beats stale generic error text", () => {
    const state = classifyViewerRecovery({
      viewerState: "revoked",
      error: "PREVIEW_CLIENT_FAILED · The request failed.",
    });
    expect(state?.kind).toBe("revoked");
    expect(state?.canReconnect).toBe(false);
    expect(state?.showInvitation).toBe(true);
  });

  test("a revoked state code beats stale generic error text", () => {
    const state = classifyViewerRecovery({
      viewerStateCode: "PREVIEW_ACCESS_REVOKED",
      error: "PREVIEW_DISCONNECTED · The host disconnected.",
    });
    expect(state?.kind).toBe("revoked");
    expect(state?.canReconnect).toBe(false);
    expect(state?.showInvitation).toBe(true);
  });

  test("an expired code beats stale generic error text", () => {
    const state = classifyViewerRecovery({
      viewerStateCode: "PREVIEW_SESSION_EXPIRED",
      error: "PREVIEW_CLIENT_FAILED · The request failed.",
    });
    expect(state?.kind).toBe("expired");
    expect(state?.canReconnect).toBe(false);
    expect(state?.showInvitation).toBe(true);
  });

  test("an offline host is unavailable and stays retryable", () => {
    const state = classifyViewerRecovery({ viewerStateCode: "PREVIEW_HOST_UNAVAILABLE" });
    expect(state?.kind).toBe("unavailable");
    expect(state?.canReconnect).toBe(true);
  });

  test("a missing runtime is unsupported", () => {
    const state = classifyViewerRecovery({ error: "RUNTIME_PROFILE_UNSUPPORTED" });
    expect(state?.kind).toBe("unsupported");
    expect(state?.canReconnect).toBe(false);
  });

  test("a render failure is a launch failure, not a revocation", () => {
    expect(classifyViewerRecovery({ viewerStateCode: "PREVIEW_RENDER_FAILED" })?.kind).toBe(
      "launchFailed",
    );
  });

  test("falls back to the bridge state name when no code is present", () => {
    expect(classifyViewerRecovery({ viewerState: "revoked" })?.kind).toBe("revoked");
    expect(classifyViewerRecovery({ viewerState: "disconnected" })?.kind).toBe("interrupted");
    expect(classifyViewerRecovery({ viewerState: "error" })?.kind).toBe("unknown");
  });

  test("an unknown code stays recoverable and is not reported as revocation", () => {
    const state = classifyViewerRecovery({ viewerStateCode: "PREVIEW_SOMETHING_NEW" });
    expect(state?.kind).toBe("unknown");
    expect(state?.canReconnect).toBe(true);
    expect(state?.showInvitation).toBe(false);
  });

  test("a deliberately closed viewer is not a recovery state", () => {
    expect(classifyViewerRecovery({ viewerStateCode: "PREVIEW_VIEWER_CLOSED" })).toBeNull();
  });

  test("a healthy viewer has no recovery state", () => {
    expect(classifyViewerRecovery({ viewerState: "ready" })).toBeNull();
    expect(classifyViewerRecovery({})).toBeNull();
  });
});
