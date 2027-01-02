import { describe, expect, it, test } from "vitest";
import {
  applyProductEnvAliases,
  assignAmbleEnv,
  ambleEnvPair,
  earlierEnvNameWarnings,
  readAmbleEnv,
} from "./amble-env.js";

describe("readAmbleEnv", () => {
  test("prefers the AMBLE_ name", () => {
    expect(
      readAmbleEnv(
        { AMBLE_LISTEN: "127.0.0.1:0", LYRE_LISTEN: "127.0.0.1:1", PASEO_LISTEN: "127.0.0.1:2" },
        "LISTEN",
      ),
    ).toBe("127.0.0.1:0");
  });

  test("falls back to the LYRE_ name", () => {
    expect(
      readAmbleEnv({ LYRE_LISTEN: "127.0.0.1:1", PASEO_LISTEN: "127.0.0.1:2" }, "LISTEN"),
    ).toBe("127.0.0.1:1");
  });

  test("falls back to the legacy PASEO_ name", () => {
    expect(readAmbleEnv({ PASEO_LISTEN: "127.0.0.1:2" }, "LISTEN")).toBe("127.0.0.1:2");
  });

  test("returns undefined when no name is set", () => {
    expect(readAmbleEnv({}, "LISTEN")).toBeUndefined();
  });
});

describe("ambleEnvPair", () => {
  test("sets every name for user processes", () => {
    expect(ambleEnvPair("URL", "http://service.test")).toEqual({
      AMBLE_URL: "http://service.test",
      LYRE_URL: "http://service.test",
      PASEO_URL: "http://service.test",
    });
  });

  test("assigns dynamic service names", () => {
    const env: Record<string, string> = {};
    assignAmbleEnv(env, "SERVICE_API_PORT", "4000");
    expect(env).toEqual({
      AMBLE_SERVICE_API_PORT: "4000",
      LYRE_SERVICE_API_PORT: "4000",
      PASEO_SERVICE_API_PORT: "4000",
    });
  });
});

describe("applyProductEnvAliases", () => {
  test("maps AMBLE_ then LYRE_ names onto the PASEO_ names core code reads", () => {
    const env: NodeJS.ProcessEnv = {
      AMBLE_LISTEN: "127.0.0.1:0",
      LYRE_LISTEN: "127.0.0.1:1",
      PASEO_LISTEN: "127.0.0.1:2",
      LYRE_PORT_UNLISTED: "9",
      LYRE_HOST: "example.test",
    };
    applyProductEnvAliases(env);
    expect(env.PASEO_LISTEN).toBe("127.0.0.1:0");
    expect(env.PASEO_HOST).toBe("example.test");
    // Only listed daemon settings are mapped, and an unset name is never created.
    expect(env.PASEO_PORT_UNLISTED).toBeUndefined();
    expect(env.PASEO_HOME).toBeUndefined();
  });

  test("leaves an explicit PASEO_ setting alone when no Amble name is set", () => {
    const env: NodeJS.ProcessEnv = { PASEO_HOME: "/custom" };
    applyProductEnvAliases(env);
    expect(env).toEqual({ PASEO_HOME: "/custom" });
  });

  test("maps operator switches that older builds only read under PASEO_", () => {
    const env: NodeJS.ProcessEnv = {
      AMBLE_PLUGIN_REGISTRY: "https://registry.example.test",
      LYRE_SUPERVISED: "0",
    };
    applyProductEnvAliases(env);
    expect(env.PASEO_PLUGIN_REGISTRY).toBe("https://registry.example.test");
    expect(env.PASEO_SUPERVISED).toBe("0");
  });

  test("lets an AMBLE_ name drive settings that Amble-only code reads as LYRE_", () => {
    const env: NodeJS.ProcessEnv = {
      AMBLE_CLOUD_RUNTIME_URL: "https://cloud.example.test",
      AMBLE_OPENCODE_ACCOUNT_HOME: "/amble/account",
      LYRE_OPENCODE_ACCOUNT_HOME: "/lyre/account",
      LYRE_CLOUD_COMPUTER_ID: "computer-1",
    };
    applyProductEnvAliases(env);
    expect(env.LYRE_CLOUD_RUNTIME_URL).toBe("https://cloud.example.test");
    // AMBLE_ wins over LYRE_; a LYRE_-only script keeps working untouched.
    expect(env.LYRE_OPENCODE_ACCOUNT_HOME).toBe("/amble/account");
    expect(env.LYRE_CLOUD_COMPUTER_ID).toBe("computer-1");
    expect(env.AMBLE_CLOUD_COMPUTER_ID).toBeUndefined();
  });
});

it("warns about settings set only under an earlier name, without their values", () => {
  expect(
    earlierEnvNameWarnings({
      PASEO_PASSWORD: "secret",
      LYRE_LISTEN: "1.2.3.4:1",
      AMBLE_HOME: "/a",
      PASEO_HOME: "/a",
      PASEO_DESKTOP_MANAGED: "1",
    }),
  ).toEqual([
    "LYRE_LISTEN is an earlier name and will stop working. Set AMBLE_LISTEN instead.",
    "PASEO_PASSWORD is an earlier name and will stop working. Set AMBLE_PASSWORD instead.",
  ]);
});
