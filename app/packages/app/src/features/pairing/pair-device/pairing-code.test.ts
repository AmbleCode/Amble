import { describe, expect, it, vi } from "vitest";
import { fetchOwnerInvitationForCode, normalizePairingCode } from "./pairing-code";

type PairingFetch = (input: RequestInfo | URL, init?: RequestInit) => Promise<Response>;

describe("pairing code", () => {
  it("normalizes a six digit code with display separators", () => {
    expect(normalizePairingCode(" 123-456 ")).toBe("123456");
  });

  it("turns public host metadata into an owner invitation", async () => {
    const fetcher = vi.fn<PairingFetch>().mockResolvedValue(
      new Response(
        JSON.stringify({
          offer: {
            serverId: "server-1",
            daemonPublicKeyB64: "key",
            relayEndpoint: "relay.example:443",
            relayUseTls: true,
          },
          permissions: ["workspace.read", "workspace.write"],
        }),
      ),
    );
    const invitation = await fetchOwnerInvitationForCode(
      "http://192.168.1.2:6777",
      "123456",
      fetcher,
    );
    expect(invitation.kind).toBe("amble-owner-v1");
    expect(invitation.code).toBe("123456");
    expect(fetcher).toHaveBeenCalledWith(
      new URL("http://192.168.1.2:6777/api/remote-access/offer"),
      expect.objectContaining({ method: "GET" }),
    );
  });

  it("rejects malformed codes before network access", async () => {
    const fetcher = vi.fn<PairingFetch>();
    await expect(
      fetchOwnerInvitationForCode("http://127.0.0.1:6777", "12", fetcher),
    ).rejects.toThrow("PAIRING_CODE_INVALID");
    expect(fetcher).not.toHaveBeenCalled();
  });

  it("accepts a manually entered host and port without a scheme", async () => {
    const fetcher = vi.fn<PairingFetch>().mockResolvedValue(
      new Response(
        JSON.stringify({
          offer: {
            serverId: "server-2",
            daemonPublicKeyB64: "key",
            relayEndpoint: "relay.example:443",
            relayUseTls: true,
          },
          permissions: ["workspace.read"],
        }),
      ),
    );
    await fetchOwnerInvitationForCode("192.168.1.3:6777", "654321", fetcher);
    expect(fetcher).toHaveBeenCalledWith(
      new URL("http://192.168.1.3:6777/api/remote-access/offer"),
      expect.anything(),
    );
  });
});
