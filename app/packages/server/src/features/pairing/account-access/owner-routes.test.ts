import http from "node:http";
import { randomUUID } from "node:crypto";
import os from "node:os";
import path from "node:path";
import express from "express";
import { expect, test, vi } from "vitest";
import { createAccountHostBinding } from "./runtime.js";
import { createAccountHostBindingRoutes } from "./owner-routes.js";
import type { HostDirectoryResponder } from "./directory-responder.js";
import { requirePreviewLocalOwner } from "../../mobile-viewer/client-preview/index.js";
import {
  AccountHostBindingChallengeSchema,
  type AccountHostBindingContext,
  type AccountHostProofVerified,
} from "@getpaseo/protocol/account-access";
const key = Buffer.alloc(32, 7).toString("base64");
async function fixture(
  tcp = false,
  directory?: HostDirectoryResponder,
  deviceRemoval?: () => "none" | "pending" | "unsaved",
) {
  let owner: string | null = null;
  const verify = vi.fn(
    async (context: AccountHostBindingContext, _proof: string, _signal: AbortSignal) => ({
      ...context,
      userId: "11111111-1111-4111-8111-111111111111",
      sessionId: "22222222-2222-4222-8222-222222222222",
      expiresAt: new Date(Date.now() + 90000).toISOString(),
    }),
  );
  const binding = createAccountHostBinding({
    hostId: "local-daemon",
    daemonPublicKeyB64: key,
    store: {
      bindOwner(id) {
        owner = id;
      },
    },
    verifyProof: verify,
    ...(deviceRemoval ? { deviceRemoval } : {}),
  });
  let parsed = 0;
  const app = express();
  app.use("/api/account-access", requirePreviewLocalOwner);
  app.use(
    express.json({
      verify: () => {
        parsed++;
      },
    }),
  );
  app.use("/api/account-access", createAccountHostBindingRoutes(binding, directory));
  const server = http.createServer(app);
  const socketPath =
    process.platform === "win32"
      ? `\\\\.\\pipe\\amble-account-binding-${randomUUID()}`
      : path.join(os.tmpdir(), `amble-account-${randomUUID()}.sock`);
  await new Promise<void>((resolve) =>
    tcp ? server.listen(0, "127.0.0.1", resolve) : server.listen(socketPath, resolve),
  );
  const connection = tcp
    ? { host: "127.0.0.1", port: (server.address() as import("node:net").AddressInfo).port }
    : { socketPath };
  const request = (route: string, body?: unknown) => {
    let req!: http.ClientRequest;
    const result = new Promise<{ status: number; body: unknown }>((resolve, reject) => {
      req = http.request(
        {
          ...connection,
          path: "/api/account-access" + route,
          method: body === undefined ? "GET" : "POST",
          agent: false,
          headers: { "content-type": "application/json" },
        },
        (res) => {
          let text = "";
          res.on("data", (chunk) => {
            text += chunk;
          });
          res.on("end", () => {
            try {
              resolve({ status: res.statusCode!, body: JSON.parse(text) });
            } catch (error) {
              reject(error);
            }
          });
        },
      );
      req.on("error", reject);
      req.end(body === undefined ? undefined : JSON.stringify(body));
    });
    return { result, abort: () => req.destroy(new Error("fixture disconnected")) };
  };
  return {
    binding,
    verify,
    request,
    parsed: () => parsed,
    owner: () => owner,
    async close() {
      directory?.close();
      binding.close();
      await new Promise<void>((resolve) => server.close(() => resolve()));
    },
  };
}

function directoryFixture() {
  const local = {
    context: {
      purpose: "local-host-owner-binding" as const,
      hostId: "local-daemon",
      daemonPublicKeyB64: key,
      challenge: "ab".repeat(32),
    },
    bindingProofHash: "cd".repeat(32),
    offer: {
      serverId: "local-daemon",
      daemonPublicKeyB64: key,
      relayEndpoint: "relay.example.test:443",
      relayUseTls: true,
    },
    expiresAt: new Date(Date.now() + 80000).toISOString(),
    proofExpiresAt: new Date(Date.now() + 90000).toISOString(),
  };
  const packet = {
    challengeId: "ef".repeat(32),
    ephemeralPublicKeyB64: key,
    sealedB64: "A".repeat(56),
    expiresAt: local.proofExpiresAt,
  };
  const response = { challengeId: packet.challengeId, response: "aa".repeat(32) };
  const directory = {
    context: vi.fn(() => local),
    respond: vi.fn(async (_raw: unknown, _signal?: AbortSignal) => response),
    close: vi.fn(),
  };
  return { local, packet, response, directory };
}

test("directory context and response remain local IPC only, ahead of body parsing", async () => {
  const d = directoryFixture(),
    f = await fixture(true, d.directory);
  try {
    for (const route of ["/directory/context", "/directory/respond"])
      expect((await f.request(route, { private: "must not parse" }).result).status).toBe(403);
    expect(f.parsed()).toBe(0);
    expect(d.directory.context).not.toHaveBeenCalled();
    expect(d.directory.respond).not.toHaveBeenCalled();
  } finally {
    await f.close();
  }
});
test("real directory IPC has strict context input, query denial, safe errors and terminal lifetime", async () => {
  const d = directoryFixture(),
    f = await fixture(false, d.directory);
  try {
    expect((await f.request("/directory/context", { hostId: "forged" }).result).status).toBe(400);
    expect((await f.request("/directory/context?override=1", {}).result).status).toBe(400);
    expect(d.directory.context).not.toHaveBeenCalled();
    expect((await f.request("/directory/context", {}).result).body).toEqual(d.local);
    expect((await f.request("/directory/respond", d.packet).result).body).toEqual(d.response);
    expect(d.directory.respond.mock.calls[0]![0]).toEqual(d.packet);
    expect(d.directory.respond.mock.calls[0]![1]!.aborted).toBe(true);
    d.directory.respond.mockRejectedValueOnce(new Error("private secret or filesystem path"));
    expect((await f.request("/directory/respond", d.packet).result).body).toEqual({
      code: "ACCOUNT_ACCESS_UNAVAILABLE",
    });
  } finally {
    await f.close();
  }
});
test("disabled directory remains unavailable without changing local account binding", async () => {
  const f = await fixture();
  try {
    for (const route of ["/directory/context", "/directory/respond"])
      expect((await f.request(route, {}).result).body).toEqual({
        code: "ACCOUNT_ACCESS_SETUP_REQUIRED",
      });
    expect(f.binding.status()).toMatchObject({ phase: "unbound" });
    expect(f.verify).not.toHaveBeenCalled();
  } finally {
    await f.close();
  }
});
test("disconnecting directory IPC cancels its lifetime and ignores a late answer", async () => {
  const d = directoryFixture(),
    f = await fixture(false, d.directory);
  let finish!: (response: typeof d.response) => void;
  d.directory.respond.mockImplementationOnce(
    () =>
      new Promise((resolve) => {
        finish = resolve;
      }),
  );
  try {
    const request = f.request("/directory/respond", d.packet);
    const rejected = expect(request.result).rejects.toThrow("fixture disconnected");
    await vi.waitFor(() => expect(d.directory.respond).toHaveBeenCalledOnce());
    request.abort();
    await rejected;
    await vi.waitFor(() => expect(d.directory.respond.mock.calls[0]![1]!.aborted).toBe(true));
    finish(d.response);
    await new Promise((resolve) => setImmediate(resolve));
    expect(f.owner()).toBeNull();
    expect(f.verify).not.toHaveBeenCalled();
  } finally {
    await f.close();
  }
});
test("loopback TCP is denied before JSON parsing or account proof access", async () => {
  const f = await fixture(true);
  try {
    expect((await f.request("/challenge", { private: "must not parse" }).result).status).toBe(403);
    expect(f.parsed()).toBe(0);
    expect(f.verify).not.toHaveBeenCalled();
  } finally {
    await f.close();
  }
});
test("real local IPC challenge/bind/conditional clear keeps identity and proof private", async () => {
  const f = await fixture();
  try {
    expect((await f.request("/challenge", { userId: "forged" }).result).status).toBe(400);
    const challenge = AccountHostBindingChallengeSchema.parse(
      (await f.request("/challenge", {}).result).body,
    );
    const bound = await f.request("/bind", { context: challenge.context, proof: "ab".repeat(32) })
      .result;
    expect(bound.status).toBe(200);
    expect(bound.body).toMatchObject({ phase: "bound" });
    expect(JSON.stringify(bound.body)).not.toContain("11111111");
    expect((await f.request("/clear", { challenge: "ff".repeat(32) }).result).body).toMatchObject({
      phase: "bound",
    });
    expect(
      (await f.request("/clear", { challenge: challenge.context.challenge }).result).body,
    ).toMatchObject({ phase: "unbound" });
    expect(f.owner()).toBeNull();
  } finally {
    await f.close();
  }
});
test("disconnecting real local IPC aborts pending proof and cannot persist its late reply", async () => {
  const f = await fixture();
  let finish!: (value: AccountHostProofVerified) => void;
  f.verify.mockImplementationOnce(
    () =>
      new Promise((resolve) => {
        finish = resolve;
      }),
  );
  try {
    const challenge = AccountHostBindingChallengeSchema.parse(
      (await f.request("/challenge", {}).result).body,
    );
    const binding = f.request("/bind", { context: challenge.context, proof: "ab".repeat(32) });
    const rejected = expect(binding.result).rejects.toThrow("fixture disconnected");
    await vi.waitFor(() => expect(f.verify).toHaveBeenCalledOnce());
    binding.abort();
    await rejected;
    await vi.waitFor(() => expect(f.verify.mock.calls[0]![2].aborted).toBe(true));
    finish({
      ...challenge.context,
      userId: "11111111-1111-4111-8111-111111111111",
      sessionId: "22222222-2222-4222-8222-222222222222",
      expiresAt: new Date(Date.now() + 90000).toISOString(),
    });
    await Promise.resolve();
    expect(f.owner()).toBeNull();
  } finally {
    await f.close();
  }
});

test.each(["pending", "unsaved"] as const)(
  "an unfinished device removal (%s) is readable over local IPC only",
  async (state) => {
    const local = await fixture(false, undefined, () => state);
    const tcp = await fixture(true, undefined, () => state);
    try {
      expect(await local.request("/device-removal").result).toEqual({
        status: 200,
        body: { state },
      });
      expect((await local.request("/device-removal?clear=1").result).status).toBe(400);
      expect((await tcp.request("/device-removal").result).status).toBe(403);
    } finally {
      await local.close();
      await tcp.close();
    }
  },
);

test("the explicit sign-out request works over local IPC only, ahead of body parsing", async () => {
  const local = await fixture();
  const tcp = await fixture(true);
  try {
    expect((await local.request("/sign-out", {}).result).body).toMatchObject({
      phase: "unbound",
    });
    expect((await local.request("/sign-out", { userId: "forged" }).result).status).toBe(400);
    expect((await tcp.request("/sign-out", {}).result).status).toBe(403);
    expect(tcp.parsed()).toBe(0);
  } finally {
    await local.close();
    await tcp.close();
  }
});
