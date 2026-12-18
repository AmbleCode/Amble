import { describe, expect, it } from "vitest";
import { dialsDirectly } from "./plain-direct";

const remote = {
  id: "direct:10.0.0.5:6777",
  type: "directTcp" as const,
  endpoint: "10.0.0.5:6777",
};

describe("dialsDirectly", () => {
  it("dials another computer only with a password", () => {
    expect(dialsDirectly(remote)).toBe(false);
    expect(dialsDirectly({ ...remote, password: "secret" })).toBe(true);
  });

  it("dials this computer without one", () => {
    expect(dialsDirectly({ ...remote, endpoint: "127.0.0.1:6777" })).toBe(true);
  });
});
