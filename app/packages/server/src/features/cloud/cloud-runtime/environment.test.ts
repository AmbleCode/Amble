import { describe, expect, it } from "vitest";
import { applyCloudEnvironmentVariables } from "./environment.js";

describe("cloud runtime environment", () => {
  it("copies valid variables into the process environment", () => {
    const environment: NodeJS.ProcessEnv = {};
    expect(
      applyCloudEnvironmentVariables({ FOO: "bar", PORT: "3000", TOKEN: "a=b" }, environment),
    ).toEqual(["FOO", "PORT", "TOKEN"]);
    expect(environment).toMatchObject({ FOO: "bar", PORT: "3000", TOKEN: "a=b" });
  });

  it("skips invalid names, prototype keys and NUL values", () => {
    const environment: NodeJS.ProcessEnv = {};
    expect(
      applyCloudEnvironmentVariables(
        {
          "1BAD": "x",
          __proto__: "x",
          constructor: "x",
          GOOD: "ok",
          BAD_VALUE: "a\u0000b",
        },
        environment,
      ),
    ).toEqual(["GOOD"]);
    expect(environment.GOOD).toBe("ok");
  });

  it("does nothing when the bootstrap has no environment", () => {
    const environment: NodeJS.ProcessEnv = {};
    expect(applyCloudEnvironmentVariables(undefined, environment)).toEqual([]);
    expect(environment).toEqual({});
  });
});
