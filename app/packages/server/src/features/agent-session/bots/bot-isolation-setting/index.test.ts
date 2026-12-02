import { describe, expect, it } from "vitest";
import { createIsolationPreferenceReader, readIsolateChordsBots } from "./index.js";

describe("chordsBotsOnOwnComputer reader", () => {
  it("defaults to true when absent", () => {
    expect(readIsolateChordsBots({ get: () => ({}) })).toBe(true);
  });
  it("is false only when explicitly off", () => {
    expect(readIsolateChordsBots({ get: () => ({ chordsBotsOnOwnComputer: false }) })).toBe(false);
    expect(readIsolateChordsBots({ get: () => ({ chordsBotsOnOwnComputer: true }) })).toBe(true);
  });
  it("counts an unreadable setting as true", async () => {
    const read = createIsolationPreferenceReader({
      get: () => {
        throw new Error("unreadable");
      },
    });
    await expect(read()).resolves.toBe(true);
  });
});
