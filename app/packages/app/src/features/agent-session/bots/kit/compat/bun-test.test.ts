import { describe, expect, it } from "./bun-test";

describe("the test runner copied tests import", () => {
  it("adds the matchers vitest lacks, passing and failing as they should", () => {
    expect("Monday at 5 pm").toStartWith("Monday");
    expect("Monday at 5 pm").not.toStartWith("Tuesday");
    expect("Monday at 5 pm").toEndWith("5 pm");
    expect("Monday at 5 pm").not.toEndWith("6 pm");
    expect(() => expect("Monday").toStartWith("Tuesday")).toThrow(/to start with/);
    expect(() => expect(42).toStartWith("4")).toThrow(/to start with/);
  });
});
