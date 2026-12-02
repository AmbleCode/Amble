import { afterEach, expect, test, vi } from "vitest";
import { WebConnections, type LaunchWebSetup, type WebSetupProcess } from "./web-connection.js";
import type { WebReleaseEnvironment } from "./web-release.js";
import { createExternalProcessEnv } from "../../../server/paseo-env.js";

afterEach(() => vi.useRealTimers());

test.runIf(process.platform === "win32")(
  "native login and link remove all ambient Windows token aliases",
  async () => {
    const h = harness();
    const ambient = {
      vercel_token: "ambient",
      VeRcEl_ToKeN: "other",
      netlify_auth_token: "ambient",
      railway_token: "ambient",
      RaIlWaY_ApI_ToKeN: "ambient",
      KEEP: "ordinary",
    };
    h.launch.mockImplementation(async (input) => {
      const child = createExternalProcessEnv(ambient, input.env);
      expect(child.KEEP).toBe("ordinary");
      expect(
        Object.keys(child).filter((key) =>
          /^(vercel_token|netlify_auth_token|railway(_api)?_token)$/i.test(key),
        ),
      ).toEqual([]);
      return h.process;
    });
    try {
      await h.connections.execute({ cwd: "/project", provider: "vercel", action: "login" });
      h.exit(0);
      await h.connections.execute({ cwd: "/project", provider: "vercel", action: "link" });
      expect(h.launch).toHaveBeenCalledTimes(2);
    } finally {
      h.connections.dispose();
    }
  },
);

function harness(auth = true) {
  let allowed = true;
  let exited: ((code: number | null) => void) | undefined;
  const process: WebSetupProcess = {
    terminalId: "provider-terminal",
    cancel: vi.fn(),
    onExit: (listener) => {
      exited = listener;
      return vi.fn();
    },
  };
  const launch = vi.fn<LaunchWebSetup>().mockResolvedValue(process);
  const env: WebReleaseEnvironment = {
    homeDir: "/host-home",
    join: (...parts) => parts.join("/"),
    readTextFile: (path) => (path.endsWith("web-vercel-token") ? "old-token" : null),
    exists: () => false,
    run: vi.fn(async () => ({ ok: auth, stdout: "owner", stderr: "" })),
  };
  const connections = new WebConnections(env, launch, () => allowed);
  return {
    connections,
    launch,
    process,
    env,
    revoke: () => {
      allowed = false;
      connections.revoke();
    },
    exit: (code: number) => exited?.(code),
  };
}

test("sign-in runs the provider's fixed command in the neutral host directory", async () => {
  const h = harness();
  const result = await h.connections.execute({
    cwd: "/project",
    provider: "vercel",
    action: "login",
  });
  expect(result).toMatchObject({ status: "running", terminalId: "provider-terminal" });
  expect(h.launch).toHaveBeenCalledWith(
    expect.objectContaining({
      cwd: "/host-home",
      projectCwd: "/project",
      command: "vercel",
      args: ["login"],
      env: expect.objectContaining({ VERCEL_TOKEN: undefined, RAILWAY_API_TOKEN: undefined }),
    }),
  );
  h.exit(0);
  expect(h.connections.state("/project", "vercel")).toMatchObject({
    status: "completed",
    terminalId: null,
  });
  h.connections.dispose();
});

test("project linking stays in its approved project and reuses the saved token when requested", async () => {
  const h = harness(false);
  await h.connections.execute({ cwd: "/project", provider: "vercel", action: "link" });
  expect(h.launch).toHaveBeenCalledWith(
    expect.objectContaining({
      cwd: "/project",
      command: "vercel",
      args: ["link"],
      env: expect.objectContaining({ VERCEL_TOKEN: "old-token" }),
    }),
  );
  h.connections.dispose();
});

test("repeated setup does not duplicate a terminal; another project cannot cancel it", async () => {
  const h = harness();
  const input = { cwd: "/project", provider: "vercel", action: "login" } as const;
  await h.connections.execute(input);
  await h.connections.execute(input);
  expect(h.launch).toHaveBeenCalledTimes(1);
  expect(h.connections.state("/other", "vercel")).toBeUndefined();
  await expect(
    h.connections.execute({ ...input, cwd: "/other", action: "cancel" }),
  ).rejects.toThrow(/another project/);
  expect(h.process.cancel).not.toHaveBeenCalled();
  await h.connections.execute({ ...input, action: "cancel" });
  expect(h.process.cancel).toHaveBeenCalledTimes(1);
});

test("revocation and disposal terminate pending setup", async () => {
  const h = harness();
  await h.connections.execute({ cwd: "/project", provider: "vercel", action: "login" });
  h.revoke();
  expect(h.process.cancel).toHaveBeenCalledOnce();
  await expect(
    h.connections.execute({ cwd: "/project", provider: "vercel", action: "login" }),
  ).rejects.toThrow(/access are required/);
  expect(h.connections.state("/project", "vercel")).toBeUndefined();
});

test("revocation during launch cancels the late process instead of returning a usable terminal", async () => {
  const h = harness();
  h.launch.mockImplementationOnce(async () => {
    h.revoke();
    return h.process;
  });
  await expect(
    h.connections.execute({ cwd: "/project", provider: "vercel", action: "login" }),
  ).rejects.toThrow(/access changed/);
  expect(h.process.cancel).toHaveBeenCalledOnce();
});

test("a wedged setup expires, and Replit never launches a guessed CLI", async () => {
  vi.useFakeTimers();
  const h = harness();
  await h.connections.execute({ cwd: "/project", provider: "vercel", action: "login" });
  await vi.advanceTimersByTimeAsync(5 * 60_000);
  expect(h.process.cancel).toHaveBeenCalledOnce();
  expect(h.connections.state("/project", "vercel")).toMatchObject({
    status: "failed",
    terminalId: null,
    diagnosticCode: "STORE_WEB_SETUP_TIMEOUT",
  });
  await expect(
    h.connections.execute({ cwd: "/project", provider: "replit", action: "login" }),
  ).rejects.toThrow(/Open Replit/);
  expect(h.launch).toHaveBeenCalledTimes(1);
  h.connections.dispose();
});
