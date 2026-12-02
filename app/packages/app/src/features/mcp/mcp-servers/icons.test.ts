// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import { describe, expect, test } from "vitest";

import { transportIconName } from "./icons";

describe("transportIconName", () => {
  test("a program on this computer leads with the terminal glyph", () => {
    expect(transportIconName("stdio")).toBe("terminal");
  });

  test("a remote server leads with the globe glyph, for both transports", () => {
    expect(transportIconName("http")).toBe("globe");
    expect(transportIconName("sse")).toBe("globe");
  });

  test("a local command and a remote server never look the same", () => {
    expect(transportIconName("stdio")).not.toBe(transportIconName("http"));
  });
});
