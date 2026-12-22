// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import { describe, expect, test } from "vitest";
import { mkdtemp, readFile, rm, stat, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  createRequireBearerMiddleware,
  extractHttpBearerToken,
  extractWsBearerProtocol,
  extractWsBearerToken,
  hashDaemonPassword,
  isAgentMcpRequestAuthorized,
  isLocalSocketRequest,
  isBearerTokenValidAsync,
  resolveAgentMcpCaller,
  shouldBypassBearerAuth,
} from "./auth.js";
import { resolveSessionAdmission } from "./session-admission-auth.js";
import {
  deleteLocalCredential,
  readLocalCredentialForTarget,
  writeLocalCredential,
} from "./local-credential.js";

const CAPABILITY_TOKEN = "daemon-capability-root";
const CORRECT_PASSWORD_HASH = "$2b$12$OLxyuuP9uLK30Uzc4wQX0O6liuU/Q1t5P2b0Ebf36mULvpVK3DRZW";

describe("daemon bearer validator", () => {
  test("allows any token when no password is configured", async () => {
    expect(await isBearerTokenValidAsync({ password: undefined, token: null })).toBe(true);
    expect(await isBearerTokenValidAsync({ password: undefined, token: "anything" })).toBe(true);
  });

  test("accepts the plaintext token against the bcrypt hash and rejects missing or wrong tokens", async () => {
    expect(
      await isBearerTokenValidAsync({ password: CORRECT_PASSWORD_HASH, token: "correct-password" }),
    ).toBe(true);
    expect(await isBearerTokenValidAsync({ password: CORRECT_PASSWORD_HASH, token: null })).toBe(
      false,
    );
    expect(await isBearerTokenValidAsync({ password: CORRECT_PASSWORD_HASH, token: "wrong" })).toBe(
      false,
    );
  });

  test("hashes a password into a bcrypt value", async () => {
    const hash = hashDaemonPassword("correct-password");

    expect(hash).toMatch(/^\$2[aby]\$12\$/);
    expect(await isBearerTokenValidAsync({ password: hash, token: "correct-password" })).toBe(true);
  });

  test("extracts HTTP bearer tokens", () => {
    expect(extractHttpBearerToken("Bearer secret")).toBe("secret");
    expect(extractHttpBearerToken("Basic secret")).toBeNull();
    expect(extractHttpBearerToken(undefined)).toBeNull();
  });

  test("extracts WebSocket paseo bearer subprotocol tokens", () => {
    const protocol = extractWsBearerProtocol("chat, paseo.bearer.secret.with.dots");

    expect(protocol).toBe("paseo.bearer.secret.with.dots");
    expect(extractWsBearerToken(protocol)).toBe("secret.with.dots");
    expect(extractWsBearerToken("paseo.other.secret")).toBeNull();
  });

  test("bypasses bearer auth for preflight, liveness, and capability-token routes", () => {
    // Preflight is always bypassed regardless of path.
    expect(shouldBypassBearerAuth("OPTIONS", "/api/status")).toBe(true);
    // Unauthenticated liveness probe.
    expect(shouldBypassBearerAuth("GET", "/api/health")).toBe(true);
    // Guarded by its own single-use download token, not the daemon password.
    expect(shouldBypassBearerAuth("GET", "/api/files/download")).toBe(true);
    // Guarded by its own per-agent capability tokens and owner credentials
    // (see resolveAgentMcpCaller), not the global daemon password middleware.
    expect(shouldBypassBearerAuth("POST", "/_internal/mcp/agents")).toBe(true);
    // Everything else stays behind the daemon password.
    expect(shouldBypassBearerAuth("GET", "/api/status")).toBe(false);
    expect(shouldBypassBearerAuth("POST", "/api/files/upload")).toBe(false);
  });

  test("returns 429 from HTTP bearer middleware when password verification is throttled", async () => {
    const middleware = createRequireBearerMiddleware({
      getPasswordHash: () => CORRECT_PASSWORD_HASH,
      verifyPassword: async () => ({ ok: false, throttled: true }),
    });
    const req = {
      method: "GET",
      path: "/api/status",
      header: (name: string) =>
        name.toLowerCase() === "authorization" ? "Bearer guess" : undefined,
    } as Parameters<typeof middleware>[0];
    let statusCode: number | undefined;
    let body: unknown;
    const settled = new Promise<void>((resolve) => {
      const res = {
        status(code: number) {
          statusCode = code;
          return this;
        },
        json(payload: unknown) {
          body = payload;
          resolve();
          return this;
        },
      } as unknown as Parameters<typeof middleware>[1];
      middleware(req, res, () => resolve());
    });
    await settled;
    expect(statusCode).toBe(429);
    expect(body).toEqual({ error: "Too many authentication attempts" });
  });
});

describe("agent MCP caller resolver", () => {
  const AGENT_TOKEN = "agent-cap-token-abc123";
  const resolveAgentToken = (token: string) => (token === AGENT_TOKEN ? "agent-1" : null);

  test("an unscoped request needs an owner credential without a daemon password", async () => {
    const authorize = (authorizationHeader: string | undefined) =>
      isAgentMcpRequestAuthorized({
        password: undefined,
        capabilityToken: CAPABILITY_TOKEN,
        localCredential: "local-credential",
        allowLocalCredential: true,
        authorizationHeader,
      });
    expect(await authorize(undefined)).toBe(false);
    expect(await authorize("Bearer wrong")).toBe(false);
    expect(await authorize(`Bearer ${CAPABILITY_TOKEN}`)).toBe(true);
    expect(await authorize("Bearer local-credential")).toBe(true);
  });

  test("a caller-scoped request does not accept the local credential", async () => {
    expect(
      await isAgentMcpRequestAuthorized({
        password: undefined,
        capabilityToken: CAPABILITY_TOKEN,
        localCredential: "local-credential",
        scopedCapabilityToken: "agent-capability",
        authorizationHeader: "Bearer local-credential",
      }),
    ).toBe(false);
  });

  test("accepts the local credential with and without a daemon password", async () => {
    for (const password of [undefined, CORRECT_PASSWORD_HASH]) {
      expect(
        await isAgentMcpRequestAuthorized({
          password,
          capabilityToken: CAPABILITY_TOKEN,
          localCredential: "local-credential",
          allowLocalCredential: true,
          authorizationHeader: "Bearer local-credential",
        }),
      ).toBe(true);
    }
  });

  test("refuses the local credential from a request that is not local", async () => {
    expect(
      await isAgentMcpRequestAuthorized({
        password: undefined,
        capabilityToken: CAPABILITY_TOKEN,
        localCredential: "local-credential",
        allowLocalCredential: false,
        authorizationHeader: "Bearer local-credential",
      }),
    ).toBe(false);
  });

  test("treats network peers and forwarded remote clients as not local", () => {
    const from = (remoteAddress: string, headers: Record<string, string> = {}) =>
      isLocalSocketRequest({ headers, socket: { remoteAddress } });
    expect(from("127.0.0.1")).toBe(true);
    expect(from("::1")).toBe(true);
    expect(from("192.168.1.20")).toBe(false);
    expect(from("127.0.0.1", { "x-forwarded-for": "203.0.113.9" })).toBe(false);
    expect(from("127.0.0.1", { forwarded: "for=203.0.113.9" })).toBe(false);
  });

  test("fails closed when Authorization is missing or unknown even on passwordless daemons", async () => {
    expect(
      await resolveAgentMcpCaller({
        authorizationHeader: undefined,
        queryCallerAgentId: undefined,
        resolveAgentToken,
        passwordHash: undefined,
      }),
    ).toEqual({ kind: "unauthorized" });

    expect(
      await resolveAgentMcpCaller({
        authorizationHeader: "Basic dXNlcjpwYXNz",
        queryCallerAgentId: undefined,
        resolveAgentToken,
        passwordHash: undefined,
      }),
    ).toEqual({ kind: "unauthorized" });

    expect(
      await resolveAgentMcpCaller({
        authorizationHeader: "Bearer unknown-token",
        queryCallerAgentId: "agent-1",
        resolveAgentToken,
        passwordHash: undefined,
      }),
    ).toEqual({ kind: "unauthorized" });
  });

  test("resolves a valid per-agent capability token to its bound agentId", async () => {
    expect(
      await resolveAgentMcpCaller({
        authorizationHeader: `Bearer ${AGENT_TOKEN}`,
        queryCallerAgentId: undefined,
        resolveAgentToken,
        passwordHash: undefined,
      }),
    ).toEqual({ kind: "agent", agentId: "agent-1" });

    expect(
      await resolveAgentMcpCaller({
        authorizationHeader: `Bearer ${AGENT_TOKEN}`,
        queryCallerAgentId: "agent-1",
        resolveAgentToken,
        passwordHash: CORRECT_PASSWORD_HASH,
      }),
    ).toEqual({ kind: "agent", agentId: "agent-1" });
  });

  test("forbids a per-agent capability token when query callerAgentId does not match", async () => {
    expect(
      await resolveAgentMcpCaller({
        authorizationHeader: `Bearer ${AGENT_TOKEN}`,
        queryCallerAgentId: "agent-2",
        resolveAgentToken,
        passwordHash: undefined,
      }),
    ).toEqual({
      kind: "forbidden",
      reason: "callerAgentId does not match token",
    });

    expect(
      await resolveAgentMcpCaller({
        authorizationHeader: `Bearer ${AGENT_TOKEN}`,
        queryCallerAgentId: "",
        resolveAgentToken,
        passwordHash: undefined,
      }),
    ).toEqual({
      kind: "forbidden",
      reason: "callerAgentId does not match token",
    });
  });

  test("authenticates the local credential as owner and a bare request as nobody", async () => {
    const localCredential = "l".repeat(43);
    for (const passwordHash of [undefined, CORRECT_PASSWORD_HASH]) {
      expect(
        await resolveAgentMcpCaller({
          authorizationHeader: undefined,
          queryCallerAgentId: "agent-2",
          resolveAgentToken,
          localCredential,
          passwordHash,
        }),
      ).toEqual({ kind: "unauthorized" });
      expect(
        await resolveAgentMcpCaller({
          authorizationHeader: `Bearer ${localCredential}`,
          queryCallerAgentId: "agent-2",
          resolveAgentToken,
          localCredential,
          passwordHash,
        }),
      ).toEqual({ kind: "owner", callerAgentId: "agent-2" });
    }
  });

  test("authenticates daemon password as owner and surfaces throttled verification", async () => {
    expect(
      await resolveAgentMcpCaller({
        authorizationHeader: "Bearer correct-password",
        queryCallerAgentId: "agent-2",
        resolveAgentToken,
        passwordHash: CORRECT_PASSWORD_HASH,
      }),
    ).toEqual({ kind: "owner", callerAgentId: "agent-2" });

    expect(
      await resolveAgentMcpCaller({
        authorizationHeader: "Bearer wrong-password",
        queryCallerAgentId: undefined,
        resolveAgentToken,
        passwordHash: CORRECT_PASSWORD_HASH,
      }),
    ).toEqual({ kind: "unauthorized" });

    expect(
      await resolveAgentMcpCaller({
        authorizationHeader: "Bearer guess",
        queryCallerAgentId: undefined,
        resolveAgentToken,
        passwordHash: CORRECT_PASSWORD_HASH,
        verifyPassword: async () => ({ ok: false, throttled: true }),
      }),
    ).toEqual({ kind: "throttled" });
  });
});

describe("hello admission", () => {
  test("admits a stale local credential as unprotected when no password is configured", async () => {
    expect(
      await resolveSessionAdmission({
        credential: { kind: "localCredential", token: "stale" },
        passwordHash: undefined,
        localCredential: "current",
        allowLocalCredential: true,
      }),
    ).toMatchObject({ admission: { principalId: "owner", authMethod: "unprotected" } });
  });

  test("rejects a replayed localCredential", async () => {
    expect(
      await resolveSessionAdmission({
        credential: { kind: "localCredential", token: "current" },
        passwordHash: CORRECT_PASSWORD_HASH,
      }),
    ).toMatchObject({ rejection: "incorrect_password" });
  });

  test("admits a current local credential from this computer", async () => {
    expect(
      await resolveSessionAdmission({
        credential: { kind: "localCredential", token: "current" },
        passwordHash: undefined,
        localCredential: "current",
        allowLocalCredential: true,
      }),
    ).toMatchObject({ admission: { principalId: "owner", authMethod: "local_credential" } });
  });
  test("refuses a local credential from a relayed or network connection", async () => {
    expect(
      await resolveSessionAdmission({
        credential: { kind: "localCredential", token: "current" },
        passwordHash: undefined,
        localCredential: "current",
        allowLocalCredential: false,
      }),
    ).toEqual({ rejection: "incorrect_password" });
  });

  test("accepts a password and current local credential, but rejects old and wrong credentials", async () => {
    const home = await mkdtemp(join(tmpdir(), "paseo-local-auth-"));
    try {
      const first = await writeLocalCredential(home);
      const second = await writeLocalCredential(home);
      const input = {
        passwordHash: CORRECT_PASSWORD_HASH,
        localCredential: second,
        allowLocalCredential: true,
      };
      expect(
        await resolveSessionAdmission({
          ...input,
          credential: { kind: "password", password: "correct-password" },
        }),
      ).toMatchObject({ admission: { principalId: "owner" } });
      expect(
        await resolveSessionAdmission({
          ...input,
          credential: { kind: "localCredential", token: second },
        }),
      ).toMatchObject({ admission: { principalId: "owner" } });
      expect(
        await resolveSessionAdmission({
          ...input,
          credential: { kind: "localCredential", token: first },
        }),
      ).toEqual({ rejection: "incorrect_password" });
      expect(
        await resolveSessionAdmission({
          ...input,
          credential: { kind: "password", password: "wrong" },
        }),
      ).toEqual({ rejection: "incorrect_password" });
      expect(await resolveSessionAdmission({ ...input, credential: undefined })).toEqual({
        rejection: "password_required",
      });
    } finally {
      await deleteLocalCredential(home);
      await rm(home, { recursive: true, force: true });
    }
  });

  test("writes a private rotating credential and reads it only for the matching target", async () => {
    const home = await mkdtemp(join(tmpdir(), "paseo-local-file-"));
    try {
      await writeFile(join(home, "paseo.pid"), JSON.stringify({ listen: "127.0.0.1:6767" }));
      const first = await writeLocalCredential(home);
      if (process.platform !== "win32") {
        expect((await stat(join(home, "local-credential"))).mode & 0o777).toBe(0o600);
      }
      expect(readLocalCredentialForTarget(home, "tcp://localhost:6767")).toBe(first);
      expect(readLocalCredentialForTarget(home, "tcp://remote.example:6767")).toBeNull();
      const second = await writeLocalCredential(home);
      expect(second).not.toBe(first);
      expect((await readFile(join(home, "local-credential"), "utf8")).trim()).toBe(second);
      await deleteLocalCredential(home);
      expect(readLocalCredentialForTarget(home, "localhost:6767")).toBeNull();
    } finally {
      await rm(home, { recursive: true, force: true });
    }
  });
});
