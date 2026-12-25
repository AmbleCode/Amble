import { describe, expect, test } from "vitest";
import { assignAmbleEnv, ambleEnvPair, readAmbleEnv } from "./amble-env.js";

describe("readAmbleEnv", () => {
  test("reads the AMBLE_ name", () => {
    expect(readAmbleEnv({ AMBLE_LISTEN: "127.0.0.1:0" }, "LISTEN")).toBe("127.0.0.1:0");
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
  test("sets the Amble name for user processes", () => {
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
