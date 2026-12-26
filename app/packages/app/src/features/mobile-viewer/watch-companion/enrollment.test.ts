import { describe, expect, it, vi } from "vitest";
import { WATCH_DEVICE_LABEL, WATCH_DEVICE_TOGGLES, createWatchEnrollment } from "./enrollment";

const offer = {
  serverId: "host-1",
  daemonPublicKeyB64: "A".repeat(43) + "=",
  relayEndpoint: "relay.amblecode.com:443",
  relayUseTls: true,
};

describe("watch enrollment", () => {
  it("asks for a limited device with exactly the Watch toggles and sends only public values and the code", async () => {
    const approve = vi.fn(async () => ({ code: "123456", offer }));
    const result = await createWatchEnrollment({
      serverId: "host-1",
      hostSupports: () => true,
      approve,
    });
    expect(approve).toHaveBeenCalledWith({
      label: WATCH_DEVICE_LABEL,
      toggles: ["chats.read", "chats.send", "watch.calls"],
    });
    expect(result).toEqual({
      ok: true,
      enrollment: { version: 1, code: "123456", ...offer },
    });
  });

  it("never carries a credential or anything beyond the offer's public fields", async () => {
    const result = await createWatchEnrollment({
      serverId: "host-1",
      hostSupports: () => true,
      approve: async () =>
        ({ code: "123456", offer: { ...offer, credential: "secret", password: "x" } }) as never,
    });
    if (!result.ok) throw new Error("expected an enrollment");
    expect(Object.keys(result.enrollment).sort()).toEqual([
      "code",
      "daemonPublicKeyB64",
      "relayEndpoint",
      "relayUseTls",
      "serverId",
      "version",
    ]);
    expect(JSON.stringify(result.enrollment)).not.toContain("secret");
  });

  it("does not ask an older computer, which would refuse the toggle", async () => {
    const approve = vi.fn();
    expect(
      await createWatchEnrollment({ serverId: "host-1", hostSupports: () => false, approve }),
    ).toEqual({ ok: false, error: "HOST_UNSUPPORTED" });
    expect(approve).not.toHaveBeenCalled();
  });

  it("refuses an offer for another computer or a code that is not six digits", async () => {
    expect(
      await createWatchEnrollment({
        serverId: "host-1",
        hostSupports: () => true,
        approve: async () => ({ code: "123456", offer: { ...offer, serverId: "other" } }),
      }),
    ).toEqual({ ok: false, error: "ENROLLMENT_UNAVAILABLE" });
    expect(
      await createWatchEnrollment({
        serverId: "host-1",
        hostSupports: () => true,
        approve: async () => ({ code: "abc", offer }),
      }),
    ).toEqual({ ok: false, error: "ENROLLMENT_UNAVAILABLE" });
  });

  it("reports a refusal by the computer as unavailable", async () => {
    expect(
      await createWatchEnrollment({
        serverId: "host-1",
        hostSupports: () => true,
        approve: async () => {
          throw new Error("OWNER_ACCOUNT_DENIED");
        },
      }),
    ).toEqual({ ok: false, error: "ENROLLMENT_UNAVAILABLE" });
    expect(WATCH_DEVICE_TOGGLES).toContain("watch.calls");
  });
});
