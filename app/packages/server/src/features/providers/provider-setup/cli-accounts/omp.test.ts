import { describe, expect, test, vi } from "vitest";
import { createOmpCliAccountSetup } from "./omp.js";
import { FakeOmp } from "../../../../server/agent/providers/omp/test-utils/fake-omp.js";
import type {
  OmpRuntime,
  OmpRuntimeSession,
} from "../../../../server/agent/providers/omp/index.js";

function fixture(service: string | undefined = "openai-codex") {
  const fake = new FakeOmp();
  const rows = [
    { id: "openai-codex", name: "Native service", available: true, authenticated: false },
    { id: "anthropic", name: "Other service", available: true, authenticated: true },
  ];
  const getLoginProviders = vi.fn(async () => rows);
  const login = vi.fn(async (_service: string) => {
    rows[0]!.authenticated = true;
  });
  const startSession = vi.fn(async (input: Parameters<OmpRuntime["startSession"]>[0]) => {
    const session = await fake.startSession(input);
    return Object.assign(session, { getLoginProviders, login }) satisfies OmpRuntimeSession;
  });
  const openUrl = vi.fn();
  const setup = createOmpCliAccountSetup({
    runtime: { startSession },
    env: { PI_CODING_AGENT_DIR: "isolated-fixture" },
    service,
    openUrl,
  });
  return { setup, fake, rows, login, getLoginProviders, startSession, openUrl };
}

describe("OMP native account setup", () => {
  test("checks the selected native service and uses the original configured runtime without inference", async () => {
    const f = fixture();
    try {
      expect(await f.setup.check()).toMatchObject({
        auth: "required",
        accountService: "openai-codex",
      });
      expect(f.startSession).toHaveBeenCalledWith(
        expect.objectContaining({
          noSession: true,
          protocolMode: "rpc-ui",
          env: { PI_CODING_AGENT_DIR: "isolated-fixture" },
        }),
      );
      expect(f.fake.latestSession().prompts).toEqual([]);
      expect(await f.setup.login()).toMatchObject({
        auth: "authenticated",
        accountService: "openai-codex",
      });
      expect(f.login).toHaveBeenCalledWith("openai-codex");
    } finally {
      await f.setup.cancel();
    }
  });
  test("base discovery is unknown and omits accountService", async () => {
    const f = fixture(undefined);
    // Explicitly override the fixture's default parameter for discovery.
    const setup = createOmpCliAccountSetup({ runtime: { startSession: f.startSession }, env: {} });
    try {
      const result = await setup.check();
      expect(result.auth).toBe("unknown");
      expect(result.accountServices?.length).toBeGreaterThan(0);
      expect(result).not.toHaveProperty("accountService");
    } finally {
      await setup.cancel();
      await f.setup.cancel();
    }
  });
  test("unknown, duplicate, unavailable and unsupported providers fail closed", async () => {
    for (const variation of ["missing", "duplicate", "unavailable", "rpc", "prototype"]) {
      const f = fixture();
      if (variation === "prototype") f.rows[0]!.id = "constructor";
      if (variation === "missing") f.rows[0]!.id = "fixture-unknown";
      if (variation === "duplicate") f.rows.push({ ...f.rows[0]! });
      if (variation === "unavailable") f.rows[0]!.available = false;
      if (variation === "rpc")
        f.getLoginProviders.mockRejectedValue(new Error("native path fixture-secret"));
      try {
        const state = await f.setup.check();
        expect(state.auth).toBe("unknown");
        expect(state.diagnosticCode).toBe("OMP_ACCOUNT_AUTH_UNSUPPORTED");
        expect(JSON.stringify(state)).not.toContain("fixture-secret");
        expect(state.accountServices?.some((row) => row.id === "constructor")).not.toBe(true);
      } finally {
        await f.setup.cancel();
      }
    }
  });
  test("deduplicates native login and polls cached state while native RPC is occupied", async () => {
    const f = fixture();
    let finish: () => void = () => {};
    f.login.mockImplementation(async () => {
      await new Promise<void>((resolve) => {
        finish = resolve;
      });
      f.rows[0]!.authenticated = true;
    });
    try {
      const first = f.setup.login();
      const second = f.setup.login();
      await vi.waitFor(() => expect(f.login).toHaveBeenCalledOnce());
      expect(await f.setup.check()).toMatchObject({ auth: "required" });
      expect(f.getLoginProviders).toHaveBeenCalledOnce();
      finish();
      expect(await first).toMatchObject({ auth: "authenticated" });
      expect(await second).toMatchObject({ auth: "authenticated" });
    } finally {
      finish();
      await f.setup.cancel();
    }
  });
  test("browser URLs are allowlisted; manual prompt and native stderr remain private", async () => {
    const f = fixture();
    f.login.mockImplementation(async () => {
      f.fake.latestSession().emit({
        type: "extension_ui_request",
        id: "url",
        method: "open_url",
        url: "https://fixture.invalid/secret",
      });
      throw new Error("native stderr C:/private/home fixture-secret");
    });
    const result = await f.setup.login();
    expect(result).toMatchObject({ auth: "unknown", diagnosticCode: "OMP_ACCOUNT_LOGIN_FAILED" });
    expect(f.openUrl).not.toHaveBeenCalled();
    expect(JSON.stringify(result)).not.toContain("private");
    expect(JSON.stringify(result)).not.toContain("fixture-secret");
    await f.setup.cancel();
  });
  test("device flow exposes only the exact native verification URL and bounded user code during login", async () => {
    const f = fixture();
    f.rows.push({
      id: "openai-codex-device",
      name: "Native device flow",
      available: true,
      authenticated: false,
    });
    let finish: () => void = () => {};
    f.login.mockImplementation(async () => {
      f.fake.latestSession().emit({
        type: "extension_ui_request",
        id: "device",
        method: "open_url",
        url: "https://auth.openai.com/codex/device",
        instructions: "Enter code: ABCD-1234",
      });
      await new Promise<void>((resolve) => {
        finish = resolve;
      });
      f.rows[0]!.authenticated = true;
    });
    try {
      const work = f.setup.login();
      await vi.waitFor(() =>
        expect(f.openUrl).toHaveBeenCalledWith("https://auth.openai.com/codex/device"),
      );
      expect(f.login).toHaveBeenCalledWith("openai-codex-device");
      expect(await f.setup.check()).toMatchObject({
        auth: "required",
        verificationUrl: "https://auth.openai.com/codex/device",
        userCode: "ABCD-1234",
      });
      finish();
      const ready = await work;
      expect(ready.auth).toBe("authenticated");
      expect(ready).not.toHaveProperty("userCode");
      expect(ready).not.toHaveProperty("verificationUrl");
    } finally {
      finish();
      await f.setup.cancel();
    }
  });
  test("rejects wrong native URL paths and injected device-code instructions", async () => {
    for (const [url, instructions] of [
      ["https://auth.openai.com/other", "Enter code: ABCD-1234"],
      ["https://auth.openai.com/codex/device", "Enter code: secret /private/path"],
      ["https://auth.openai.com/codex/device?token=secret", "Enter code: ABCD-1234"],
      ["https://auth.openai.com.evil.invalid/codex/device", "Enter code: ABCD-1234"],
      ["https://secret@auth.openai.com/codex/device", "Enter code: ABCD-1234"],
      ["https://auth.openai.com:8443/codex/device", "Enter code: ABCD-1234"],
      ["https://auth.openai.com/codex/device#secret", "Enter code: ABCD-1234"],
      ["https://auth.openai.com/codex/device", "Enter code: " + "A".repeat(33)],
    ]) {
      const f = fixture();
      f.rows.push({
        id: "openai-codex-device",
        name: "Native device flow",
        available: true,
        authenticated: false,
      });
      f.login.mockImplementation(async () => {
        f.fake.latestSession().emit({
          type: "extension_ui_request",
          id: "device",
          method: "open_url",
          url,
          instructions,
        });
      });
      const state = await f.setup.login();
      expect(state.auth).toBe("unknown");
      expect(f.openUrl).not.toHaveBeenCalled();
      expect(JSON.stringify(state)).not.toContain("secret");
      await f.setup.cancel();
    }
  });
  test("browser fallback uses the native Codex OAuth callback flow when device login is unavailable", async () => {
    const f = fixture();
    f.login.mockImplementation(async () => {
      f.fake.latestSession().emit({
        type: "extension_ui_request",
        id: "browser",
        method: "open_url",
        url: "https://auth.openai.com/oauth/authorize?state=fixture",
      });
      f.rows[0]!.authenticated = true;
    });
    try {
      expect((await f.setup.login()).auth).toBe("authenticated");
      expect(f.login).toHaveBeenCalledWith("openai-codex");
      await vi.waitFor(() =>
        expect(f.openUrl).toHaveBeenCalledWith(
          "https://auth.openai.com/oauth/authorize?state=fixture",
        ),
      );
    } finally {
      await f.setup.cancel();
    }
  });
  test.each(["openai-codex", "anthropic"])(
    "%s browser sign-in waits for the callback instead of failing on the paste box",
    async (service) => {
      const f = fixture(service);
      f.rows[1]!.authenticated = false;
      if (service === "openai-codex")
        f.rows.push({
          id: "openai-codex-device",
          name: "Native device flow",
          available: true,
          authenticated: false,
        });
      const url =
        service === "anthropic"
          ? "https://claude.ai/oauth/authorize?state=fixture"
          : "https://auth.openai.com/oauth/authorize?state=fixture";
      const selected = f.rows.find((row) => row.id === service)!;
      let finish: () => void = () => {};
      const callback = new Promise<void>((resolve) => {
        finish = resolve;
      });
      f.login.mockImplementation(async () => {
        const session = f.fake.latestSession();
        session.emit({ type: "extension_ui_request", id: "url", method: "open_url", url });
        session.emit({
          type: "extension_ui_request",
          id: "paste",
          method: "input",
          title: "Paste the authorization code (or full redirect URL):",
        });
        await callback;
        selected.authenticated = true;
      });
      try {
        const work = f.setup.login("browser");
        await vi.waitFor(() => expect(f.openUrl).toHaveBeenCalledWith(url));
        finish();
        expect((await work).auth).toBe("authenticated");
        expect(f.login).toHaveBeenCalledWith(service);
      } finally {
        finish();
        await f.setup.cancel();
      }
    },
  );
  test("cancel before/during startup cannot open a browser or retain a process", async () => {
    const f = fixture();
    await f.setup.cancel();
    expect((await f.setup.check()).auth).toBe("unknown");
    expect(f.startSession).not.toHaveBeenCalled();
    const second = fixture();
    let release: (session: OmpRuntimeSession) => void = () => {};
    const pending = new Promise<OmpRuntimeSession>((resolve) => {
      release = resolve;
    });
    const setup = createOmpCliAccountSetup({
      runtime: { startSession: () => pending },
      env: {},
      service: "openai-codex",
      openUrl: second.openUrl,
    });
    const check = setup.check();
    const cancel = setup.cancel();
    const native = await second.fake.startSession({ cwd: process.cwd() });
    const close = vi.spyOn(native, "close");
    release(native);
    await cancel;
    expect((await check).auth).toBe("unknown");
    expect(close).toHaveBeenCalled();
    expect(second.openUrl).not.toHaveBeenCalled();
  });
});
