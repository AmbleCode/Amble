import { describe, expect, it } from "vitest";
import { classifyShareFailure as classify } from "./share-failure";
const classifyShareFailure = (error: unknown, appOnly = true) => classify(error, appOnly);

describe("classifyShareFailure", () => {
  it("treats the host's specific Web Access refusal as definite", () => {
    const failure = classifyShareFailure(new Error("WEB_ACCESS_UNAVAILABLE"));
    expect(failure.kind).toBe("refused");
    if (failure.kind !== "refused") return;
    expect(failure.code).toBe("WEB_ACCESS_UNAVAILABLE");
    expect(failure.message).toContain("Web Access is off");
    expect(failure.message).toContain("no invitation was created");
    expect(failure.message).not.toContain("unknown");
  });

  it("finds the refusal inside the daemon RPC and Electron IPC wrappers", () => {
    const rpc = Object.assign(
      new Error(
        "Couldn't read or change app-only access. (WEB_ACCESS_UNAVAILABLE) requestType=preview.access.approve.request code=WEB_ACCESS_UNAVAILABLE",
      ),
      { code: "WEB_ACCESS_UNAVAILABLE" },
    );
    const ipc = new Error(
      "Error invoking remote method 'amble:client-preview:approve': Error: WEB_ACCESS_UNAVAILABLE",
    );
    expect(classifyShareFailure(rpc).kind).toBe("refused");
    expect(classifyShareFailure(ipc).kind).toBe("refused");
  });

  it("keeps the generic host code unknown: it does not prove Web Access is off", () => {
    for (const error of [
      new Error("PREVIEW_ACCESS_UNAVAILABLE"),
      new Error("Couldn't read or change app-only access. (PREVIEW_ACCESS_UNAVAILABLE)"),
      Object.assign(new Error("failed"), { code: "PREVIEW_ACCESS_UNAVAILABLE" }),
    ]) {
      expect(classifyShareFailure(error)).toEqual({
        kind: "unknown",
        code: "PREVIEW_ACCESS_UNAVAILABLE",
      });
    }
  });

  it("keeps denials, timeouts, dropped connections and unreadable errors unknown", () => {
    expect(classifyShareFailure(new Error("PREVIEW_ACCESS_DENIED"))).toEqual({
      kind: "unknown",
      code: "PREVIEW_ACCESS_DENIED",
    });
    expect(classifyShareFailure(new Error("Timeout waiting for message (15000ms)"))).toEqual({
      kind: "unknown",
      code: "PAIR_DEVICE_FAILED",
    });
    expect(classifyShareFailure(new Error("PREVIEW_DISCONNECTED"))).toEqual({
      kind: "unknown",
      code: "PREVIEW_TRANSPORT_DISCONNECTED",
    });
    expect(classifyShareFailure(undefined)).toEqual({
      kind: "unknown",
      code: "PAIR_DEVICE_FAILED",
    });
    expect(classifyShareFailure("WEB_ACCESS_UNAVAILABLE").kind).toBe("unknown");
  });

  it("does not mistake a longer code for the refusal", () => {
    expect(classifyShareFailure(new Error("WEB_ACCESS_UNAVAILABLE_LATER")).kind).toBe("unknown");
  });

  it("does not apply the app-approval guarantee to Developer invitations", () => {
    expect(classifyShareFailure(new Error("WEB_ACCESS_UNAVAILABLE"), false)).toEqual({
      kind: "unknown",
      code: "WEB_ACCESS_UNAVAILABLE",
    });
  });

  it("keeps the structured host code ahead of contradictory message text", () => {
    expect(
      classifyShareFailure(
        Object.assign(new Error("WEB_ACCESS_UNAVAILABLE"), {
          code: "PREVIEW_ACCESS_UNAVAILABLE",
        }),
      ),
    ).toEqual({ kind: "unknown", code: "PREVIEW_ACCESS_UNAVAILABLE" });
  });
});
