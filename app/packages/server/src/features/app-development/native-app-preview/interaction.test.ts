import { describe, expect, it, vi } from "vitest";
import { createNativeInteractionSession, NativeInteractionDenied } from "./interaction.js";
import { NATIVE_PREVIEW_MAX_FRAME_BYTES } from "@getpaseo/protocol/native-preview";

const setup = (extra: Partial<Parameters<typeof createNativeInteractionSession>[0]> = {}) => {
  const lease = new AbortController();
  const session = createNativeInteractionSession({
    projectId: "project",
    workspaceId: "workspace",
    targetId: "simulator",
    deviceId: "phone",
    sessionId: "session-a",
    grantId: "grant-a",
    grant: "control",
    leaseSignal: lease.signal,
    authorization: { authorize: () => true },
    ...extra,
  });
  return { lease, session };
};
const input = (session: ReturnType<typeof setup>["session"], sequence = 0, patch = {}) => ({
  sessionId: session.binding.sessionId,
  grantId: session.binding.grantId,
  generation: session.generation,
  sequence,
  input: { kind: "touch", action: "down", pointerId: 0, x: 1, y: 2, ...patch },
});
const frame = (
  session: ReturnType<typeof setup>["session"],
  sequence = 0,
  bytes = new Uint8Array([1]),
) => ({
  sessionId: session.binding.sessionId,
  grantId: session.binding.grantId,
  generation: session.generation,
  sequence,
  width: 320,
  height: 240,
  codec: "h264" as const,
  bytes,
});

describe("native interaction session", () => {
  it("requires exact session/grant binding and sequences", () => {
    const { session } = setup();
    session.sendInput(input(session));
    expect(() => session.sendInput({ ...input(session, 1), sessionId: "session-b" })).toThrow(
      "NATIVE_SESSION_STALE",
    );
    expect(() => session.sendInput(input(session, 0))).toThrow("NATIVE_INPUT_REPLAY");
    session.authorizeFrame(frame(session));
    expect(() => session.authorizeFrame({ ...frame(session, 1), grantId: "grant-b" })).toThrow(
      "NATIVE_SESSION_STALE",
    );
    expect(() => session.authorizeFrame(frame(session))).toThrow("NATIVE_FRAME_REPLAY");
  });
  it("denies forged grant, invalid input, and oversized frames", () => {
    const { session } = setup({ grant: "view" });
    expect(() => session.sendInput(input(session))).toThrow(
      new NativeInteractionDenied("NATIVE_INPUT_DENIED"),
    );
    const control = setup().session;
    expect(() =>
      control.sendInput({ ...input(control), input: { kind: "pointer", x: 1 } }),
    ).toThrow("NATIVE_INPUT_INVALID");
    expect(() =>
      control.authorizeFrame(frame(control, 0, new Uint8Array(NATIVE_PREVIEW_MAX_FRAME_BYTES + 1))),
    ).toThrow("NATIVE_FRAME_TOO_LARGE");
  });
  it("revokes and aborts when authorization changes or throws", () => {
    let allowed = true;
    const onStop = vi.fn();
    const { session } = setup({
      authorization: {
        authorize: () => {
          if (!allowed) throw new Error("revoked");
          return true;
        },
      },
      onStop,
    });
    allowed = false;
    expect(() => session.authorizeFrame(frame(session))).toThrow("NATIVE_AUTHORIZATION_DENIED");
    expect(session.signal.aborted).toBe(true);
    expect(onStop).toHaveBeenCalledTimes(1);
  });
  it("cancels on lease abort and surfaces cleanup failures", () => {
    const onStop = vi.fn(() => {
      throw new Error("cleanup failed");
    });
    const { lease, session } = setup({ onStop });
    lease.abort();
    expect(session.signal.aborted).toBe(true);
    expect(onStop).toHaveBeenCalledTimes(1);
    expect(() => session.stop()).toThrow("NATIVE_CLEANUP_FAILED");
  });
  it("rejects stale envelopes after explicit stop and invalid grants at runtime", () => {
    const { session } = setup();
    expect(() => setup({ grant: "bogus" as "control" })).toThrow("NATIVE_GRANT_INVALID");
    const generation = session.generation;
    session.stop();
    expect(() => session.sendInput({ ...input(session), generation })).toThrow(
      "NATIVE_SESSION_STOPPED",
    );
  });
  it("authorizes before parsing and observes revocation inside authorization", () => {
    const denied = setup({ authorization: { authorize: () => false } }).session;
    expect(() => denied.sendInput(null)).toThrow("NATIVE_INPUT_DENIED");
    const lease = new AbortController();
    const revoked = setup({
      leaseSignal: lease.signal,
      authorization: {
        authorize: () => {
          lease.abort();
          return true;
        },
      },
    }).session;
    expect(() => revoked.authorizeFrame(frame(revoked))).toThrow("NATIVE_SESSION_STOPPED");
  });
});
