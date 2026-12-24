import { describe, expect, it } from "vitest";
import { evaluateBundle } from "./bundle-evaluator.js";
import {
  isPluginClientOnlySdkSpecifier,
  isPluginServerOnlySdkSpecifier,
  PLUGIN_SDK_SPECIFIERS,
} from "./plugin-sdk-specifiers.js";

describe("plugin SDK names", () => {
  it("keeps every SDK name external for author bundles", () => {
    expect(PLUGIN_SDK_SPECIFIERS).toEqual(
      expect.arrayContaining(["@amble/plugin", "@amble/plugin/server", "@getpaseo/plugin"]),
    );
  });

  it("classifies aliased entry points like the canonical ones", () => {
    expect(isPluginClientOnlySdkSpecifier("@amble/plugin/client")).toBe(true);
    expect(isPluginServerOnlySdkSpecifier("@amble/plugin/server")).toBe(true);
  });

  it("evaluates server bundles that require any SDK name", () => {
    const bundle = `(function (require) {
      const shared = [require("@getpaseo/plugin"), require("@amble/plugin"), require("@amble/plugin")];
      if (shared[0] !== shared[1] || shared[1] !== shared[2]) throw new Error("SDK copies differ");
      return { default: function setup() {} };
    })`;
    expect(typeof evaluateBundle(bundle)).toBe("function");
  });
});
