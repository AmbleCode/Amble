// What copied tests import as their test runner. They are written for another runner; Amble runs
// them under vitest. The calls are vitest's own, and the few matchers vitest lacks are added here,
// so a copied test reads the same and fails the same way it would where it came from.
import { expect } from "vitest";

export { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, test } from "vitest";

expect.extend({
  toStartWith(received: unknown, prefix: string) {
    const pass = typeof received === "string" && received.startsWith(prefix);
    return {
      pass,
      message: () =>
        `expected ${this.utils.printReceived(received)} ${pass ? "not " : ""}to start with ${this.utils.printExpected(prefix)}`,
    };
  },
  toEndWith(received: unknown, suffix: string) {
    const pass = typeof received === "string" && received.endsWith(suffix);
    return {
      pass,
      message: () =>
        `expected ${this.utils.printReceived(received)} ${pass ? "not " : ""}to end with ${this.utils.printExpected(suffix)}`,
    };
  },
});

interface BunMatchers<R = unknown> {
  toStartWith(prefix: string): R;
  toEndWith(suffix: string): R;
}

declare module "vitest" {
  // Merging needs vitest's own declaration exactly, `any` default included.
  // oxlint-disable-next-line typescript/no-explicit-any
  interface Matchers<T = any> extends BunMatchers<T> {}
}
