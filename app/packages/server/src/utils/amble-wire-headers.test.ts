import { describe, expect, it } from "vitest";
import { getEitherHeader, legacyHeaderName, readEitherHeader } from "./amble-wire-headers.js";

describe("pre-rename header spellings", () => {
  it("maps the current spelling to the one a v0.1.11 peer uses", () => {
    expect(legacyHeaderName("x-amble-host-key")).toBe("x-amble-host-key");
    expect(legacyHeaderName("X-Amble-Voice-Tier")).toBe("X-Amble-Voice-Tier");
    expect(legacyHeaderName("authorization")).toBe("authorization");
  });
  it("reads either spelling from a Node header bag, current first", () => {
    expect(readEitherHeader({ "x-amble-client-name": "old" }, "x-amble-client-name")).toBe("old");
    expect(readEitherHeader({ "x-amble-client-name": "new" }, "x-amble-client-name")).toBe("new");
    expect(
      readEitherHeader(
        { "x-amble-client-name": "new", "x-amble-client-name": "old" },
        "x-amble-client-name",
      ),
    ).toBe("new");
    expect(readEitherHeader({}, "x-amble-client-name")).toBeUndefined();
  });
  it("reads either spelling from a Headers object", () => {
    expect(getEitherHeader(new Headers({ "X-Amble-Voice-Tier": "pro" }), "X-Amble-Voice-Tier")).toBe(
      "pro",
    );
    expect(getEitherHeader(new Headers(), "X-Amble-Voice-Tier")).toBeNull();
  });
});
