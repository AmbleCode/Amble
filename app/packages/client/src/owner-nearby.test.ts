import { expect, test, vi } from "vitest";
import { createNearbyVerifier, startNearbyServer } from "@getpaseo/relay/nearby-pairing";
import { ownerNearbyContext } from "@getpaseo/protocol/owner-nearby";
import {
  verifyNearbyOwner,
  requestNearbyOwner,
  requestDirectOwner,
  describeNearbyClient,
} from "./owner-nearby.js";

const offer = {
  kind: "amble-owner-lan-v1" as const,
  serverId: "host",
  daemonPublicKeyB64: "A".repeat(43) + "=",
  endpoint: { address: "192.168.1.2", port: 6792 },
};
const input = { baseUrl: "http://192.168.1.2:6792", code: "123456" };
const directInput = { baseUrl: input.baseUrl };

test("direct pairing retains its public code while classifying safe failure stages", async () => {
  const request = vi.fn<typeof fetch>();
  await expect(
    requestDirectOwner({ baseUrl: "http://user:secret@192.168.1.2:6792" }, undefined, request),
  ).rejects.toMatchObject({ message: "PAIRING_REQUEST_FAILED", stage: "endpoint" });
  expect(request).not.toHaveBeenCalled();

  request.mockRejectedValueOnce(new TypeError("fetch failed: private network details"));
  await expect(requestDirectOwner(directInput, undefined, request)).rejects.toMatchObject({
    message: "PAIRING_REQUEST_FAILED",
    stage: "transport",
  });
  request.mockResolvedValueOnce(new Response("private denial body", { status: 404 }));
  await expect(requestDirectOwner(directInput, undefined, request)).rejects.toMatchObject({
    message: "PAIRING_REQUEST_FAILED",
    stage: "http_status",
    status: 404,
  });
  request.mockResolvedValueOnce(new Response("private malformed body", { status: 202 }));
  await expect(requestDirectOwner(directInput, undefined, request)).rejects.toMatchObject({
    message: "PAIRING_REQUEST_FAILED",
    stage: "acknowledgement",
  });
});

test("direct pairing distinguishes its timeout from user cancellation", async () => {
  vi.useFakeTimers();
  try {
    const request = vi.fn<typeof fetch>(
      (_url, init) =>
        new Promise((_resolve, reject) => {
          init?.signal?.addEventListener("abort", () => reject(new Error("aborted")), {
            once: true,
          });
        }),
    );
    const result = requestDirectOwner(directInput, undefined, request);
    const assertion = expect(result).rejects.toMatchObject({
      message: "PAIRING_REQUEST_FAILED",
      stage: "timeout",
    });
    await vi.advanceTimersByTimeAsync(10_000);
    await assertion;
  } finally {
    vi.useRealTimers();
  }
});
async function setup(change?: (challenge: Record<string, unknown>) => void) {
  const permissions = ["workspace.read"];
  const context = ownerNearbyContext(offer, permissions);
  const server = await startNearbyServer(context, await createNearbyVerifier(context, input.code));
  const challenge = {
    kind: "amble-owner-nearby-v1",
    session: "a".repeat(32),
    salt: server.salt,
    B: server.B,
    offer,
    permissions,
  };
  change?.(challenge);
  const request = vi
    .fn<typeof fetch>()
    .mockResolvedValueOnce(new Response(JSON.stringify(challenge), { status: 200 }))
    .mockImplementation(async (_url, init) => {
      const proof = JSON.parse(String(init?.body));
      return new Response(JSON.stringify({ M2: await server.finish(proof.A, proof.M1) }), {
        status: 200,
      });
    });
  return { request };
}
test.each(["pin", "permissions", "endpoint"])(
  "untrusted %s changes cannot authenticate a discovered host",
  async (kind) => {
    const { request } = await setup((challenge) => {
      if (kind === "permissions") challenge.permissions = ["workspace.read", "daemon.manage"];
      else
        challenge.offer =
          kind === "pin"
            ? { ...offer, daemonPublicKeyB64: "B".repeat(43) + "=" }
            : { ...offer, endpoint: { ...offer.endpoint, address: "192.168.1.3" } };
    });
    await expect(verifyNearbyOwner(input, undefined, request)).rejects.toThrow();
    if (kind === "endpoint") expect(request).toHaveBeenCalledTimes(1);
  },
);
test("unverified host proofs cannot return a pin or invitation", async () => {
  const { request } = await setup();
  request.mockResolvedValueOnce(
    new Response(JSON.stringify({ M2: "0".repeat(128) }), { status: 200 }),
  );
  await expect(verifyNearbyOwner(input, undefined, request)).rejects.toThrow();
});
test.each([
  "https://192.168.1.2:6792",
  "http://public.test",
  "http://127.0.0.1:6792",
  "http://192.168.1.2:6792/other",
  "http://user:pass@192.168.1.2:6792",
])("rejects unsupported endpoint before networking: %s", async (baseUrl) => {
  const request = vi.fn<typeof fetch>();
  await expect(verifyNearbyOwner({ ...input, baseUrl }, undefined, request)).rejects.toThrow();
  expect(request).not.toHaveBeenCalled();
});
test("cancellation discards a late challenge before sending any proof", async () => {
  const { request: source } = await setup();
  let complete!: (value: Response) => void;
  const request = vi.fn<typeof fetch>(
    () =>
      new Promise((resolve) => {
        complete = resolve;
      }),
  );
  const controller = new AbortController();
  const operation = verifyNearbyOwner(input, controller.signal, request);
  controller.abort();
  complete(await source(input.baseUrl));
  await expect(operation).rejects.toThrow();
  expect(request).toHaveBeenCalledTimes(1);
});
test.each(["oversized", "redirect", "unsupported host"])(
  "fails closed for %s responses",
  async (kind) => {
    const response =
      kind === "oversized"
        ? new Response("x".repeat(4097))
        : new Response("{}", { status: kind === "redirect" ? 302 : 404 });
    const request = vi.fn<typeof fetch>().mockResolvedValue(response);
    await expect(verifyNearbyOwner(input, undefined, request)).rejects.toThrow();
    expect(request).toHaveBeenCalledTimes(1);
  },
);

test("the host's bounded nearby denial is preserved instead of a bad-code denial", async () => {
  const request = vi
    .fn<typeof fetch>()
    .mockResolvedValue(
      new Response(JSON.stringify({ code: "OWNER_PAIRING_RATE_LIMITED" }), { status: 403 }),
    );
  await expect(verifyNearbyOwner(input, undefined, request)).rejects.toThrow(
    "OWNER_PAIRING_RATE_LIMITED",
  );
});
test("an unbounded nearby denial body still fails closed to the generic code", async () => {
  const request = vi
    .fn<typeof fetch>()
    .mockResolvedValue(new Response("raw backend detail", { status: 403 }));
  await expect(verifyNearbyOwner(input, undefined, request)).rejects.toThrow(
    "OWNER_INVITATION_DENIED",
  );
});

test("selection notification sends only an empty bounded request and rejects invitation-bearing responses", async () => {
  const request = vi.fn().mockResolvedValue(new Response('{"requested":true}'));
  await requestNearbyOwner({ baseUrl: "http://192.168.1.2:6792" }, undefined, request);
  expect(String(request.mock.calls[0]![0])).toBe(
    "http://192.168.1.2:6792/api/owner-lan/pair/request",
  );
  expect(request.mock.calls[0]![1]).toMatchObject({
    body: "{}",
    method: "POST",
    redirect: "error",
  });
  request.mockResolvedValue(new Response('{"requested":true,"code":"123456"}'));
  await expect(
    requestNearbyOwner({ baseUrl: "http://192.168.1.2:6792" }, undefined, request),
  ).rejects.toThrow();
  request.mockClear();
  await expect(
    requestNearbyOwner({ baseUrl: "http://8.8.8.8" }, undefined, request),
  ).rejects.toThrow();
  expect(request).not.toHaveBeenCalled();
  const controller = new AbortController();
  controller.abort();
  await expect(
    requestNearbyOwner({ baseUrl: "http://192.168.1.2:6792" }, controller.signal, request),
  ).rejects.toThrow();
  expect(request).not.toHaveBeenCalled();
});

test("client details travel in optional headers while the compatible empty request stays unchanged", async () => {
  const request = vi.fn().mockResolvedValue(new Response('{"requested":true}'));
  const client = describeNearbyClient("Alex’s MacBook\n/", "macos");
  expect(client).toEqual({ name: "Alex’s MacBook", platform: "macos" });
  await requestNearbyOwner({ baseUrl: input.baseUrl, client }, undefined, request);
  expect(request.mock.calls[0]![1]).toMatchObject({
    body: "{}",
    headers: {
      "Content-Type": "application/json",
      "X-Amble-Client-Name": encodeURIComponent(client.name),
      "X-Amble-Client-Platform": "macos",
      // Previous release (v0.1.11) hosts read the old spellings.
      "X-Lyre-Client-Name": encodeURIComponent(client.name),
      "X-Lyre-Client-Platform": "macos",
    },
  });
  request.mockClear();
  await expect(
    requestNearbyOwner(
      { baseUrl: input.baseUrl, client: { name: "Spoof\nName", platform: "macos" } },
      undefined,
      request,
    ),
  ).rejects.toThrow();
  expect(request).not.toHaveBeenCalled();
});
