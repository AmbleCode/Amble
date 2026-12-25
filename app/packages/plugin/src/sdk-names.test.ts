import { describe, expect, it } from "vitest";
import { canonicalPluginSdkSpecifier } from "./sdk-names";

describe("canonicalPluginSdkSpecifier", () => {
  it.each(["@amble/plugin"])("keeps %s as it is", (name) => {
    expect(canonicalPluginSdkSpecifier(name)).toBe("@amble/plugin");
    expect(canonicalPluginSdkSpecifier(`${name}/server/provider`)).toBe(
      "@amble/plugin/server/provider",
    );
  });

  it("leaves other packages alone", () => {
    expect(canonicalPluginSdkSpecifier("@amble/plugin-extra")).toBe("@amble/plugin-extra");
    expect(canonicalPluginSdkSpecifier("zod")).toBe("zod");
  });
});
