import { copyFileSync, existsSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { createOAuthCredentialStore } from "./storage.js";
import { connectionFixture } from "../test-fixtures.js";

describe("encrypted service credentials", () => {
  const fixture = connectionFixture();
  const credential = {
    accessToken: "access-secret",
    refreshToken: "refresh-secret",
    expiresAt: 1893456000000,
    scopes: ["read"],
    connectedAt: "2026-10-31T12:00:00.000Z",
  };
  it("survives a new store and keeps tokens out of the ciphertext and tombstone", () => {
    const home = fixture.home();
    const store = createOAuthCredentialStore(home);
    expect(store.read("gmail")).toBeNull();
    const revision = store.revision("gmail");
    store.write("gmail", credential);
    expect(store.revision("gmail")).not.toBe(revision);
    expect(createOAuthCredentialStore(home).read("gmail")).toEqual(credential);
    const ciphertext = readFileSync(path.join(home, "service-connections/gmail.enc"));
    expect(ciphertext.includes(Buffer.from("access-secret"))).toBe(false);
    expect(ciphertext.includes(Buffer.from("refresh-secret"))).toBe(false);
    store.remove("gmail");
    expect(store.read("gmail")).toBeNull();
    expect(existsSync(path.join(home, "service-connections/gmail.enc"))).toBe(false);
  });
  it("denies tampered ciphertext, swapped providers, and a missing key without exposing tokens", () => {
    const home = fixture.home();
    const store = createOAuthCredentialStore(home);
    store.write("gmail", credential);
    const file = path.join(home, "service-connections/gmail.enc");
    copyFileSync(file, path.join(home, "service-connections/google-drive.enc"));
    expect(() => store.read("google-drive")).toThrow("CONNECTIONS_STORAGE_UNAVAILABLE");
    const bytes = readFileSync(file);
    bytes[30] ^= 1;
    writeFileSync(file, bytes);
    expect(() => store.read("gmail")).toThrow(/^CONNECTIONS_STORAGE_UNAVAILABLE$/);
    store.write("gmail", credential);
    writeFileSync(path.join(home, "service-connections/credentials.key"), Buffer.alloc(1));
    expect(() => store.read("gmail")).toThrow("CONNECTIONS_STORAGE_UNAVAILABLE");
  });
  it("rejects path-shaped IDs before any credential access", () => {
    const store = createOAuthCredentialStore(fixture.home());
    expect(() => store.write("../outside", credential)).toThrow("CONNECTIONS_UNKNOWN_PROVIDER");
    expect(() => store.remove("../outside")).toThrow("CONNECTIONS_UNKNOWN_PROVIDER");
  });
});
