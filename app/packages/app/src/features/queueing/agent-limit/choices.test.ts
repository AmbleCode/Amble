import { describe, expect, it } from "vitest";
import { agentLimitChoices } from "./choices";

describe("agentLimitChoices", () => {
  it("offers Off first", () => {
    expect(agentLimitChoices(undefined)[0]).toBe(0);
  });

  it("keeps a value set elsewhere selectable, in order", () => {
    expect(agentLimitChoices(5)).toEqual([0, 1, 2, 3, 4, 5, 6, 8, 12, 16]);
  });
});
