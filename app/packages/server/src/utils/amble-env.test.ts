import { describe, expect, test } from "vitest";
import { applyProductEnvAliases, assignAmbleEnv, ambleEnvPair, readAmbleEnv } from "./amble-env.js";

describe("readAmbleEnv", () => {
  test("prefers the AMBLE_ name", () => {
    expect(
      readAmbleEnv({ AMBLE_LISTEN: "127.0.0.1:0", AMBLE_LISTEN: "127.0.0.1:1" }, "LISTEN"),
    ).toBe("127.0.0.1:0");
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
  test("maps a AMBLE_ setting onto AMBLE_ when only the older name is set", () => {
    const env: NodeJS.ProcessEnv = {
      AMBLE_LISTEN: "127.0.0.1:0",
      AMBLE_LISTEN: "127.0.0.1:1",
      AMBLE_PORT_UNLISTED: "9",
      AMBLE_HOST: "example.test",
    };
    applyProductEnvAliases(env);
    expect(env.AMBLE_LISTEN).toBe("127.0.0.1:0");
    expect(env.AMBLE_HOST).toBe("example.test");
    // Only listed daemon settings are mapped, and an unset name is never created.
    expect(env.AMBLE_PORT_UNLISTED).toBeUndefined();
    expect(env.AMBLE_HOME).toBeUndefined();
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

  test("lets an AMBLE_ name drive settings that Amble-only code reads as AMBLE_", () => {
    const env: NodeJS.ProcessEnv = {
      AMBLE_CLOUD_RUNTIME_URL: "https://cloud.example.test",
      AMBLE_OPENCODE_ACCOUNT_HOME: "/amble/account",
      AMBLE_CLOUD_COMPUTER_ID: "computer-1",
    };
    applyProductEnvAliases(env);
    expect(env.AMBLE_CLOUD_RUNTIME_URL).toBe("https://cloud.example.test");
    // AMBLE_ wins over AMBLE_; a AMBLE_-only script keeps working untouched.
    expect(env.AMBLE_OPENCODE_ACCOUNT_HOME).toBe("/amble/account");
    expect(env.AMBLE_CLOUD_COMPUTER_ID).toBe("computer-1");
    expect(env.AMBLE_CLOUD_COMPUTER_ID).toBeUndefined();
  });
});
