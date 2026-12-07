// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import { describe, expect, it } from "vitest";

import { buildWorkspaceServiceEnv, normalizeServiceEnvName } from "./workspace-service-env.js";

describe("normalizeServiceEnvName", () => {
  it("normalizes punctuation and spaces to stable env names", () => {
    expect(normalizeServiceEnvName("app-server")).toBe("APP_SERVER");
    expect(normalizeServiceEnvName("app.server")).toBe("APP_SERVER");
    expect(normalizeServiceEnvName("app server")).toBe("APP_SERVER");
  });

  it("trims leading and trailing separators", () => {
    expect(normalizeServiceEnvName("  app server  ")).toBe("APP_SERVER");
  });
});

describe("buildWorkspaceServiceEnv", () => {
  it("uses loopback host binding when daemon listen host is loopback or absent", () => {
    expect(
      buildWorkspaceServiceEnv({
        scriptName: "daemon",
        daemonListenHost: null,
        peers: [{ scriptName: "daemon", port: 5173 }],
      }).HOST,
    ).toBe("127.0.0.1");

    expect(
      buildWorkspaceServiceEnv({
        scriptName: "daemon",
        daemonListenHost: "localhost",
        peers: [{ scriptName: "daemon", port: 5173 }],
      }).HOST,
    ).toBe("127.0.0.1");
  });

  it("uses network host binding when daemon listen host is non-loopback", () => {
    expect(
      buildWorkspaceServiceEnv({
        scriptName: "daemon",
        daemonListenHost: "100.64.0.20",
        peers: [{ scriptName: "daemon", port: 5173 }],
      }).HOST,
    ).toBe("0.0.0.0");
  });

  it("builds local self and peer service URLs using localhost ports", () => {
    expect(
      buildWorkspaceServiceEnv({
        scriptName: "web",
        daemonListenHost: null,
        peers: [
          { scriptName: "api", port: 4000 },
          { scriptName: "web", port: 5173 },
        ],
      }),
    ).toEqual({
      HOST: "127.0.0.1",
      AMBLE_PORT: "5173",
      LYRE_PORT: "5173",
      PASEO_PORT: "5173",
      AMBLE_URL: "http://localhost:5173",
      LYRE_URL: "http://localhost:5173",
      PASEO_URL: "http://localhost:5173",
      AMBLE_SERVICE_API_PORT: "4000",
      LYRE_SERVICE_API_PORT: "4000",
      PASEO_SERVICE_API_PORT: "4000",
      AMBLE_SERVICE_API_URL: "http://localhost:4000",
      LYRE_SERVICE_API_URL: "http://localhost:4000",
      PASEO_SERVICE_API_URL: "http://localhost:4000",
      AMBLE_SERVICE_WEB_PORT: "5173",
      LYRE_SERVICE_WEB_PORT: "5173",
      PASEO_SERVICE_WEB_PORT: "5173",
      AMBLE_SERVICE_WEB_URL: "http://localhost:5173",
      LYRE_SERVICE_WEB_URL: "http://localhost:5173",
      PASEO_SERVICE_WEB_URL: "http://localhost:5173",
    });
  });

  it("builds feature branch self and service URLs", () => {
    expect(
      buildWorkspaceServiceEnv({
        scriptName: "daemon",
        projectSlug: "paseo",
        branchName: "feature-x",
        daemonPort: 6767,
        daemonListenHost: null,
        peers: [{ scriptName: "daemon", port: 5173 }],
      }),
    ).toEqual({
      HOST: "127.0.0.1",
      AMBLE_PORT: "5173",
      LYRE_PORT: "5173",
      AMBLE_URL: "http://daemon--feature-x--paseo.localhost:6767",
      LYRE_URL: "http://daemon--feature-x--paseo.localhost:6767",
      AMBLE_SERVICE_DAEMON_PORT: "5173",
      LYRE_SERVICE_DAEMON_PORT: "5173",
      AMBLE_SERVICE_DAEMON_URL: "http://daemon--feature-x--paseo.localhost:6767",
      LYRE_SERVICE_DAEMON_URL: "http://daemon--feature-x--paseo.localhost:6767",
      PASEO_PORT: "5173",
      PASEO_URL: "http://daemon--feature-x--paseo.localhost:6767",
      PASEO_SERVICE_DAEMON_PORT: "5173",
      PASEO_SERVICE_DAEMON_URL: "http://daemon--feature-x--paseo.localhost:6767",
    });
  });

  it("omits PORT while keeping PASEO_PORT", () => {
    const env = buildWorkspaceServiceEnv({
      scriptName: "daemon",
      daemonListenHost: null,
      peers: [{ scriptName: "daemon", port: 5173 }],
    });

    expect(env.PASEO_PORT).toBe("5173");
    expect(env).not.toHaveProperty("PORT");
  });

  it("falls back to local URLs when the daemon port is absent", () => {
    expect(
      buildWorkspaceServiceEnv({
        scriptName: "daemon",
        projectSlug: "paseo",
        branchName: "main",
        daemonPort: null,
        daemonListenHost: null,
        peers: [{ scriptName: "daemon", port: 5173 }],
      }),
    ).toEqual({
      HOST: "127.0.0.1",
      AMBLE_PORT: "5173",
      LYRE_PORT: "5173",
      PASEO_PORT: "5173",
      AMBLE_URL: "http://localhost:5173",
      LYRE_URL: "http://localhost:5173",
      PASEO_URL: "http://localhost:5173",
      AMBLE_SERVICE_DAEMON_PORT: "5173",
      LYRE_SERVICE_DAEMON_PORT: "5173",
      PASEO_SERVICE_DAEMON_PORT: "5173",
      AMBLE_SERVICE_DAEMON_URL: "http://localhost:5173",
      LYRE_SERVICE_DAEMON_URL: "http://localhost:5173",
      PASEO_SERVICE_DAEMON_URL: "http://localhost:5173",
    });
  });

  it("adds peer service ports and URLs", () => {
    expect(
      buildWorkspaceServiceEnv({
        scriptName: "web",
        projectSlug: "paseo",
        branchName: "feature-x",
        daemonPort: 6767,
        daemonListenHost: null,
        peers: [
          { scriptName: "api", port: 4000 },
          { scriptName: "web", port: 5173 },
        ],
      }),
    ).toEqual({
      HOST: "127.0.0.1",
      AMBLE_PORT: "5173",
      LYRE_PORT: "5173",
      AMBLE_URL: "http://web--feature-x--paseo.localhost:6767",
      LYRE_URL: "http://web--feature-x--paseo.localhost:6767",
      AMBLE_SERVICE_API_PORT: "4000",
      LYRE_SERVICE_API_PORT: "4000",
      AMBLE_SERVICE_API_URL: "http://api--feature-x--paseo.localhost:6767",
      LYRE_SERVICE_API_URL: "http://api--feature-x--paseo.localhost:6767",
      AMBLE_SERVICE_WEB_PORT: "5173",
      LYRE_SERVICE_WEB_PORT: "5173",
      AMBLE_SERVICE_WEB_URL: "http://web--feature-x--paseo.localhost:6767",
      LYRE_SERVICE_WEB_URL: "http://web--feature-x--paseo.localhost:6767",
      PASEO_PORT: "5173",
      PASEO_URL: "http://web--feature-x--paseo.localhost:6767",
      PASEO_SERVICE_API_PORT: "4000",
      PASEO_SERVICE_API_URL: "http://api--feature-x--paseo.localhost:6767",
      PASEO_SERVICE_WEB_PORT: "5173",
      PASEO_SERVICE_WEB_URL: "http://web--feature-x--paseo.localhost:6767",
    });
  });

  it("keeps service environment URLs local when a public base URL is configured", () => {
    expect(
      buildWorkspaceServiceEnv({
        scriptName: "web",
        projectSlug: "paseo",
        branchName: "feature-x",
        daemonPort: 6767,
        daemonListenHost: null,
        serviceProxyPublicBaseUrl: "https://services.example.com",
        peers: [
          { scriptName: "api", port: 4000 },
          { scriptName: "web", port: 5173 },
        ],
      }),
    ).toMatchObject({
      PASEO_URL: "http://web--feature-x--paseo.localhost:6767",
      PASEO_SERVICE_API_URL: "http://api--feature-x--paseo.localhost:6767",
      PASEO_SERVICE_WEB_URL: "http://web--feature-x--paseo.localhost:6767",
    });
  });

  it("throws when normalized peer env names collide", () => {
    expect(() =>
      buildWorkspaceServiceEnv({
        scriptName: "app-server",
        daemonListenHost: null,
        peers: [
          { scriptName: "app-server", port: 5173 },
          { scriptName: "app.server", port: 4000 },
        ],
      }),
    ).toThrow("Service env name collision for APP_SERVER: app-server, app.server");
  });
});
