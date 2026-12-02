import { describe, expect, it } from "vitest";
import { canonicalPluginSdkSpecifier } from "./sdk-names";

describe("canonicalPluginSdkSpecifier", () => {
  it.each(["@getpaseo/plugin", "@amble/plugin", "@lyre/plugin"])("maps %s to one name", (name) => {
    expect(canonicalPluginSdkSpecifier(name)).toBe("@getpaseo/plugin");
    expect(canonicalPluginSdkSpecifier(`${name}/server/provider`)).toBe(
      "@getpaseo/plugin/server/provider",
    );
  });

  it("leaves other packages alone", () => {
    expect(canonicalPluginSdkSpecifier("@amble/plugin-extra")).toBe("@amble/plugin-extra");
    expect(canonicalPluginSdkSpecifier("zod")).toBe("zod");
  });
});
