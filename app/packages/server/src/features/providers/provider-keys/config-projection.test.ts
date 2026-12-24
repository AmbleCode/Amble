import { describe, expect, it } from "vitest";
import { publicDaemonConfig } from "./config-projection.js";

describe("publicDaemonConfig", () => {
  it("keeps storage locations visible and removes secret-bearing provider params", () => {
    const config = {
      providers: {
        custom: {
          env: { XDG_DATA_HOME: "/data", OPENCODE_DB: "/db", OPENCODE_API_KEY: "k" },
          params: {
            apiKey: "k",
            ambleDirectKey: true,
            ambleDirectKeyProvider: "codex",
            maxTokens: 200,
            gateway: { clientSecret: "s", region: "eu" },
            Authorization: "Bearer a",
            headers: { "x-any": "h" },
            mirrors: [{ password: "p" }],
            regions: ["eu", "us"],
            signed: "https://host.test/v1?sig=q",
            plain: "https://host.test/v1",
          },
        },
      },
    } as never;
    const shown = publicDaemonConfig(config).providers.custom as unknown as {
      env: unknown;
      params: unknown;
    };
    expect(shown.env).toEqual({ XDG_DATA_HOME: "/data", OPENCODE_DB: "/db" });
    expect(shown.params).toEqual({
      ambleDirectKey: true,
      ambleDirectKeyProvider: "codex",
      maxTokens: 200,
      gateway: { region: "eu" },
      regions: ["eu", "us"],
      plain: "https://host.test/v1",
    });
  });

  it("gives relay credentials and launch arguments only to a managing session", () => {
    const config = {
      providers: {},
      remoteDesktop: {
        iceServers: [{ urls: "turn:relay.test", username: "u", credential: "c" }],
        streamApps: [{ id: "a", projectLaunch: { target: "file", arguments: ["{file}"] } }],
      },
    } as never;
    expect(publicDaemonConfig(config).remoteDesktop).toEqual({
      iceServers: [{ urls: "turn:relay.test" }],
      streamApps: [{ id: "a" }],
    });
    expect(publicDaemonConfig(config, true).remoteDesktop).toEqual(
      (config as { remoteDesktop: unknown }).remoteDesktop,
    );
  });

  it("redacts provider secrets without mutating host configuration", () => {
    const config = {
      providers: {
        custom: {
          label: "Custom",
          env: {
            OPENAI_API_KEY: "private-key",
            ANTHROPIC_AUTH_TOKEN: "private-token",
            AMBLE_LOCAL_MODEL_API_KEY: "local-key",
            OPENCODE_CONFIG_CONTENT: "private-inline-config",
            OPENAI_BASE_URL: "https://example.test/v1",
          },
        },
      },
    } as never;
    const projected = publicDaemonConfig(config);
    expect(projected.providers.custom.env).toEqual({
      OPENAI_BASE_URL: "https://example.test/v1",
    });
    expect(config.providers.custom.env.OPENAI_API_KEY).toBe("private-key");
    expect(JSON.stringify(projected)).not.toContain("private-inline-config");
  });
});
