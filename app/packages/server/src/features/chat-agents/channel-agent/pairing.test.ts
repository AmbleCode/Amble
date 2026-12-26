import { readFileSync } from "node:fs";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import {
  PAIRING_ALPHABET,
  PAIRING_LOCKOUT_MS,
  PAIRING_RATE_LIMIT_MS,
  PAIRING_TTL_MS,
  createPairingStore,
  type PairingRequestResult,
} from "./pairing.js";
import { createTempDirSync, removeTempDirSync } from "../../../test-utils/temp-dir.js";

const dirs: string[] = [];
function make() {
  const dir = createTempDirSync("pairing-", { cleanup: "manual" });
  dirs.push(dir);
  const clock = { t: 1_000_000 };
  const file = path.join(dir, "pairing.json");
  const build = () => createPairingStore({ file, now: () => clock.t });
  return { clock, file, build, store: build() };
}
afterEach(() => {
  for (const dir of dirs.splice(0)) removeTempDirSync(dir);
});
const issued = (result: PairingRequestResult) => {
  if (result.kind !== "issued") throw new Error(`expected a code, got ${result.kind}`);
  return result.code;
};

describe("DM pairing store", () => {
  it("issues an 8 character code from the unambiguous alphabet", () => {
    const { store } = make();
    const code = issued(store.request("c1", "bob"));
    expect(code).toHaveLength(8);
    for (const char of code) expect(PAIRING_ALPHABET).toContain(char);
    expect(PAIRING_ALPHABET).not.toMatch(/[01OI]/u);
  });
  it("stores only a salted hash, never the code", () => {
    const { store, file } = make();
    const code = issued(store.request("c1", "bob"));
    expect(readFileSync(file, "utf8")).not.toContain(code);
  });
  it("approves once, case-insensitively, and the code is consumed", () => {
    const { store } = make();
    const code = issued(store.request("c1", "bob"));
    expect(store.approve("c1", code.toLowerCase())).toEqual({ outcome: "approved", userId: "bob" });
    expect(store.approve("c1", code).outcome).toBe("invalid");
  });
  it("does not accept a code issued for another connection", () => {
    const { store } = make();
    const code = issued(store.request("c1", "bob"));
    expect(store.approve("c2", code).outcome).toBe("invalid");
  });
  it("rate limits a sender to one request per ten minutes and then replaces the old code", () => {
    const { store, clock } = make();
    const first = issued(store.request("c1", "bob"));
    expect(store.request("c1", "bob").kind).toBe("rate_limited");
    clock.t += PAIRING_RATE_LIMIT_MS;
    const second = issued(store.request("c1", "bob"));
    expect(store.count("c1")).toBe(1);
    expect(store.approve("c1", first).outcome).toBe("invalid");
    expect(store.approve("c1", second).outcome).toBe("approved");
  });
  it("caps pending requests at three per connection", () => {
    const { store } = make();
    for (const user of ["a", "b", "c"]) issued(store.request("c1", user));
    expect(store.request("c1", "d").kind).toBe("full");
    expect(store.request("c2", "d").kind).toBe("issued");
  });
  it("expires codes after one hour", () => {
    const { store, clock } = make();
    const code = issued(store.request("c1", "bob"));
    clock.t += PAIRING_TTL_MS;
    expect(store.count("c1")).toBe(0);
    expect(store.approve("c1", code).outcome).toBe("invalid");
  });
  it("locks approvals for an hour after five failures, even for the right code", () => {
    const { store, clock } = make();
    const code = issued(store.request("c1", "bob"));
    for (let i = 0; i < 4; i++) expect(store.approve("c1", "AAAAAAAA").outcome).toBe("invalid");
    expect(store.approve("c1", "AAAAAAAA").outcome).toBe("locked");
    expect(store.approve("c1", code).outcome).toBe("locked");
    expect(store.request("c1", "carol").kind).toBe("locked");
    clock.t += PAIRING_LOCKOUT_MS;
    expect(store.request("c1", "carol").kind).toBe("issued");
  });
  it("survives a restart and forgets a removed connection", async () => {
    const { store, build } = make();
    const code = issued(store.request("c1", "bob"));
    const again = build();
    await again.load();
    expect(again.list("c1").pending.map((item) => item.userId)).toEqual(["bob"]);
    again.forget("c1");
    const third = build();
    await third.load();
    expect(third.approve("c1", code).outcome).toBe("invalid");
  });
  it("clear drops pending codes but keeps the rate limit", () => {
    const { store } = make();
    issued(store.request("c1", "bob"));
    expect(store.clear("c1")).toBe(1);
    expect(store.request("c1", "bob").kind).toBe("rate_limited");
  });
});
