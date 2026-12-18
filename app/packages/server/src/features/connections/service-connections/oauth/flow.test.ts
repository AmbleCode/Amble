import { describe, expect, it, vi } from "vitest";
import { createHash } from "node:crypto";
import { request } from "node:http";
import { Server as NetServer } from "node:net";
import { htmlToText } from "./content.js";
import { createOAuthCredentialStore } from "./storage.js";
import { connectionFixture, callbackFrom, tokenResponse } from "../test-fixtures.js";

function malformedCallbackStatus(callback: URL) {
  return new Promise<number | undefined>((resolve, reject) => {
    const malformed = request(
      { hostname: callback.hostname, port: callback.port, path: "//[", method: "GET" },
      (response) => {
        response.resume();
        response.on("end", () => resolve(response.statusCode));
      },
    );
    malformed.on("error", reject);
    malformed.end();
  });
}

function callbackWithCookies(callback: URL, cookieBytes: number) {
  return new Promise<{ status: number | undefined; body: string }>((resolve, reject) => {
    const sent = request(
      {
        hostname: "127.0.0.1",
        port: callback.port,
        path: `${callback.pathname}${callback.search}`,
        method: "GET",
        headers: { host: callback.host, cookie: `synthetic=${"c".repeat(cookieBytes)}` },
      },
      (response) => {
        let body = "";
        response.setEncoding("utf8");
        response.on("data", (chunk: string) => (body += chunk));
        response.on("end", () => resolve({ status: response.statusCode, body }));
      },
    );
    sent.on("error", reject);
    sent.end();
  });
}

describe("OAuth loopback connection", () => {
  const fixture = connectionFixture();
  function setup(fetchImpl = vi.fn<typeof fetch>(async () => tokenResponse())) {
    const home = fixture.home();
    let allowed = true;
    let now = Date.now();
    const service = fixture.service({
      paseoHome: home,
      clients: { google: { clientId: "synthetic-client" } },
      isAuthorized: () => allowed,
      fetchImpl,
      now: () => now,
    });
    return {
      home,
      service,
      fetchImpl,
      deny: () => {
        allowed = false;
        service.revoke();
      },
      expire: () => {
        now += 301000;
      },
    };
  }
  it("requires PKCE and exact state, consumes code once, stores encrypted credentials and returns public status", async () => {
    const { home, service, fetchImpl } = setup();
    const result = await service.start("gmail");
    expect(result.status).toBe("started");
    if (result.status !== "started") throw new Error("fixture start failed");
    const authorization = new URL(result.authorizationUrl);
    expect(authorization.origin).toBe("https://accounts.google.com");
    expect(authorization.searchParams.get("code_challenge_method")).toBe("S256");
    expect(authorization.searchParams.get("scope")).toBe(
      "https://www.googleapis.com/auth/gmail.readonly openid email",
    );
    expect(authorization.searchParams.get("prompt")).toBe("select_account consent");
    const callback = callbackFrom(result.authorizationUrl);
    expect(callback.hostname).toBe("127.0.0.1");
    const badState = new URL(callback);
    badState.searchParams.set("state", "wrong");
    expect((await fetch(badState)).status).toBe(400);
    const duplicates = new URL(callback);
    duplicates.searchParams.append("state", callback.searchParams.get("state")!);
    expect((await fetch(duplicates)).status).toBe(400);
    const malformedStatus = await malformedCallbackStatus(callback);
    expect(malformedStatus).toBe(400);
    expect(fetchImpl).not.toHaveBeenCalled();
    const text = await (await fetch(callback)).text();
    expect(text).not.toContain("synthetic-code");
    await vi.waitFor(() =>
      expect(service.status(result.attemptId).attemptStatus).toBe("connected"),
    );
    expect(fetchImpl).toHaveBeenCalledTimes(1);
    const init = fetchImpl.mock.calls[0]?.[1] as RequestInit;
    const params = init.body as URLSearchParams;
    expect(createHash("sha256").update(params.get("code_verifier")!).digest("base64url")).toBe(
      authorization.searchParams.get("code_challenge"),
    );
    expect(init.redirect).toBe("error");
    expect(createOAuthCredentialStore(home).read("gmail")?.refreshToken).toBe(
      "test-refresh-secret",
    );
    expect(JSON.stringify(service.list())).not.toContain("test-access-secret");
    await expect(fetch(callback)).rejects.toThrow();
    expect(fetchImpl).toHaveBeenCalledTimes(1);
  });
  it("rejects code replay while exchange is pending", async () => {
    let release!: (response: Response) => void;
    const fetchImpl = vi.fn<typeof fetch>(
      () =>
        new Promise<Response>((resolve) => {
          release = resolve;
        }),
    );
    const { service } = setup(fetchImpl);
    const start = await service.start("gmail");
    if (start.status !== "started") throw new Error();
    const callback = callbackFrom(start.authorizationUrl);
    await fetch(callback);
    expect((await fetch(callback)).status).toBe(400);
    release(tokenResponse());
    await vi.waitFor(() => expect(service.status(start.attemptId).attemptStatus).toBe("connected"));
    expect(fetchImpl).toHaveBeenCalledTimes(1);
  });
  it("replaces an abandoned attempt when the same service is started again", async () => {
    const { service, fetchImpl } = setup();
    const abandoned = await service.start("gmail");
    if (abandoned.status !== "started") throw new Error();
    const retried = await service.start("gmail");
    if (retried.status !== "started") throw new Error("retry was locked out");
    expect(retried.attemptId).not.toBe(abandoned.attemptId);
    expect(service.status(abandoned.attemptId).attemptStatus).toBe("expired");
    expect(service.status(retried.attemptId).attemptStatus).toBe("pending");
    // The old tab's state is no longer accepted, whether or not its port was reused.
    const stale = await fetch(callbackFrom(abandoned.authorizationUrl)).then(
      (response) => response.status,
      () => "closed",
    );
    expect([400, "closed"]).toContain(stale);
    expect(fetchImpl).not.toHaveBeenCalled();
    await fetch(callbackFrom(retried.authorizationUrl));
    await vi.waitFor(() =>
      expect(service.status(retried.attemptId).attemptStatus).toBe("connected"),
    );
    expect(fetchImpl).toHaveBeenCalledTimes(1);
  });
  it("does not use up the attempt limit on abandoned retries", async () => {
    const { service } = setup();
    for (let index = 0; index < 40; index += 1)
      expect((await service.start("gmail")).status).toBe("started");
  });
  it("refuses a new start while the code is being exchanged", async () => {
    let release!: (response: Response) => void;
    const fetchImpl = vi.fn<typeof fetch>(
      () =>
        new Promise<Response>((resolve) => {
          release = resolve;
        }),
    );
    const { service } = setup(fetchImpl);
    const start = await service.start("gmail");
    if (start.status !== "started") throw new Error();
    await fetch(callbackFrom(start.authorizationUrl));
    expect(await service.start("gmail")).toMatchObject({
      status: "error",
      code: "already_pending",
    });
    expect(service.status(start.attemptId).attemptStatus).toBe("pending");
    release(tokenResponse());
    await vi.waitFor(() => expect(service.status(start.attemptId).attemptStatus).toBe("connected"));
  });
  it("handles user denial and expiry without contacting the token endpoint", async () => {
    const { service, fetchImpl, expire } = setup();
    const denied = await service.start("gmail");
    if (denied.status !== "started") throw new Error();
    const callback = callbackFrom(denied.authorizationUrl);
    callback.searchParams.delete("code");
    callback.searchParams.set("error", "access_denied");
    await fetch(callback);
    expect(service.status(denied.attemptId).attemptStatus).toBe("denied");
    const expired = await service.start("gmail");
    if (expired.status !== "started") throw new Error();
    expire();
    expect(service.status(expired.attemptId).attemptStatus).toBe("expired");
    expect(fetchImpl).not.toHaveBeenCalled();
    expect(service.status("not-this-session").attemptStatus).toBe("expired");
  });
  it.each(["disconnect", "revocation", "other-session-disconnect"])(
    "blocks delayed credential writes after %s",
    async (action) => {
      let release!: (response: Response) => void;
      const { home, service, deny } = setup(
        vi.fn(
          () =>
            new Promise<Response>((resolve) => {
              release = resolve;
            }),
        ),
      );
      const start = await service.start("gmail");
      if (start.status !== "started") throw new Error();
      await fetch(callbackFrom(start.authorizationUrl));
      if (action === "disconnect") service.disconnect("gmail");
      else if (action === "revocation") deny();
      else fixture.service({ paseoHome: home, isAuthorized: () => true }).disconnect("gmail");
      release(tokenResponse());
      await service.dispose();
      expect(createOAuthCredentialStore(home).read("gmail")).toBeNull();
    },
  );
  it("rejects wrong scope and redacts token endpoint errors", async () => {
    const { service } = setup(vi.fn(async () => tokenResponse("unrelated-scope")));
    const start = await service.start("gmail");
    if (start.status !== "started") throw new Error();
    await fetch(callbackFrom(start.authorizationUrl));
    await vi.waitFor(() => expect(service.status(start.attemptId).attemptStatus).toBe("failed"));
    expect(JSON.stringify(service.status(start.attemptId))).not.toContain("secret");
  });
  it("says when the provider refused the client, so the app does not suggest trying again", async () => {
    const { service } = setup(
      vi.fn(async () =>
        Response.json(
          { error: "invalid_request", error_description: "client_secret is missing." },
          { status: 400 },
        ),
      ),
    );
    const start = await service.start("gmail");
    if (start.status !== "started") throw new Error();
    await fetch(callbackFrom(start.authorizationUrl));
    await vi.waitFor(() => expect(service.status(start.attemptId).attemptStatus).toBe("failed"));
    expect(service.status(start.attemptId).connection).toMatchObject({
      status: "not_connected",
      unavailableReason: "oauth_not_configured",
    });
  });
  it("uses Microsoft's dynamic-port localhost redirect and accepts canonical short Graph scope names", async () => {
    const fetchImpl = vi.fn<typeof fetch>(async () => tokenResponse("Mail.Read offline_access"));
    const service = fixture.service({
      paseoHome: fixture.home(),
      clients: { microsoft: { clientId: "test" } },
      isAuthorized: () => true,
      fetchImpl,
    });
    const start = await service.start("outlook");
    if (start.status !== "started") throw new Error();
    const authorization = new URL(start.authorizationUrl);
    expect(authorization.origin).toBe("https://login.microsoftonline.com");
    expect(authorization.searchParams.get("scope")).toBe(
      "https://graph.microsoft.com/Mail.Read openid profile email offline_access",
    );
    expect(authorization.searchParams.get("prompt")).toBe("select_account");
    const callback = callbackFrom(start.authorizationUrl);
    expect(callback.hostname).toBe("localhost");
    await fetch(callback);
    await vi.waitFor(() => expect(service.status(start.attemptId).attemptStatus).toBe("connected"));
  });
  it("accepts a long code with a large cookie header and refuses an unbounded one readably", async () => {
    const fetchImpl = vi.fn<typeof fetch>(async () => tokenResponse("Mail.Read offline_access"));
    const service = fixture.service({
      paseoHome: fixture.home(),
      clients: { microsoft: { clientId: "test" } },
      isAuthorized: () => true,
      fetchImpl,
    });
    const start = await service.start("outlook");
    if (start.status !== "started") throw new Error();
    const code = `M.${"x".repeat(6000)}`;
    const callback = callbackFrom(start.authorizationUrl, code);

    const refused = await callbackWithCookies(callback, 70 * 1024);
    expect(refused.status).toBe(431);
    expect(refused.body).toContain("cookies");
    expect(refused.body).not.toContain("xxxx");
    expect(service.status(start.attemptId).attemptStatus).toBe("pending");
    expect(fetchImpl).not.toHaveBeenCalled();

    // The refusal consumed nothing, so a reload with fewer cookies still completes.
    expect((await callbackWithCookies(callback, 48 * 1024)).status).toBe(200);
    await vi.waitFor(() => expect(service.status(start.attemptId).attemptStatus).toBe("connected"));
    const init = fetchImpl.mock.calls[0]?.[1] as RequestInit;
    expect((init.body as URLSearchParams).get("code")).toBe(code);
  });
  it("closes a listener when disposed during startup", async () => {
    const { service, fetchImpl } = setup();
    const starting = service.start("gmail");
    const outcome = starting.catch((error: Error) => error);
    await service.dispose();
    expect(await outcome).toHaveProperty("message", "CONNECTIONS_ACCESS_DENIED");
    expect(fetchImpl).not.toHaveBeenCalled();
  });
  it("finishes cleanup when the host cannot bind a callback listener", async () => {
    const { service, fetchImpl } = setup();
    const binding = vi.spyOn(NetServer.prototype, "listen").mockImplementationOnce(() => {
      throw new Error("synthetic bind failure");
    });
    try {
      expect(await service.start("gmail")).toMatchObject({ status: "error", code: "unsupported" });
      await service.dispose();
      expect(fetchImpl).not.toHaveBeenCalled();
    } finally {
      binding.mockRestore();
    }
  });
});

describe("htmlToText", () => {
  it("decodes each HTML entity once", () => {
    expect(htmlToText("<p>A &amp;lt; B &amp; C</p>")).toBe("A &lt; B & C");
  });
});
