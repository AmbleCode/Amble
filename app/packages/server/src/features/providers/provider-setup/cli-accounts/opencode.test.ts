import { describe, expect, test, vi } from "vitest";
import path from "node:path";
import { tmpdir } from "node:os";
import { openCodeAccountEnv } from "../../../../server/agent/providers/opencode/index.js";
import {
  OpenCodeNativeAccountSetup,
  OpenCodeNativeOAuthSetup,
  parseOpenCodeNativeAuthList,
} from "./opencode.js";
import type { OpencodeClient } from "@opencode-ai/sdk/v2/client";

const credentials = (rows: string, count = 1) =>
  `\n┌ Credentials private-path\n${rows}\n└ ${count} credentials\n┌ Environment\n│ ● OpenAI OPENAI_API_KEY\n└ 1 environment variable\n`;
const launch = {
  command: "fixture-opencode",
  args: ["--fixture"],
  cwd: tmpdir(),
  env: openCodeAccountEnv(path.join(tmpdir(), "amble-fixture-opencode-home"), "openai"),
  service: "openai",
};

describe("OpenCode native setup", () => {
  test("never treats API keys, environment rows, counts or another issuer as native OAuth", () => {
    expect(parseOpenCodeNativeAuthList(credentials("│ ● OpenAI oauth"), "openai")).toBe("oauth");
    expect(
      parseOpenCodeNativeAuthList(credentials("│ ● \x1b[90mOpenAI oauth\x1b[0m"), "openai"),
    ).toBe("oauth");
    for (const rows of ["│ ● OpenAI api", "│ ● Anthropic oauth", "", "│ ● OpenAI OPENAI_API_KEY"])
      expect(parseOpenCodeNativeAuthList(credentials(rows), "openai")).toBe("required");
    expect(parseOpenCodeNativeAuthList("0", "openai")).toBe("unknown");
    expect(parseOpenCodeNativeAuthList("│ ● OpenAI oauth", "openai")).toBe("unknown");
    expect(parseOpenCodeNativeAuthList(credentials("│ ● OpenAI oauth"), "unreviewed-service")).toBe(
      "unknown",
    );
  });
  test("stored OAuth remains unverified; bounded native status has no model inference", async () => {
    const run = vi
      .fn()
      .mockResolvedValue({ stdout: credentials("│ ● OpenAI oauth"), stderr: "fixture-secret" });
    const helper = new OpenCodeNativeAccountSetup({ run });
    const status = await helper.execute(launch, "check");
    expect(status.auth).toBe("unknown");
    expect(status.storedOAuth).toBe(true);
    expect(status.canLogin).toBe(false);
    expect(status.diagnosticCode).toBe("OPENCODE_ACCOUNT_AUTH_UNVERIFIED");
    expect(run).toHaveBeenCalledWith(
      "fixture-opencode",
      ["--fixture", "auth", "list"],
      expect.objectContaining({
        timeout: 10000,
        maxBuffer: 16384,
        cwd: launch.cwd,
        baseEnv: expect.objectContaining({ XDG_DATA_HOME: launch.env.XDG_DATA_HOME }),
      }),
    );
    expect(JSON.stringify(status)).not.toContain("private-path");
    expect(JSON.stringify(status)).not.toContain("fixture-secret");
  });
  test("host-terminal login pins issuer/method, deduplicates and cancels its owner", async () => {
    const cancel = vi.fn().mockResolvedValue(undefined);
    const startLogin = vi.fn().mockResolvedValue({ cancel });
    const run = vi.fn().mockResolvedValue({ stdout: credentials("", 0), stderr: "" });
    const helper = new OpenCodeNativeAccountSetup({ run, startLogin });
    try {
      expect((await helper.execute(launch, "login")).login).toBe("running");
      await helper.execute(launch, "login");
      expect(startLogin).toHaveBeenCalledTimes(1);
      expect(startLogin.mock.calls[0]![0].args).toEqual([
        "--fixture",
        "auth",
        "login",
        "--provider",
        "openai",
        "--method",
        "ChatGPT Pro/Plus (browser)",
      ]);
      expect(startLogin.mock.calls[0]![0].env.OPENCODE_AUTH_CONTENT).toBe("");
    } finally {
      await helper.dispose();
    }
    expect(cancel).toHaveBeenCalledTimes(1);
  });
  test("cancel during status blocks late login; failed native output stays redacted", async () => {
    let resolve!: (value: { stdout: string; stderr: string }) => void;
    const startLogin = vi.fn();
    const helper = new OpenCodeNativeAccountSetup({
      run: vi.fn(
        () =>
          new Promise((done) => {
            resolve = done;
          }),
      ),
      startLogin,
    });
    const pending = helper.execute(launch, "login");
    await helper.cancel();
    resolve({ stdout: credentials("", 0), stderr: "" });
    await expect(pending).rejects.toThrow("PROVIDER_SETUP_CLOSED");
    expect(startLogin).not.toHaveBeenCalled();
    const failed = new OpenCodeNativeAccountSetup({
      run: vi.fn().mockRejectedValue(new Error("private-path fixture-secret")),
    });
    const status = await failed.execute(launch, "check");
    expect(status.auth).toBe("unknown");
    expect(JSON.stringify(status)).not.toMatch(/private-path|fixture-secret/);
  });
  test("discovery omits an empty service and unsupported services never start a native command", async () => {
    const run = vi.fn();
    const helper = new OpenCodeNativeAccountSetup({ run });
    const state = await helper.execute({ ...launch, service: "" }, "check");
    expect(state.accountService).toBeUndefined();
    expect(state.accountServices).toEqual([{ id: "openai", label: "OpenAI (ChatGPT)" }]);
    expect(run).not.toHaveBeenCalled();
  });
});

function oauthFixture() {
  const methods = vi.fn().mockResolvedValue({
    data: {
      openai: [
        { type: "api", label: "Manually enter API Key" },
        { type: "oauth", label: "ChatGPT Pro/Plus (browser)" },
      ],
    },
  });
  const authorize = vi.fn().mockResolvedValue({
    data: {
      method: "auto",
      url: "https://auth.openai.com/oauth/authorize?client_id=app_EMoamEEZ73f0CkXaXp7hrann&redirect_uri=http%3A%2F%2Flocalhost%3A1455%2Fauth%2Fcallback",
      instructions: "fixture private-path",
    },
  });
  const callback = vi.fn().mockResolvedValue({ data: true, response: { status: 200 } });
  const release = vi.fn().mockResolvedValue(undefined);
  const openUrl = vi.fn().mockResolvedValue(undefined);
  const connect = vi.fn().mockResolvedValue({
    client: { provider: { auth: methods, oauth: { authorize, callback } } } as unknown as Pick<
      OpencodeClient,
      "provider"
    >,
    release,
  });
  const setup = new OpenCodeNativeOAuthSetup({
    connect,
    service: "openai",
    cwd: "fixture-project",
    openUrl,
  });
  return { setup, methods, authorize, callback, release, openUrl, connect };
}

describe("OpenCode native OAuth proof", () => {
  test("only native successful callback verifies the selected issuer, without credentials or inference", async () => {
    const f = oauthFixture();
    expect((await f.setup.check()).auth).toBe("required");
    const login = f.setup.login();
    expect(f.setup.login()).toBe(login);
    expect((await login).auth).toBe("authenticated");
    expect((await f.setup.check()).auth).toBe("authenticated");
    expect(f.authorize).toHaveBeenCalledWith(
      { providerID: "openai", directory: "fixture-project", method: 1 },
      expect.any(Object),
    );
    expect(f.callback).toHaveBeenCalledTimes(1);
    expect(f.openUrl).toHaveBeenCalledTimes(1);
    await f.setup.cancel();
    expect(f.release).toHaveBeenCalledTimes(1);
  });
  test("bad callback, wrong method and foreign browser destinations remain unverified", async () => {
    for (const response of [
      { data: false, response: { status: 200 } },
      { error: { message: "private-path fixture-secret" }, response: { status: 400 } },
      { data: true, response: { status: 500 } },
    ]) {
      const f = oauthFixture();
      f.callback.mockResolvedValue(response);
      const status = await f.setup.login();
      expect(status.auth).toBe("unknown");
      expect(JSON.stringify(status)).not.toMatch(/private-path|fixture-secret/);
      await f.setup.cancel();
    }
    for (const url of [
      "https://evil.test/oauth/authorize",
      "https://auth.openai.com/oauth/authorize",
      "http://auth.openai.com/oauth/authorize",
      "https://user:password@auth.openai.com/oauth/authorize",
    ]) {
      const f = oauthFixture();
      f.authorize.mockResolvedValue({ data: { method: "auto", url } });
      expect((await f.setup.login()).auth).toBe("unknown");
      expect(f.openUrl).not.toHaveBeenCalled();
      expect(f.callback).not.toHaveBeenCalled();
      await f.setup.cancel();
    }
    const f = oauthFixture();
    f.methods.mockResolvedValue({
      data: { openai: [{ type: "api", label: "ChatGPT Pro/Plus (browser)" }] },
    });
    expect((await f.setup.check()).auth).toBe("unknown");
    await f.setup.cancel();
  });
  test("cancellation rejects late callback proof and releases only its dedicated server", async () => {
    const f = oauthFixture();
    let finish!: (result: unknown) => void;
    f.callback.mockImplementation(
      () =>
        new Promise((done) => {
          finish = done;
        }),
    );
    const login = f.setup.login();
    await vi.waitFor(() => expect(f.openUrl).toHaveBeenCalledTimes(1));
    await f.setup.cancel();
    finish({ data: true, response: { status: 200 } });
    expect((await login).auth).toBe("unknown");
    expect(f.release).toHaveBeenCalledTimes(1);
    expect((await f.setup.check()).auth).toBe("unknown");
  });
  test("a failed callback can retry in a fresh native generation", async () => {
    const f = oauthFixture();
    f.callback.mockResolvedValueOnce({ data: false, response: { status: 200 } });
    expect((await f.setup.login()).auth).toBe("unknown");
    expect(f.release).toHaveBeenCalledTimes(1);
    expect((await f.setup.login()).auth).toBe("authenticated");
    expect(f.connect).toHaveBeenCalledTimes(2);
    await f.setup.cancel();
    expect(f.release).toHaveBeenCalledTimes(2);
  });
  test("code sign-in shows the headless method's one-time code and opens no browser", async () => {
    const f = oauthFixture();
    f.methods.mockResolvedValue({
      data: {
        openai: [
          { type: "oauth", label: "ChatGPT Pro/Plus (browser)" },
          { type: "oauth", label: "ChatGPT Pro/Plus (headless)" },
        ],
      },
    });
    f.authorize.mockResolvedValue({
      data: {
        method: "auto",
        url: "https://auth.openai.com/codex/device",
        instructions: "Enter code: ABCD-12345",
      },
    });
    let finish!: (value: unknown) => void;
    f.callback.mockReturnValue(new Promise((resolve) => (finish = resolve)));
    expect(await f.setup.check()).toMatchObject({ auth: "required", canLoginWithCode: true });
    const login = f.setup.login("code");
    await vi.waitFor(() => expect(f.callback).toHaveBeenCalled());
    expect(await f.setup.check()).toMatchObject({
      verificationUrl: "https://auth.openai.com/codex/device",
      userCode: "ABCD-12345",
    });
    expect(f.authorize).toHaveBeenCalledWith(
      expect.objectContaining({ method: 1 }),
      expect.any(Object),
    );
    expect(f.openUrl).not.toHaveBeenCalled();
    finish({ data: true, response: { status: 200 } });
    const done = await login;
    expect(done.auth).toBe("authenticated");
    expect(done.userCode).toBeUndefined();
    await f.setup.cancel();
  });
  test("base service discovery starts no server and omits accountService", async () => {
    const connect = vi.fn();
    const setup = new OpenCodeNativeOAuthSetup({ connect, cwd: "fixture-project" });
    const status = await setup.check();
    expect(status.accountService).toBeUndefined();
    expect(status.auth).toBe("unknown");
    expect(connect).not.toHaveBeenCalled();
    await setup.cancel();
  });
});
