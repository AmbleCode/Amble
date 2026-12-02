import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { createServer } from "node:http";
import { afterEach, expect, test, vi } from "vitest";
import { startNearbyClient } from "@getpaseo/relay/nearby-pairing";
import * as nearbyCrypto from "@getpaseo/relay/nearby-pairing";
import { verifyNearbyOwner, requestNearbyOwner } from "@getpaseo/client/internal/owner-nearby";
import {
  ownerNearbyContext,
  OWNER_NEARBY_START,
  OWNER_NEARBY_REQUEST,
  OWNER_NEARBY_FINISH,
} from "@getpaseo/protocol/owner-nearby";
import {
  PairingSnapshot,
  closeTestSnapshots,
  enrollTest,
} from "../../pairing/client-identity/testing.js";
import { RemoteAccess } from "./access.js";
import { NearbyOwnerPairing } from "./nearby-pairing.js";
import { nearbyHttp } from "./nearby-http.js";

const homes: string[] = [];
const offer = {
  kind: "amble-owner-lan-v1" as const,
  serverId: "host",
  daemonPublicKeyB64: "A".repeat(43) + "=",
  endpoint: { address: "192.168.1.2", port: 6792 },
};
afterEach(() => {
  vi.restoreAllMocks();
  closeTestSnapshots();
  for (const home of homes.splice(0)) rmSync(home, { recursive: true, force: true });
});
function setup() {
  const home = mkdtempSync(path.join(tmpdir(), "amble-nearby-code-"));
  homes.push(home);
  const access = new RemoteAccess(new PairingSnapshot(home), () => {});
  return { access, pairing: new NearbyOwnerPairing(access) };
}
async function proof(pairing: NearbyOwnerPairing, code: string) {
  const challenge = await pairing.begin();
  const client = await startNearbyClient(
    ownerNearbyContext(challenge.offer, challenge.permissions),
    code,
    challenge.salt,
    challenge.B,
  );
  return { client, input: { session: challenge.session, A: client.A, M1: client.M1 } };
}
test("unapproved discovery cannot create a code or enroll a principal", async () => {
  const { access, pairing } = setup();
  const approve = vi.spyOn(access, "approve");
  await expect(pairing.begin()).rejects.toThrow("OWNER_INVITATION_DENIED");
  expect(approve).not.toHaveBeenCalled();
  expect(access.list()).toEqual([]);
});
test("verified codes still require identity enrollment, are single-use and preserve revocation", async () => {
  const { access, pairing } = setup();
  const invitation = await pairing.prepare(offer);
  const { client, input } = await proof(pairing, invitation.code);
  await client.verify((await pairing.finish(input)).M2);
  expect(access.list()).toEqual([]);
  const enrolled = enrollTest(access, invitation.code);
  expect(access.authenticate(enrolled.credential).principalId).toBe(enrolled.principalId);
  await expect(pairing.begin()).rejects.toThrow("OWNER_INVITATION_DENIED");
  expect(() => enrollTest(access, invitation.code)).toThrow("OWNER_INVITATION_DENIED");
  access.revoke(enrolled.principalId);
  expect(() => access.authenticate(enrolled.credential)).toThrow("OWNER_CREDENTIAL_DENIED");
});
test.each(["success", "failure"])("each session is consumed once after %s", async (kind) => {
  const { pairing } = setup();
  const { code } = await pairing.prepare(offer);
  const { input } = await proof(pairing, code);
  if (kind === "failure") input.M1 = "0".repeat(128);
  const first = pairing.finish(input);
  if (kind === "failure") await expect(first).rejects.toThrow();
  else await first;
  await expect(pairing.finish(input)).rejects.toThrow("OWNER_INVITATION_DENIED");
});
test("a repeated preparation reuses the displayed code so its session stays verifiable", async () => {
  const { access, pairing } = setup();
  const first = await pairing.prepare(offer);
  const { client, input } = await proof(pairing, first.code);
  const second = await pairing.prepare(offer);
  expect(second.code).toBe(first.code);
  await client.verify((await pairing.finish(input)).M2);
  const enrolled = enrollTest(access, first.code);
  expect(access.authenticate(enrolled.credential).principalId).toBe(enrolled.principalId);
});
test("a consumed code issues a fresh verifier and retires a session bound to the old one", async () => {
  const { access, pairing } = setup();
  const first = await pairing.prepare(offer);
  const { input } = await proof(pairing, first.code);
  enrollTest(access, first.code);
  const second = await pairing.prepare(offer);
  expect(second.code).not.toBe(first.code);
  await expect(pairing.finish(input)).rejects.toThrow("OWNER_INVITATION_DENIED");
  const { client, input: next } = await proof(pairing, second.code);
  await client.verify((await pairing.finish(next)).M2);
});
test("a code scoped to one host offer is not reused for another", async () => {
  const { access, pairing } = setup();
  const first = await pairing.prepare(offer);
  const other = await pairing.prepare({
    ...offer,
    endpoint: { address: "192.168.1.3", port: 6792 },
  });
  expect(other.code).not.toBe(first.code);
  expect(pairing.state({ code: first.code })).toEqual({ requested: false });
  // The retired code's invitation is dropped rather than left redeemable.
  expect(access.isOwnerInvitationActive(first.code)).toBe(false);
  expect(() => enrollTest(access, first.code)).toThrow("OWNER_INVITATION_DENIED");
});

test("close discards the shared enrollment invitation and is idempotent", async () => {
  const { access, pairing } = setup();
  const { code } = await pairing.prepare(offer);
  const discard = vi.spyOn(access, "discardInvitation");
  pairing.close();
  pairing.close();
  expect(discard).toHaveBeenCalledExactlyOnceWith(code);
  expect(access.isOwnerInvitationActive(code)).toBe(false);
  expect(() => enrollTest(access, code)).toThrow("OWNER_INVITATION_DENIED");
  await expect(pairing.begin()).rejects.toThrow("OWNER_INVITATION_DENIED");
});

test("replacement immediately discards a pending issuance and stale cleanup preserves the successor", async () => {
  const { access, pairing } = setup();
  const resume = Promise.withResolvers<void>();
  const original = nearbyCrypto.createNearbyVerifier;
  vi.spyOn(nearbyCrypto, "createNearbyVerifier").mockImplementationOnce(async (...args) => {
    await resume.promise;
    return original(...args);
  });
  const approve = vi.spyOn(access, "approve");
  const discard = vi.spyOn(access, "discardInvitation");
  const first = pairing.prepare(offer);
  const denied = expect(first).rejects.toThrow("OWNER_INVITATION_DENIED");
  const orphaned = approve.mock.results[0]!.value.code;
  const next = pairing.prepare(offer);
  // Denial must hold before the superseded verifier settles, through the same
  // admission owner used by relay enrollment, with a fresh real identity proof.
  expect(access.isOwnerInvitationActive(orphaned)).toBe(false);
  expect(() => enrollTest(access, orphaned)).toThrow("OWNER_INVITATION_DENIED");
  const successor = await next;
  resume.resolve();
  await denied;
  expect(discard).toHaveBeenCalledExactlyOnceWith(orphaned);
  expect(() => enrollTest(access, orphaned)).toThrow("OWNER_INVITATION_DENIED");
  const enrolled = enrollTest(access, successor.code);
  expect(access.authenticate(enrolled.credential).principalId).toBe(enrolled.principalId);
  access.revoke(enrolled.principalId);
  expect(() => access.authenticate(enrolled.credential)).toThrow("OWNER_CREDENTIAL_DENIED");
  pairing.close();
});

test("rejected verifier preparation discards its already-issued shared invitation", async () => {
  const { access, pairing } = setup();
  const approve = vi.spyOn(access, "approve");
  vi.spyOn(nearbyCrypto, "createNearbyVerifier").mockRejectedValueOnce(
    new Error("verifier rejected"),
  );
  await expect(pairing.prepare(offer)).rejects.toThrow("verifier rejected");
  const code = approve.mock.results[0]!.value.code;
  expect(access.isOwnerInvitationActive(code)).toBe(false);
  expect(() => enrollTest(access, code)).toThrow("OWNER_INVITATION_DENIED");
  await expect(pairing.begin()).rejects.toThrow("OWNER_INVITATION_DENIED");
  const replacement = await pairing.prepare(offer);
  expect(enrollTest(access, replacement.code).credential).toEqual(expect.any(String));
  pairing.close();
});

test.each(["resolve", "reject"])(
  "close during preparation denies enrollment before verifier %s",
  async (settlement) => {
    const { access, pairing } = setup();
    const resume = Promise.withResolvers<void>();
    const original = nearbyCrypto.createNearbyVerifier;
    vi.spyOn(nearbyCrypto, "createNearbyVerifier").mockImplementationOnce(async (...args) => {
      await resume.promise;
      if (settlement === "reject") throw new Error("verifier rejected");
      return original(...args);
    });
    const approve = vi.spyOn(access, "approve");
    const discard = vi.spyOn(access, "discardInvitation");
    const preparing = pairing.prepare(offer);
    const denied = expect(preparing).rejects.toThrow(
      settlement === "reject" ? "verifier rejected" : "OWNER_INVITATION_DENIED",
    );
    const code = approve.mock.results[0]!.value.code;
    pairing.close();
    pairing.close();
    expect(access.isOwnerInvitationActive(code)).toBe(false);
    expect(() => enrollTest(access, code)).toThrow("OWNER_INVITATION_DENIED");
    resume.resolve();
    await denied;
    expect(discard).toHaveBeenCalledExactlyOnceWith(code);
    expect(() => enrollTest(access, code)).toThrow("OWNER_INVITATION_DENIED");
    await expect(pairing.begin()).rejects.toThrow("OWNER_INVITATION_DENIED");
    expect(access.list()).toEqual([]);
    pairing.close();
  },
);
test.each(["expired session", "expired code", "new invitation", "withdrawn listener"])(
  "rejects %s",
  async (kind) => {
    const { access, pairing } = setup();
    const { code } = await pairing.prepare(offer);
    const { input } = await proof(pairing, code);
    if (kind.startsWith("expired"))
      vi.spyOn(Date, "now").mockReturnValue(
        Date.now() + (kind === "expired session" ? 30_001 : 300_001),
      );
    if (kind === "new invitation") {
      enrollTest(access, code);
      await pairing.prepare(offer);
    }
    if (kind === "withdrawn listener") pairing.close();
    await expect(pairing.finish(input)).rejects.toThrow("OWNER_INVITATION_DENIED");
  },
);
test("SRP attempts share the owner-wide rate limit across code renewal and existing enrollment", async () => {
  const { access, pairing } = setup();
  await pairing.prepare(offer);
  for (let i = 0; i < 5; i++) await pairing.begin();
  await pairing.prepare(offer);
  await expect(pairing.begin()).rejects.toThrow("OWNER_PAIRING_RATE_LIMITED");
  expect(() => enrollTest(access, "000000")).toThrow("OWNER_PAIRING_RATE_LIMITED");
});
test("retries without a current code never exhaust the shared attempt budget", async () => {
  const { access, pairing } = setup();
  for (let i = 0; i < 8; i++)
    await expect(pairing.begin()).rejects.toThrow("OWNER_INVITATION_DENIED");
  const { code } = await pairing.prepare(offer);
  // The freshly displayed code is still usable; the stale retries above did not
  // consume the window that a valid proof now needs.
  const { client, input } = await proof(pairing, code);
  await client.verify((await pairing.finish(input)).M2);
  expect(enrollTest(access, code).credential).toEqual(expect.any(String));
});
test("real HTTP exchange authenticates a pin without a QR or plaintext code", async () => {
  const { access, pairing } = setup();
  const invitation = await pairing.prepare(offer);
  const server = createServer((req, res) => {
    void nearbyHttp(req, res, pairing);
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const port = (server.address() as { port: number }).port;
  const bodies: string[] = [];
  const paths: string[] = [];
  const request: typeof fetch = (url, init) => {
    const route = new URL(String(url)).pathname;
    paths.push(route);
    bodies.push(String(init?.body));
    return fetch(`http://127.0.0.1:${port}${route}`, init);
  };
  try {
    expect(pairing.state({ code: invitation.code })).toEqual({ requested: false });
    await requestNearbyOwner(
      { baseUrl: "http://192.168.1.2:6792", client: { name: "Alex’s iPhone", platform: "ios" } },
      undefined,
      request,
    );
    expect(pairing.state({ code: invitation.code }).requests).toEqual([
      {
        id: expect.any(String),
        client: { name: "Alex’s iPhone", platform: "ios" },
        address: "127.0.0.1",
      },
    ]);
    expect(pairing.state({ code: invitation.code })).toMatchObject({ requested: true });
    expect(access.list()).toEqual([]);
    const verified = await verifyNearbyOwner(
      { baseUrl: "http://192.168.1.2:6792", code: invitation.code },
      undefined,
      request,
    );
    expect(verified).toEqual(invitation);
    expect(paths).toEqual([OWNER_NEARBY_REQUEST, OWNER_NEARBY_START, OWNER_NEARBY_FINISH]);
    for (const body of bodies) {
      expect(body).not.toContain('"code"');
      expect(body).not.toContain(JSON.stringify(invitation.code));
    }
    expect(access.list()).toEqual([]);
    expect(enrollTest(access, verified.code).credential).toEqual(expect.any(String));
  } finally {
    server.closeAllConnections();
    await new Promise<void>((resolve) => server.close(() => resolve()));
    pairing.close();
  }
});

test("notification reveals only a current locally prepared code, without issuing or enrolling", async () => {
  const { access, pairing } = setup();
  expect(() => pairing.request()).toThrow("OWNER_INVITATION_DENIED");
  const first = await pairing.prepare(offer);
  const approve = vi.spyOn(access, "approve");
  expect(pairing.state({ code: first.code })).toEqual({ requested: false });
  expect(pairing.request()).toEqual({ requested: true });
  expect(pairing.state({ code: first.code })).toMatchObject({ requested: true });
  expect(approve).not.toHaveBeenCalled();
  expect(access.list()).toEqual([]);
  // A repeated preparation reuses the active code and its notice state instead of
  // retiring a code the host already displayed.
  const repeated = await pairing.prepare(offer);
  expect(repeated.code).toBe(first.code);
  expect(pairing.state({ code: first.code })).toMatchObject({ requested: true });
  // A genuinely renewed code (previous consumed) resets the notice; the old code
  // no longer reveals anything.
  enrollTest(access, first.code);
  const second = await pairing.prepare(offer);
  expect(second.code).not.toBe(first.code);
  expect(pairing.state({ code: second.code })).toEqual({ requested: false });
  expect(pairing.state({ code: first.code })).toEqual({ requested: false });
  pairing.request();
  pairing.close();
  expect(pairing.state({ code: second.code })).toEqual({ requested: false });
});
test("notification rate limits survive code renewal and do not consume the SRP attempt budget", async () => {
  const { access, pairing } = setup();
  const first = await pairing.prepare(offer);
  for (let i = 0; i < 3; i++) pairing.request();
  enrollTest(access, first.code);
  const { code } = await pairing.prepare(offer);
  expect(code).not.toBe(first.code);
  expect(() => pairing.request()).toThrow("OWNER_PAIRING_RATE_LIMITED");
  expect(pairing.state({ code })).toEqual({ requested: false });
  await pairing.begin();
  vi.spyOn(Date, "now").mockReturnValue(Date.now() + 300_001);
  expect(() => pairing.request()).toThrow("OWNER_INVITATION_DENIED");
  expect(pairing.state({ code })).toEqual({ requested: false });
});

test("request notices stay bounded and disappear when the invitation is consumed", async () => {
  const { access, pairing } = setup();
  const { code } = await pairing.prepare(offer);
  for (let i = 0; i < 3; i++)
    pairing.request({ client: { name: `Client ${i}`, platform: "ios" }, address: "192.168.1.10" });
  expect(pairing.state({ code }).requests).toHaveLength(3);
  expect(() => pairing.request()).toThrow("OWNER_PAIRING_RATE_LIMITED");
  expect(access.list()).toHaveLength(0);
  enrollTest(access, code);
  expect(pairing.state({ code })).toEqual({ requested: false });
});

test("HTTP rejects malformed client details and never trusts a forwarded client address", async () => {
  const { access, pairing } = setup();
  const { code } = await pairing.prepare(offer);
  const server = createServer((req, res) => {
    void nearbyHttp(req, res, pairing);
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const endpoint = `http://127.0.0.1:${(server.address() as { port: number }).port}${OWNER_NEARBY_REQUEST}`;
  try {
    for (const name of ["%", "%0ASpoof", "x".repeat(769)]) {
      const response = await fetch(endpoint, {
        method: "POST",
        body: "{}",
        headers: { "X-Amble-Client-Name": name, "X-Amble-Client-Platform": "ios" },
      });
      expect(response.status).toBe(403);
      expect(pairing.state({ code })).toEqual({ requested: false });
    }
    const response = await fetch(endpoint, {
      method: "POST",
      body: "{}",
      headers: { "X-Forwarded-For": "192.168.1.55" },
    });
    expect(await response.json()).toEqual({ requested: true });
    expect(pairing.state({ code }).requests).toEqual([
      { id: expect.any(String), address: "127.0.0.1" },
    ]);
    expect(access.list()).toHaveLength(0);
  } finally {
    server.closeAllConnections();
    await new Promise<void>((resolve) => server.close(() => resolve()));
    pairing.close();
  }
});

test("HTTP keeps the distinct nearby denial so a rate limit never reads as a bad code", async () => {
  const { pairing } = setup();
  await pairing.prepare(offer);
  const server = createServer((req, res) => {
    void nearbyHttp(req, res, pairing);
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const endpoint = `http://127.0.0.1:${(server.address() as { port: number }).port}${OWNER_NEARBY_START}`;
  const start = () =>
    fetch(endpoint, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: "{}",
    });
  try {
    for (let i = 0; i < 5; i++) expect((await start()).status).toBe(200);
    const limited = await start();
    expect(limited.status).toBe(403);
    expect(await limited.json()).toEqual({ code: "OWNER_PAIRING_RATE_LIMITED" });
  } finally {
    server.closeAllConnections();
    await new Promise<void>((resolve) => server.close(() => resolve()));
    pairing.close();
  }
});
