import { EventEmitter } from "node:events";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { expect, test, vi } from "vitest";
import {
  PairingSnapshot,
  closeTestSnapshots,
  enrollTest,
} from "../../pairing/client-identity/testing.js";
import { PrivatePreviewHost } from "../client-preview/index.js";
import type { PreviewAuthCapturedIntent } from "@getpaseo/protocol/preview-authentication";

test("host auth admission preserves old leases and fences exact viewer/document/target ownership", async () => {
  const realNow = Date.now;
  let simulatedNow: number | undefined;
  const clock = vi.spyOn(Date, "now").mockImplementation(() => simulatedNow ?? realNow());
  const home = await mkdtemp(path.join(tmpdir(), "amble-auth-host-"));
  const target = { workspaceId: "project", scriptName: "web" };
  let intent: PreviewAuthCapturedIntent | null = {
    providerId: "google",
    appAttemptId: "a".repeat(32),
    documentId: "d".repeat(32),
  };
  let fingerprint = "config-1";
  let configReads = 0;
  let blockConfigAt = -1;
  let releaseConfig!: () => void;
  const complete = vi.fn(async () => undefined);
  const host = new PrivatePreviewHost({
    home,
    pairings: new PairingSnapshot(home),
    serverId: "host",
    resolve: () => ({ port: 4321, runtimeId: "run" }),
    launch: async () => {},
    isConfiguredService: async () => true,
    accountApps: () => ({
      stillAuthorized: () => true,
      associate: async () => {
        throw new Error("unused");
      },
      restore: async () => {
        throw new Error("unused");
      },
    }),
    authenticationConfiguration: async () => {
      configReads++;
      if (configReads === blockConfigAt)
        await new Promise<void>((resolve) => {
          releaseConfig = resolve;
        });
      return {
        fingerprint,
        configuration: {
          version: 1,
          providers: [
            {
              id: "google",
              label: "Google",
              scripts: ["web"],
              launch: { origin: "https://auth.example.com", path: "/start" },
              completion: { mode: "event", path: "/complete" },
            },
          ],
        },
      };
    },
    renderedEngine: {
      supportsAuthentication: () => true,
      open: async () => ({
        capture: async () => new Uint8Array([1]),
        input: async () => {},
        close: async () => {},
        authenticationIntent: async () => intent,
        completeAuthentication: complete,
      }),
    },
  });
  const request = async (message: object): Promise<Record<string, unknown>> => {
    let response: Record<string, unknown> | undefined;
    const peer = Object.assign(new EventEmitter(), {
      send: async (raw: string | Uint8Array) => {
        response = JSON.parse(String(raw));
        queueMicrotask(() => peer.close());
      },
      close: () => peer.emit("close"),
    });
    host.attachDirect(peer);
    const closed = new Promise<void>((resolve) => peer.once("close", resolve));
    peer.emit("message", JSON.stringify(message));
    await closed;
    return response!;
  };
  try {
    const grant = enrollTest(host.access, host.access.approve("phone", target, "attach-only"));
    const lease = await request({ type: "lyre.preview.open", credential: grant.credential });
    expect(Object.keys(lease).sort()).toEqual(["expiresAt", "token"]);
    const sibling = await request({ type: "lyre.preview.open", credential: grant.credential });
    const access = { credential: grant.credential, token: lease.token };
    const apps = [{ appId: "00000000-0000-4000-8000-0000000000a1", ...target }];
    const account = "same-account";
    const phone = host.access.grantAccountGrants({
      accountId: account,
      publicKey: "A".repeat(43) + "=",
      apps,
    })[0]!;
    const tablet = host.access.grantAccountGrants({
      accountId: account,
      publicKey: "B".repeat(43) + "=",
      apps,
    })[0]!;
    expect(host.access.authenticate(phone.credential).id).not.toBe(
      host.access.authenticate(tablet.credential).id,
    );
    const accountViews = [];
    for (const device of [phone, tablet]) {
      const deviceLease = await request({
        type: "lyre.preview.open",
        credential: device.credential,
      });
      const deviceAccess = { credential: device.credential, token: deviceLease.token };
      const render = await request({
        type: "lyre.preview.render.open",
        ...deviceAccess,
        width: 800,
        height: 600,
      });
      const auth = await request({
        type: "lyre.preview.auth.begin",
        ...deviceAccess,
        renderId: render.renderId,
        intent: { providerId: "google", appAttemptId: "a".repeat(32) },
      });
      accountViews.push({ ...deviceAccess, renderId: render.renderId, attemptId: auth.attemptId });
    }
    expect(accountViews[0]!.attemptId).not.toBe(accountViews[1]!.attemptId);
    expect((await request({ type: "lyre.preview.auth.status", ...accountViews[0]! })).state).toBe(
      "pending",
    );
    expect(
      await request({
        type: "lyre.preview.auth.complete",
        ...accountViews[1]!,
        attemptId: accountViews[0]!.attemptId,
      }),
    ).toEqual({ type: "lyre.preview.denied", code: "PREVIEW_ACCESS_DENIED" });
    const begin = {
      type: "lyre.preview.auth.begin",
      ...access,
      intent: { providerId: "google", appAttemptId: "a".repeat(32) },
    };
    const privateAttempt = await request(begin);
    expect(privateAttempt).toMatchObject({ state: "pending", hostname: "auth.example.com" });
    expect(
      await request({
        type: "lyre.preview.auth.complete",
        credential: grant.credential,
        token: sibling.token,
        attemptId: privateAttempt.attemptId,
      }),
    ).toEqual({ type: "lyre.preview.denied", code: "PREVIEW_ACCESS_DENIED" });
    const opened = await request({
      type: "lyre.preview.render.open",
      ...access,
      width: 800,
      height: 600,
    });
    const rendered = { ...access, renderId: opened.renderId };
    expect(
      await request({
        type: "lyre.preview.auth.status",
        ...rendered,
        includePreviewAuthentication: true,
      }),
    ).toMatchObject({ state: "intent", previewAuthentication: true });
    const first = await request({ ...begin, ...rendered });
    intent = { ...intent!, appAttemptId: "b".repeat(32), documentId: "e".repeat(32) };
    const second = await request({
      ...begin,
      ...rendered,
      intent: { providerId: intent.providerId, appAttemptId: intent.appAttemptId },
    });
    expect(second.state).toBe("pending");
    expect(second.attemptId).not.toBe(first.attemptId);
    expect(
      await request({
        type: "lyre.preview.auth.complete",
        ...rendered,
        attemptId: first.attemptId,
      }),
    ).toEqual({ type: "lyre.preview.denied", code: "PREVIEW_ACCESS_DENIED" });
    const returned = await request({
      type: "lyre.preview.auth.complete",
      ...rendered,
      attemptId: second.attemptId,
    });
    expect(returned.state).toBe("returned");
    expect(complete).toHaveBeenCalledWith(
      expect.objectContaining({ documentId: "e".repeat(32), outcome: "returned" }),
      expect.any(AbortSignal),
    );
    intent = { providerId: "google", appAttemptId: "c".repeat(32), documentId: "f".repeat(32) };
    const expiring = await request({
      ...begin,
      ...rendered,
      intent: { providerId: intent.providerId, appAttemptId: intent.appAttemptId },
    });
    complete.mockClear();
    blockConfigAt = configReads + 2;
    const delayed = request({
      type: "lyre.preview.auth.complete",
      ...rendered,
      attemptId: expiring.attemptId,
    });
    await vi.waitFor(() => expect(releaseConfig).toBeTypeOf("function"));
    simulatedNow = expiring.expiresAt as number;
    try {
      releaseConfig();
      expect(await delayed).toMatchObject({ state: "failed", code: "PREVIEW_AUTH_EXPIRED" });
      expect(complete).not.toHaveBeenCalled();
    } finally {
      simulatedNow = undefined;
      blockConfigAt = -1;
    }
    expect(
      await request({
        type: "lyre.preview.auth.status",
        ...rendered,
        attemptId: expiring.attemptId,
      }),
    ).toMatchObject({ state: "expired" });
    intent = { providerId: "google", appAttemptId: "g".repeat(32), documentId: "i".repeat(32) };
    expect(
      (
        await request({
          ...begin,
          ...rendered,
          intent: { providerId: intent.providerId, appAttemptId: intent.appAttemptId },
        })
      ).state,
    ).toBe("pending");
    intent = { providerId: "undeclared", appAttemptId: "c".repeat(32), documentId: "f".repeat(32) };
    expect(await request({ type: "lyre.preview.auth.status", ...rendered })).toMatchObject({
      state: "failed",
      code: "PREVIEW_AUTH_SETUP_REQUIRED",
    });
    fingerprint = "changed";
    expect(
      await request({
        type: "lyre.preview.auth.status",
        ...access,
        attemptId: privateAttempt.attemptId,
      }),
    ).toMatchObject({ state: "failed", code: "PREVIEW_AUTH_CHANGED" });
  } finally {
    await host.close();
    clock.mockRestore();
    closeTestSnapshots();
    await rm(home, { recursive: true, force: true });
  }
});
