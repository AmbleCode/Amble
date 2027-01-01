import { describe, expect, it, vi } from "vitest";
import { createCloudWorkspacesBridgeClient, createCloudWorkspacesClient } from "./client";
import { cloudControlEndpoint } from "./config";
import { catalogFixture, deferred, listFixture, offerFixture } from "./testing/fixtures";
import { cloudOwnerPairingUrl } from "./pairing";
import {
  ownerInvitationFromConnectionOffer,
  parseConnectionOfferFromUrl,
} from "@getpaseo/protocol/connection-offer";

function response(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

describe("cloud account transport", () => {
  it("treats unavailable and malformed grant probes as read failures on the Main bridge", async () => {
    const request = vi
      .fn()
      .mockRejectedValueOnce(new Error("private service details"))
      .mockResolvedValueOnce({ grants: [], token: "private" })
      .mockResolvedValueOnce({ grants: [] });
    const client = createCloudWorkspacesBridgeClient({ request });
    await expect(client.request({ action: "checkpoint-grants" })).rejects.toMatchObject({
      code: "CLOUD_UNAVAILABLE",
    });
    await expect(client.request({ action: "checkpoint-grants" })).rejects.toMatchObject({
      code: "CLOUD_RESPONSE_INVALID",
    });
    await expect(client.request({ action: "checkpoint-grants" })).resolves.toEqual({ grants: [] });
  });
  it("preserves the Web Access refusal from Main without exposing IPC details", async () => {
    const client = createCloudWorkspacesBridgeClient({
      request: async () => {
        throw new Error(
          "Error invoking remote method 'lyre:account:cloudWorkspaces': Error: WEB_ACCESS_UNAVAILABLE",
        );
      },
    });
    await expect(client.request({ action: "list" })).rejects.toMatchObject({
      code: "WEB_ACCESS_UNAVAILABLE",
      message: "WEB_ACCESS_UNAVAILABLE",
    });
  });
  it.each([
    undefined,
    "http://cloud.example.test",
    "https://user:secret@cloud.example.test",
    "https://cloud.example.test/?token=secret",
    "https://cloud.example.test/#secret",
    "https://cloud.example.test/wrong-path",
  ])("refuses unconfigured/unsafe origin %s", async (endpoint) => {
    const fetcher = vi.fn();
    const authorize = vi.fn();
    const client = createCloudWorkspacesClient({
      endpoint: endpoint ?? null,
      getAccessToken: authorize,
      getSessionGeneration: () => 0,
      fetch: fetcher,
    });
    expect(cloudControlEndpoint(endpoint)).toBeNull();
    await expect(client.request({ action: "catalog" })).rejects.toMatchObject({
      code: "CLOUD_SETUP_REQUIRED",
    });
    expect(authorize).not.toHaveBeenCalled();
    expect(fetcher).not.toHaveBeenCalled();
  });

  it("uses the independent origin and current account bearer without cookies or redirect forwarding", async () => {
    const fetcher = vi.fn().mockResolvedValue(response(catalogFixture));
    const client = createCloudWorkspacesClient({
      endpoint: "https://cloud.example.test/",
      getAccessToken: async () => "test-bearer",
      getSessionGeneration: () => 0,
      fetch: fetcher,
    });
    await expect(client.request({ action: "catalog" })).resolves.toEqual(catalogFixture);
    const [url, init] = fetcher.mock.calls[0];
    expect(String(url)).toBe("https://cloud.example.test/v1/cloud-workspaces/catalog");
    expect(init).toMatchObject({
      method: "GET",
      credentials: "omit",
      redirect: "error",
      cache: "no-store",
      headers: { Authorization: "Bearer test-bearer" },
    });
    expect(String(url)).not.toContain("test-bearer");
  });

  it("refuses signed-out transport before any request", async () => {
    const fetcher = vi.fn();
    const client = createCloudWorkspacesClient({
      endpoint: "https://cloud.example.test",
      getAccessToken: async () => null,
      getSessionGeneration: () => 0,
      fetch: fetcher,
    });
    await expect(client.request({ action: "list" })).rejects.toMatchObject({
      code: "CLOUD_AUTH_REQUIRED",
    });
    expect(fetcher).not.toHaveBeenCalled();
  });

  it("rejects an account transition during token refresh before dispatch", async () => {
    let generation = 1;
    const token = deferred<string>();
    const fetcher = vi.fn();
    const client = createCloudWorkspacesClient({
      endpoint: "https://cloud.example.test",
      getAccessToken: () => token.promise,
      getSessionGeneration: () => generation,
      fetch: fetcher,
    });
    const pending = client.request({ action: "list" });
    generation++;
    token.resolve("old-account-token");
    await expect(pending).rejects.toMatchObject({ code: "CLOUD_SESSION_CHANGED" });
    expect(fetcher).not.toHaveBeenCalled();
  });

  it("retires a response from an earlier account", async () => {
    let generation = 1;
    const pending = deferred<Response>();
    const fetcher = vi.fn().mockReturnValue(pending.promise);
    const client = createCloudWorkspacesClient({
      endpoint: "https://cloud.example.test",
      getAccessToken: async () => "test",
      getSessionGeneration: () => generation,
      fetch: fetcher,
    });
    const result = client.request({ action: "list" });
    await vi.waitFor(() => expect(fetcher).toHaveBeenCalledOnce());
    generation++;
    pending.resolve(response(listFixture));
    await expect(result).rejects.toMatchObject({ code: "CLOUD_SESSION_CHANGED" });
  });

  it("maps denial to bounded copy without disclosing service text", async () => {
    const fetcher = vi.fn().mockResolvedValue(
      response(
        {
          error: {
            code: "CLOUD_ACCESS_DENIED",
            message: "private provider response secret",
            retryable: false,
          },
        },
        403,
      ),
    );
    const client = createCloudWorkspacesClient({
      endpoint: "https://cloud.example.test",
      getAccessToken: async () => "test",
      getSessionGeneration: () => 0,
      fetch: fetcher,
    });
    await expect(client.request({ action: "list" })).rejects.toMatchObject({
      code: "CLOUD_ACCESS_DENIED",
      message: "CLOUD_ACCESS_DENIED",
    });
  });

  it("tells a missing Amble Cloud subscription apart from an unverifiable one", async () => {
    for (const [code, status, expected] of [
      ["CLOUD_WORKSPACE_ENTITLEMENT", 402, "CLOUD_SUBSCRIPTION_REQUIRED"],
      ["CLOUD_WORKSPACE_ENTITLEMENT_UNAVAILABLE", 503, "CLOUD_UNAVAILABLE"],
    ] as const) {
      const client = createCloudWorkspacesClient({
        endpoint: "https://cloud.example.test",
        getAccessToken: async () => "test",
        getSessionGeneration: () => 0,
        fetch: vi
          .fn()
          .mockResolvedValue(
            response({ error: { code, message: "private text", retryable: false } }, status),
          ),
      });
      await expect(
        client.request({
          action: "start",
          id: "cc-1",
          requestId: "r-1",
          input: { expectedRevision: 1 },
        }),
      ).rejects.toMatchObject({ code: expected, message: expected });
    }
  });

  it("rejects malformed requests before crossing the Main bridge", async () => {
    const request = vi.fn();
    const client = createCloudWorkspacesBridgeClient({ request });
    await expect(
      client.request({
        action: "start",
        id: "../../../other-account",
        requestId: "request-1",
        input: { expectedRevision: 1 },
      }),
    ).rejects.toMatchObject({ code: "CLOUD_REQUEST_INVALID" });
    expect(request).not.toHaveBeenCalled();
  });

  it("treats a failed mutation response as unknown and retains the idempotency key", async () => {
    const fetcher = vi.fn().mockRejectedValue(new Error("provider details must stay private"));
    const client = createCloudWorkspacesClient({
      endpoint: "https://cloud.example.test",
      getAccessToken: async () => "test",
      getSessionGeneration: () => 0,
      fetch: fetcher,
    });
    await expect(
      client.request({
        action: "start",
        id: "cloud-one",
        requestId: "operation-one",
        input: { expectedRevision: 1 },
      }),
    ).rejects.toMatchObject({ code: "CLOUD_RESULT_UNKNOWN" });
    expect(fetcher.mock.calls[0][1].headers["Idempotency-Key"]).toBe("operation-one");
  });

  it("rejects an unsupported response rather than reporting an empty successful inventory", async () => {
    const client = createCloudWorkspacesBridgeClient({ request: async () => ({ computers: [] }) });
    await expect(client.request({ action: "list" })).rejects.toMatchObject({
      code: "CLOUD_RESPONSE_INVALID",
    });
  });

  it("retains known Main auth/configuration diagnostics without surfacing IPC internals", async () => {
    const request = vi
      .fn()
      .mockRejectedValueOnce(
        new Error(
          "Error invoking remote method 'lyre:account:cloudWorkspaces': Error: CLOUD_CONTROL_UNAVAILABLE",
        ),
      )
      .mockRejectedValueOnce(new Error("ACCOUNT_AUTH_REQUIRED"));
    const client = createCloudWorkspacesBridgeClient({ request });
    await expect(client.request({ action: "catalog" })).rejects.toMatchObject({
      code: "CLOUD_SETUP_REQUIRED",
    });
    await expect(client.request({ action: "catalog" })).rejects.toMatchObject({
      code: "CLOUD_AUTH_REQUIRED",
    });
  });

  it("preserves the host-issued invitation and permissions through the existing pairing format", () => {
    const invitation = {
      kind: "amble-owner-v1" as const,
      offer: offerFixture,
      code: "one-time-test-code",
      permissions: ["workspace.read" as const],
    };
    const url = cloudOwnerPairingUrl(invitation);
    const parsed = parseConnectionOfferFromUrl(url)!;
    expect(ownerInvitationFromConnectionOffer(parsed)).toEqual(invitation);
    expect(url.startsWith("amble://pair#offer=")).toBe(true);
  });
});
