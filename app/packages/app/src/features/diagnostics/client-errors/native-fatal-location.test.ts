import { describe, expect, it } from "vitest";
import { nativeFatalLocations } from "./native-fatal-location";

describe("native fatal bundle locations", () => {
  it("retains Hermes offsets without messages, symbols, URLs or personal paths", () => {
    expect(
      nativeFatalLocations({
        stack:
          "Error: password=private@example.com\n    at secretName (address at main.jsbundle:1:1234)\nsecret@1:2345\n    at source (https://private.example/token:1:3456)\n    at local (/Users/private/main.jsbundle:1:4567)",
      }),
    ).toBe("1:1234,1:2345");
  });

  it("bounds work and number of emitted frames", () => {
    expect(
      nativeFatalLocations({ stack: "Error\n" + "fn@1:42\n".repeat(1000) })?.split(","),
    ).toHaveLength(12);
    expect(
      nativeFatalLocations({ stack: "Error\n" + "x".repeat(20_000) + "\nfn@1:42" }),
    ).toBeNull();
  });

  it("accepts iOS resource paths while emitting only numeric offsets", () => {
    expect(
      nativeFatalLocations({
        stack:
          "Error: secret\n    at fn (address at /private/var/containers/Bundle/Application/private/Amble.app/main.jsbundle:1:2468)",
      }),
    ).toBe("1:2468");
  });

  it("ignores absent, malformed and throwing stack values", () => {
    expect(nativeFatalLocations(undefined)).toBeNull();
    expect(nativeFatalLocations({ stack: 123 })).toBeNull();
    expect(nativeFatalLocations({ stack: "Error\nsecret@1:42?token=secret" })).toBeNull();
    expect(
      nativeFatalLocations({
        get stack() {
          throw new Error("private");
        },
      }),
    ).toBeNull();
  });
});
