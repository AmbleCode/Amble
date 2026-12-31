import { describe, expect, test, vi } from "vitest";
import {
  OpenCodeV2NativeOAuthSetup,
  checkedOpenCodeV2AuthorizationUrl,
  type OpenCodeV2OAuthTransport,
} from "./opencode-v2.js";

const authorizationUrl =
  "https://auth.openai.com/api/accounts/authorize?client_id=dynamic_agent_client&redirect_uri=http%3A%2F%2F127.0.0.1%3A45678%2Fauth%2Fcallback&resource=https%3A%2F%2Fapi.openai.com%2Fv1&response_type=code&scope=openid%20chatgpt.tokens.use.direct&state=fixture&nonce=fixture&code_challenge_method=S256&code_challenge=fixture";
function fixture() {
  const get = vi.fn().mockResolvedValue({
    data: {
      methods: [{ id: "chatgpt-token-sharing", type: "oauth", label: "Sign in with ChatGPT" }],
    },
  });
  const connect = vi
    .fn()
    .mockResolvedValue({ data: { attemptID: "con_fixture", url: authorizationUrl, mode: "auto" } });
  const status = vi.fn().mockResolvedValue({ data: { status: "complete" } });
  const cancel = vi.fn().mockResolvedValue(undefined);
  const release = vi.fn().mockResolvedValue(undefined);
  const openUrl = vi.fn().mockResolvedValue(undefined);
  const transport: OpenCodeV2OAuthTransport = { get, oauth: { connect, status, cancel } };
  const acquire = vi.fn().mockResolvedValue({ client: { integration: transport }, release });
  const setup = new OpenCodeV2NativeOAuthSetup({
    connect: acquire,
    service: "openai",
    cwd: "fixture-project",
    openUrl,
  });
  return { setup, get, connect, status, cancel, release, openUrl, acquire };
}
describe("OpenCode v2 native OAuth attempt proof", () => {
  test("only a completed native attempt authenticates; discovery does not imply authentication", async () => {
    const f = fixture();
    expect((await f.setup.check()).auth).toBe("required");
    const login = f.setup.login();
    expect(f.setup.login()).toBe(login);
    expect((await login).auth).toBe("authenticated");
    expect(f.connect).toHaveBeenCalledWith(
      {
        integrationID: "openai",
        methodID: "chatgpt-token-sharing",
        location: { directory: "fixture-project" },
      },
      expect.any(Object),
    );
    expect(f.status).toHaveBeenCalledWith(
      {
        integrationID: "openai",
        attemptID: "con_fixture",
        location: { directory: "fixture-project" },
      },
      expect.any(Object),
    );
    expect(f.openUrl).toHaveBeenCalledWith(authorizationUrl);
    await f.setup.cancel();
    expect(f.release).toHaveBeenCalledTimes(1);
  });
  test.each(["failed", "expired"])(
    "%s attempts remain unverified, redact details and release",
    async (status) => {
      const f = fixture();
      f.status.mockResolvedValue({ data: { status, message: "private-secret private-path" } });
      const result = await f.setup.login();
      expect(result.auth).toBe("unknown");
      expect(JSON.stringify(result)).not.toMatch(/private-secret|private-path/);
      expect(f.cancel).toHaveBeenCalledTimes(1);
      expect(f.release).toHaveBeenCalledTimes(1);
    },
  );
  test("foreign destinations, callback hosts and unsupported methods never open a browser", async () => {
    for (const url of [
      authorizationUrl.replace("auth.openai.com", "evil.test"),
      authorizationUrl.replace("127.0.0.1", "evil.test"),
      authorizationUrl.replace("https://auth", "http://auth"),
      authorizationUrl.replace(
        "resource=https%3A%2F%2Fapi.openai.com%2Fv1",
        "resource=https%3A%2F%2Fevil.test",
      ),
    ]) {
      expect(checkedOpenCodeV2AuthorizationUrl(url)).toBeUndefined();
      const f = fixture();
      f.connect.mockResolvedValue({ data: { attemptID: "con_fixture", url, mode: "auto" } });
      expect((await f.setup.login()).auth).toBe("unknown");
      expect(f.openUrl).not.toHaveBeenCalled();
      expect(f.status).not.toHaveBeenCalled();
      expect(f.cancel).toHaveBeenCalledTimes(1);
    }
    const f = fixture();
    f.get.mockResolvedValue({
      data: { methods: [{ id: "foreign", type: "oauth", label: "Sign in with ChatGPT" }] },
    });
    expect((await f.setup.login()).auth).toBe("unknown");
    expect(f.connect).not.toHaveBeenCalled();
    expect(f.release).toHaveBeenCalledTimes(1);
  });
  test("code sign-in shows the device code and never opens a browser", async () => {
    const f = fixture();
    f.get.mockResolvedValue({
      data: {
        methods: [
          { id: "chatgpt-token-sharing", type: "oauth", label: "Sign in with ChatGPT" },
          { id: "chatgpt-headless", type: "oauth", label: "Codex device code (legacy)" },
        ],
      },
    });
    f.connect.mockResolvedValue({
      data: {
        attemptID: "con_fixture",
        url: "https://auth.openai.com/codex/device",
        mode: "auto",
        instructions: "Enter code: ABCD-12345",
      },
    });
    let finish!: (result: { data: { status: string } }) => void;
    f.status.mockImplementation(
      () =>
        new Promise((resolve) => {
          finish = resolve;
        }),
    );
    expect(await f.setup.check()).toMatchObject({ auth: "required", canLoginWithCode: true });
    const login = f.setup.login("code");
    await expect.poll(() => f.status.mock.calls.length, { timeout: 10_000 }).toBe(1);
    expect(await f.setup.check()).toMatchObject({
      verificationUrl: "https://auth.openai.com/codex/device",
      userCode: "ABCD-12345",
    });
    expect(f.connect.mock.calls[0]![0]).toMatchObject({ methodID: "chatgpt-headless" });
    finish({ data: { status: "complete" } });
    expect((await login).auth).toBe("authenticated");
    expect(f.openUrl).not.toHaveBeenCalled();
    await f.setup.cancel();
  });
  test("cancelled login rejects late completion and closes only its owned connection", async () => {
    const f = fixture();
    let finish!: (result: { data: { status: string } }) => void;
    f.status.mockImplementation(
      () =>
        new Promise((resolve) => {
          finish = resolve;
        }),
    );
    const login = f.setup.login();
    await expect.poll(() => f.status.mock.calls.length, { timeout: 10_000 }).toBe(1);
    await f.setup.cancel();
    finish({ data: { status: "complete" } });
    expect((await login).auth).toBe("unknown");
    expect(f.cancel).toHaveBeenCalledTimes(1);
    expect(f.release).toHaveBeenCalledTimes(1);
  });
  test("cancelled acquisition releases a late connection without discovery or login", async () => {
    const f = fixture();
    let finish!: (value: unknown) => void;
    f.acquire.mockImplementation(
      () =>
        new Promise((resolve) => {
          finish = resolve;
        }),
    );
    const check = f.setup.check();
    await expect.poll(() => f.acquire.mock.calls.length, { timeout: 10_000 }).toBe(1);
    await f.setup.cancel();
    finish({ client: { integration: { get: f.get } }, release: f.release });
    expect((await check).auth).toBe("unknown");
    expect(f.release).toHaveBeenCalledTimes(1);
    expect(f.get).not.toHaveBeenCalled();
  });
});
