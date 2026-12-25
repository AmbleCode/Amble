import { expect, test, vi } from "vitest";
import { createRemoteAccessTimeClient } from "./remote-access-time.js";
import { RemoteTimeUnavailable } from "../../features/remote-routes/remote-access-time/index.js";

test.each(["network", "5xx", "rate"])(
  "%s reservation failure is retryable within prepaid time",
  async (failure) => {
    const client = createRemoteAccessTimeClient({
      account: { projectUrl: "https://account.example", publishableKey: "public" },
      authorization: () => ({ token: "host-token", hostId: "host" }),
      fetch: async () => {
        if (failure === "network") throw new TypeError("private network detail");
        return new Response("private upstream detail", { status: failure === "rate" ? 429 : 503 });
      },
    });
    await expect(client.request("stream", "reserve", 0)).rejects.toBeInstanceOf(
      RemoteTimeUnavailable,
    );
  },
);

test.each([401, 403, 404])(
  "explicit HTTP %s reservation denial cannot trigger transient grace",
  async (status) => {
    const client = createRemoteAccessTimeClient({
      account: { projectUrl: "https://account.example", publishableKey: "public" },
      authorization: () => ({ token: "host-token", hostId: "host" }),
      fetch: async () => Response.json({ code: "42501" }, { status }),
    });
    try {
      await client.request("stream", "reserve", 0);
      throw new Error("Expected denial");
    } catch (error) {
      expect(error).not.toBeInstanceOf(RemoteTimeUnavailable);
      expect(error).toBeInstanceOf(Error);
      expect((error as Error).message).toBe("PREVIEW_PAID_REQUIRED");
    }
  },
);

test("sends only the trusted host identity to its configured account RPC", async () => {
  const fetcher = vi.fn(async () => Response.json({ validForMs: 9990 }));
  const client = createRemoteAccessTimeClient({
    account: { projectUrl: "https://account.example", publishableKey: "public" },
    authorization: () => ({ token: "host-token", hostId: "host" }),
    fetch: fetcher,
  });
  expect(await client.request("stream", "reserve", 0)).toEqual({ validForMs: 9990 });
  expect(fetcher).toHaveBeenCalledWith(
    "https://account.example/rest/v1/rpc/amble_remote_access_time",
    expect.objectContaining({
      redirect: "error",
      headers: expect.objectContaining({ Authorization: "Bearer host-token" }),
      body: JSON.stringify({
        p_host_id: "host",
        p_stream_id: "stream",
        p_action: "reserve",
        p_sequence: 0,
      }),
    }),
  );
});

test("no host account fails before fetch; sign-out never reuses the earlier token", async () => {
  let signedIn = true;
  const fetcher = vi.fn(async () => Response.json({ validForMs: 10_000 }));
  const client = createRemoteAccessTimeClient({
    account: { projectUrl: "https://account.example", publishableKey: "public" },
    authorization: () => (signedIn ? { token: "host-token", hostId: "host" } : null),
    fetch: fetcher,
  });
  await client.request("stream", "reserve", 0);
  signedIn = false;
  await expect(client.request("stream", "reserve", 1)).rejects.toThrow("PREVIEW_PAID_REQUIRED");
  expect(fetcher).toHaveBeenCalledOnce();
});

test.each([
  new Response("secret upstream failure", { status: 503 }),
  Response.json({ value: "x".repeat(9000) }),
  new Response("not json", { headers: { "Content-Type": "application/json" } }),
])(
  "unavailable, oversized or malformed responses expose only the diagnostic code",
  async (response) => {
    const client = createRemoteAccessTimeClient({
      account: { projectUrl: "https://account.example", publishableKey: "public" },
      authorization: () => ({ token: "host-token", hostId: "host" }),
      fetch: vi.fn(async () => response),
    });
    await expect(client.request("stream", "reserve", 0)).rejects.toThrow(/^PREVIEW_PAID_REQUIRED$/);
  },
);
