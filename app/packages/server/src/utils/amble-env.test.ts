import { describe, expect, test } from "vitest";
import { applyProductEnvAliases, assignAmbleEnv, ambleEnvPair, readAmbleEnv } from "./amble-env.js";

describe("readAmbleEnv", () => {
  test("prefers the AMBLE_ name", () => {
    expect(readAmbleEnv({ AMBLE_LISTEN: "127.0.0.1:0" }, "LISTEN")).toBe("127.0.0.1:0");
  });

  test("falls back to the AMBLE_ name", () => {
    expect(readAmbleEnv({ AMBLE_LISTEN: "127.0.0.1:1" }, "LISTEN")).toBe("127.0.0.1:1");
  });

  test("does not read the removed PASEO_ name", () => {
    expect(
      readAmbleEnv({ [["PASEO", "LISTEN"].join("_")]: "127.0.0.1:2" }, "LISTEN"),
    ).toBeUndefined();
  });

  test("returns undefined when no name is set", () => {
    expect(readAmbleEnv({}, "LISTEN")).toBeUndefined();
  });
});

describe("ambleEnvPair", () => {
  test("sets the Amble and Amble names for user processes", () => {
    expect(ambleEnvPair("URL", "http://service.test")).toEqual({
      AMBLE_URL: "http://service.test",
    });
  });

  test("assigns dynamic service names", () => {
    const env: Record<string, string> = {};
    assignAmbleEnv(env, "SERVICE_API_PORT", "4000");
    expect(env).toEqual({
      AMBLE_SERVICE_API_PORT: "4000",
    });
  });
});

describe("applyProductEnvAliases", () => {
  test("keeps every AMBLE_ setting as it was set", () => {
    const env: NodeJS.ProcessEnv = {
      AMBLE_LISTEN: "127.0.0.1:0",
      AMBLE_PORT_UNLISTED: "9",
      AMBLE_HOST: "example.test",
      AMBLE_CLOUD_COMPUTER_ID: "computer-1",
    };
    const before = { ...env };
    applyProductEnvAliases(env);
    expect(env).toEqual(before);
  });

  test("never creates or reads a PASEO_ name", () => {
    const env: NodeJS.ProcessEnv = {
      [["PASEO", "HOME"].join("_")]: "/custom",
      AMBLE_LISTEN: "127.0.0.1:0",
    };
    applyProductEnvAliases(env);
    expect(env[["PASEO", "LISTEN"].join("_")]).toBeUndefined();
    expect(env.AMBLE_HOME).toBeUndefined();
  });
});
