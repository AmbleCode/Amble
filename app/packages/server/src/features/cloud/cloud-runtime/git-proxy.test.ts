import { describe, expect, it } from "vitest";
import { gitProxyBase, gitProxyEnvironment, startCloudGitProxy } from "./git-proxy.js";

const config = {
  computerId: "computer-a",
  endpoint: "https://control.example/v1/cloud-runtime/computer-a/heartbeat",
  token: "r".repeat(40),
  stateFile: "/tmp/unused.json",
};
const capability = `Bearer agp1_${"A".repeat(43)}`;
const quietLogger = { info() {}, warn() {} };

describe("cloud git proxy configuration", () => {
  it("redirects github.com to this computer's proxy with the capability header", () => {
    expect(gitProxyBase(config)).toBe(
      "https://control.example/v1/cloud-git/computer-a/github.com/",
    );
    expect(gitProxyEnvironment(config, capability, {})).toEqual({
      GIT_CONFIG_COUNT: "2",
      GIT_CONFIG_KEY_0: "url.https://control.example/v1/cloud-git/computer-a/github.com/.insteadOf",
      GIT_CONFIG_VALUE_0: "https://github.com/",
      GIT_CONFIG_KEY_1:
        "http.https://control.example/v1/cloud-git/computer-a/github.com/.extraHeader",
      GIT_CONFIG_VALUE_1: `Authorization: ${capability}`,
    });
  });

  it("appends after existing environment configuration", () => {
    const env = gitProxyEnvironment(config, capability, { GIT_CONFIG_COUNT: "1" });
    expect(env.GIT_CONFIG_COUNT).toBe("3");
    expect(env.GIT_CONFIG_KEY_1).toContain(".insteadOf");
    expect(env.GIT_CONFIG_KEY_0).toBeUndefined();
  });

  it("never configures anything but a capability", () => {
    expect(() => gitProxyEnvironment(config, `Bearer ${"r".repeat(40)}`, {})).toThrow();
    expect(() => gitProxyEnvironment(config, "Bearer ghs_realtoken", {})).toThrow();
  });

  it("asks with the runtime token and applies the answer to the environment", async () => {
    const env: NodeJS.ProcessEnv = {};
    let seen: { url: string; authorization: string | null } | undefined;
    await startCloudGitProxy({
      config,
      env,
      logger: quietLogger,
      fetcher: async (input, init) => {
        seen = {
          url: String(input),
          authorization: new Headers(init?.headers).get("authorization"),
        };
        return Response.json({ authorization: capability });
      },
    });
    expect(seen).toEqual({
      url: "https://control.example/v1/cloud-runtime/computer-a/git/credential",
      authorization: `Bearer ${config.token}`,
    });
    expect(env.GIT_CONFIG_VALUE_1).toBe(`Authorization: ${capability}`);
  });

  it("leaves github.com direct when the service offers no proxy", async () => {
    const env: NodeJS.ProcessEnv = {};
    await startCloudGitProxy({
      config,
      env,
      logger: quietLogger,
      fetcher: async () => new Response("", { status: 503 }),
    });
    expect(env.GIT_CONFIG_COUNT).toBeUndefined();
  });

  it("keeps retrying in the background after a failed first attempt", async () => {
    const env: NodeJS.ProcessEnv = {};
    let attempts = 0;
    let clock = 0;
    let release: () => void = () => {};
    const retried = new Promise<void>((resolve) => {
      release = resolve;
    });
    await startCloudGitProxy({
      config,
      env,
      logger: quietLogger,
      now: () => clock,
      wait: async (ms) => {
        clock += ms;
      },
      fetcher: async () => {
        attempts++;
        if (attempts < 3) return new Response("", { status: 500 });
        queueMicrotask(release);
        return Response.json({ authorization: capability });
      },
    });
    expect(env.GIT_CONFIG_COUNT).toBeUndefined();
    await retried;
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(attempts).toBe(3);
    expect(env.GIT_CONFIG_COUNT).toBe("2");
  });
});
