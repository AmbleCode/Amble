// Adapted from Rakazo (elie222/rakazo), Apache-2.0. See NOTICE.
import { createHash } from "node:crypto";
import { existsSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { afterEach, describe, expect, test } from "vitest";
import {
  CredentialSchema,
  credentialFieldsFor,
  credentialScopeFor,
  createCredentialStore,
  createCredentialVault,
  decodeBase32,
  generateTotp,
  isValidBase32,
  type Credential,
  type CredentialDraft,
} from "./index.js";
import { createTempDirSync, removeTempDirSync } from "../../../test-utils/temp-dir.js";

const dirs: string[] = [];
afterEach(() => {
  for (const dir of dirs.splice(0)) removeTempDirSync(dir);
});

function base32Encode(input: string): string {
  const bytes = Buffer.from(input, "utf8");
  const alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
  let buffer = 0;
  let bits = 0;
  let out = "";
  for (const byte of bytes) {
    buffer = (buffer << 8) | byte;
    bits += 8;
    while (bits >= 5) {
      bits -= 5;
      out += alphabet[(buffer >> bits) & 31];
    }
    buffer &= bits === 0 ? 0 : (1 << bits) - 1;
  }
  if (bits > 0) out += alphabet[(buffer << (5 - bits)) & 31];
  while (out.length % 8 !== 0) out += "=";
  return out;
}

const RFC_SHA1_SEED = base32Encode("12345678901234567890");
const RFC_SHA256_SEED = base32Encode("12345678901234567890123456789012");
const RFC_SHA512_SEED = base32Encode(
  "1234567890123456789012345678901234567890123456789012345678901234",
);
const RFC_TIMES = [59, 1111111109, 1111111111, 1234567890, 2000000000, 20000000000];
const RFC_SHA1_8 = ["94287082", "07081804", "14050471", "89005924", "69279037", "65353130"];
const RFC_SHA256_8 = ["46119246", "68084774", "67062674", "91819424", "90698825", "77737706"];
const RFC_SHA512_8 = ["90693936", "25091201", "99943326", "93441116", "38618901", "47863826"];

function setup(initial = "2026-01-01T00:00:00.000Z") {
  const home = createTempDirSync("amble-credential-vault-", { cleanup: "manual" });
  dirs.push(home);
  const clock = { current: new Date(initial) };
  const vault = createCredentialVault({ ambleHome: home, now: () => new Date(clock.current) });
  return { home, clock, vault, directory: path.join(home, "credential-vault") };
}

describe("generateTotp", () => {
  test("matches RFC 6238 SHA-1 vectors for 8 and 6 digits", () => {
    expect(RFC_SHA1_SEED).toBe("GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ");
    RFC_TIMES.forEach((seconds, index) => {
      const eight = generateTotp(RFC_SHA1_SEED, {
        timeMs: seconds * 1000,
        digits: 8,
        algorithm: "sha1",
      });
      expect(eight.code).toBe(RFC_SHA1_8[index]);
      const six = generateTotp(RFC_SHA1_SEED, { timeMs: seconds * 1000, digits: 6 });
      expect(six.code).toBe(RFC_SHA1_8[index]!.slice(-6));
    });
  });

  test("matches RFC 6238 SHA-256 and SHA-512 vectors", () => {
    RFC_TIMES.forEach((seconds, index) => {
      expect(
        generateTotp(RFC_SHA256_SEED, {
          timeMs: seconds * 1000,
          digits: 8,
          algorithm: "sha256",
        }).code,
      ).toBe(RFC_SHA256_8[index]);
      expect(
        generateTotp(RFC_SHA512_SEED, {
          timeMs: seconds * 1000,
          digits: 8,
          algorithm: "sha512",
        }).code,
      ).toBe(RFC_SHA512_8[index]);
    });
  });

  test("defaults to six digits, a 30 second period and SHA-1", () => {
    expect(generateTotp(RFC_SHA1_SEED, { timeMs: 59_000 })).toEqual({
      code: "287082",
      remainingMs: 1000,
    });
    expect(generateTotp(RFC_SHA1_SEED, { timeMs: 60_000 })).toEqual({
      code: "359152",
      remainingMs: 30000,
    });
  });

  test("validates base32, digits, period, algorithm and time", () => {
    expect(() => generateTotp("not base32!")).toThrow();
    expect(() => generateTotp(RFC_SHA1_SEED, { digits: 7 as never })).toThrow();
    expect(() => generateTotp(RFC_SHA1_SEED, { period: 0 })).toThrow();
    expect(() => generateTotp(RFC_SHA1_SEED, { period: 1.5 })).toThrow();
    expect(() => generateTotp(RFC_SHA1_SEED, { algorithm: "md5" as never })).toThrow();
    expect(() => generateTotp(RFC_SHA1_SEED, { timeMs: -1 })).toThrow();
    expect(generateTotp(RFC_SHA1_SEED, { timeMs: 59_000, period: 60 }).remainingMs).toBe(1000);
  });
});

describe("base32", () => {
  test("decodes RFC 4648 vectors, case-insensitively and with padding optional", () => {
    expect(decodeBase32("GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ").toString("utf8")).toBe(
      "12345678901234567890",
    );
    expect(decodeBase32("MY======").toString("utf8")).toBe("f");
    expect(decodeBase32("MZXW6===").toString("utf8")).toBe("foo");
    expect(decodeBase32("mzxw6===").toString("utf8")).toBe("foo");
    expect(decodeBase32("MZXW 6").toString("utf8")).toBe("foo");
    expect(decodeBase32("MZXW6YTBOI======").toString("utf8")).toBe("foobar");
    expect(isValidBase32("GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ")).toBe(true);
  });

  test("rejects malformed base32", () => {
    for (const bad of ["", "   ", "0189", "MZXW6====", "M=ZXW6", "A", "MZXW6YB!", "MZXW6YTB!"]) {
      expect(() => decodeBase32(bad)).toThrow();
      expect(isValidBase32(bad)).toBe(false);
    }
  });
});

describe("credential vault", () => {
  test("CRUD roundtrip keeps secrets encrypted and omits them from summaries", () => {
    const h = setup();
    const apiSecret = "sk-live-very-secret-value";
    const cardNumber = "4242 4242 4242 4242";
    const api = h.vault.save({
      label: "OpenAI key",
      kind: "api-key",
      botIds: ["bot-1"],
      askFirst: false,
      secret: apiSecret,
    });
    expect(api.id).toMatch(/^[0-9a-f-]{36}$/);
    expect(api.createdAt).toBe("2026-01-01T00:00:00.000Z");
    expect(api.updatedAt).toBe("2026-01-01T00:00:00.000Z");
    expect(api).toMatchObject({
      kind: "api-key",
      secret: apiSecret,
      botIds: ["bot-1"],
      askFirst: false,
    });

    const totp = h.vault.save({
      label: "Authenticator",
      kind: "totp",
      botIds: "all",
      secretBase32: RFC_SHA1_SEED,
      issuer: "Acme",
      account: "bot@acme.test",
    });
    expect(totp).toMatchObject({
      kind: "totp",
      digits: 6,
      period: 30,
      issuer: "Acme",
      account: "bot@acme.test",
    });

    const card = h.vault.save({
      label: "Company card",
      kind: "card",
      botIds: ["bot-1", "bot-2"],
      askFirst: true,
      cardholder: "Ada Lovelace",
      number: cardNumber,
      expiryMonth: 12,
      expiryYear: 2030,
      cvv: "987",
    });

    const summaries = h.vault.list();
    expect(summaries).toHaveLength(3);
    expect(summaries.map((item) => item.kind).sort()).toEqual(["api-key", "card", "totp"]);
    const serialized = JSON.stringify(summaries);
    for (const secret of [
      apiSecret,
      RFC_SHA1_SEED,
      cardNumber,
      "4242424242424242",
      "Ada Lovelace",
    ]) {
      expect(serialized).not.toContain(secret);
    }
    for (const summary of summaries) {
      expect(Object.keys(summary).sort()).toEqual([
        "askFirst",
        "botIds",
        "createdAt",
        "id",
        "kind",
        "label",
        "updatedAt",
      ]);
      for (const field of [
        "secret",
        "secretBase32",
        "number",
        "cardholder",
        "cvv",
        "expiryMonth",
        "expiryYear",
        "digits",
        "period",
        "issuer",
        "account",
      ]) {
        expect(summary).not.toHaveProperty(field);
      }
    }

    const files = readdirSync(h.directory);
    expect(files).toContain("vault.key");
    const encryptedFiles = files.filter((name) => name.endsWith(".enc"));
    expect(encryptedFiles).toHaveLength(3);
    expect(files).not.toContain(api.id + ".enc");
    const raw = files
      .map((name) => readFileSync(path.join(h.directory, name)).toString("latin1"))
      .join("\n");
    expect(raw).not.toContain(apiSecret);
    expect(raw).not.toContain(RFC_SHA1_SEED);
    expect(raw).not.toContain(cardNumber);
    expect(raw).not.toContain("4242424242424242");
    expect(raw).not.toContain("Ada Lovelace");

    expect(h.vault.reveal(api.id)).toMatchObject({ kind: "api-key", secret: apiSecret });
    expect(h.vault.reveal(totp.id)).toMatchObject({ kind: "totp", secretBase32: RFC_SHA1_SEED });
    expect(h.vault.reveal(card.id)).toMatchObject({
      kind: "card",
      number: cardNumber,
      cvv: "987",
    });
    expect(h.vault.reveal("missing-id")).toBeNull();
    expect(h.vault.totpCode(totp.id, 59_000)).toEqual({ code: "287082", remainingMs: 1000 });
    expect(() => h.vault.totpCode(card.id, 59_000)).toThrow();
    expect(() => h.vault.totpCode("missing-id", 59_000)).toThrow();

    h.clock.current = new Date("2026-02-03T04:05:06.000Z");
    const updated = h.vault.save({
      id: api.id,
      label: "OpenAI key rotated",
      kind: "api-key",
      botIds: "all",
      askFirst: true,
      secret: "sk-rotated-value",
    });
    expect(updated.id).toBe(api.id);
    expect(updated.createdAt).toBe("2026-01-01T00:00:00.000Z");
    expect(updated.updatedAt).toBe("2026-02-03T04:05:06.000Z");
    expect(updated).toMatchObject({
      label: "OpenAI key rotated",
      botIds: "all",
      askFirst: true,
    });
    expect(h.vault.reveal(api.id)).toMatchObject({ secret: "sk-rotated-value" });

    h.vault.remove(api.id);
    expect(h.vault.reveal(api.id)).toBeNull();
    expect(h.vault.list().map((item) => item.id)).not.toContain(api.id);
    expect(existsSync(path.join(h.directory, "vault.key"))).toBe(true);
  });
});

describe("credential scope", () => {
  const item = (botIds: Credential["botIds"], askFirst: boolean) => ({ botIds, askFirst });

  test("all, selected and no bots resolve allow, ask or deny", () => {
    expect(credentialScopeFor(item("all", false), "bot-1")).toBe("allow");
    expect(credentialScopeFor(item("all", true), "bot-1")).toBe("ask");
    expect(credentialScopeFor(item(["bot-1", "bot-2"], false), "bot-2")).toBe("allow");
    expect(credentialScopeFor(item(["bot-1", "bot-2"], true), "bot-1")).toBe("ask");
    expect(credentialScopeFor(item(["bot-1", "bot-2"], false), "bot-3")).toBe("deny");
    expect(credentialScopeFor(item([], false), "bot-1")).toBe("deny");
    expect(credentialScopeFor(item("all", false), "")).toBe("deny");
  });

  test("vault.scopeFor reads stored items and denies unknown ids", () => {
    const h = setup();
    const selected = h.vault.save({
      label: "Selected",
      kind: "api-key",
      botIds: ["bot-1"],
      askFirst: true,
      secret: "secret-selected",
    });
    const everyone = h.vault.save({
      label: "Everyone",
      kind: "api-key",
      botIds: "all",
      secret: "secret-everyone",
    });
    expect(h.vault.scopeFor(selected.id, "bot-1")).toBe("ask");
    expect(h.vault.scopeFor(selected.id, "bot-2")).toBe("deny");
    expect(h.vault.scopeFor(everyone.id, "bot-2")).toBe("allow");
    expect(h.vault.scopeFor("missing", "bot-1")).toBe("deny");
  });

  test("credentialFieldsFor returns secret fields only for non-denied scopes", () => {
    const record: Credential = CredentialSchema.parse({
      id: "item-1",
      label: "Card",
      kind: "card",
      botIds: "all",
      askFirst: true,
      createdAt: "2026-01-01T00:00:00.000Z",
      updatedAt: "2026-01-01T00:00:00.000Z",
      cardholder: "Ada",
      number: "4242 4242 4242 4242",
      expiryMonth: 12,
      expiryYear: 2030,
      cvv: "123",
    });
    expect(credentialFieldsFor(record, "deny")).toBeNull();
    expect(credentialFieldsFor(record, "ask")).toMatchObject({
      kind: "card",
      cardholder: "Ada",
      number: "4242 4242 4242 4242",
    });
  });
});

describe("malformed and invalid input", () => {
  test("corrupt, truncated and tampered files are skipped safely", () => {
    const h = setup();
    const valid = h.vault.save({
      label: "Valid",
      kind: "api-key",
      botIds: "all",
      secret: "valid-secret",
    });
    const corruptFile = path.join(
      h.directory,
      createHash("sha256").update("corrupt-item").digest("hex") + ".enc",
    );
    writeFileSync(corruptFile, Buffer.from("not an encrypted record"));
    const truncatedFile = path.join(
      h.directory,
      createHash("sha256").update("truncated-item").digest("hex") + ".enc",
    );
    writeFileSync(truncatedFile, Buffer.from([1, 2, 3]));
    const tamperedFile = path.join(
      h.directory,
      createHash("sha256").update("tampered-item").digest("hex") + ".enc",
    );
    const validFile = path.join(
      h.directory,
      createHash("sha256").update(valid.id).digest("hex") + ".enc",
    );
    writeFileSync(tamperedFile, readFileSync(validFile));

    expect(h.vault.reveal("corrupt-item")).toBeNull();
    expect(h.vault.reveal("truncated-item")).toBeNull();
    expect(h.vault.reveal("tampered-item")).toBeNull();
    expect(h.vault.scopeFor("corrupt-item", "bot-1")).toBe("deny");
    expect(h.vault.list().map((item) => item.id)).toEqual([valid.id]);
  });

  test("schemas and store reject invalid records", () => {
    const base = {
      id: "item-1",
      label: "Item",
      botIds: "all",
      askFirst: false,
      createdAt: "2026-01-01T00:00:00.000Z",
      updatedAt: "2026-01-01T00:00:00.000Z",
    };
    expect(
      CredentialSchema.safeParse({ ...base, kind: "totp", secretBase32: "not base32!" }).success,
    ).toBe(false);
    expect(
      CredentialSchema.safeParse({
        ...base,
        kind: "totp",
        secretBase32: RFC_SHA1_SEED,
        digits: 7,
      }).success,
    ).toBe(false);
    expect(
      CredentialSchema.safeParse({
        ...base,
        kind: "totp",
        secretBase32: RFC_SHA1_SEED,
        period: 0,
      }).success,
    ).toBe(false);
    expect(
      CredentialSchema.safeParse({
        ...base,
        kind: "api-key",
        secret: "x".repeat(8193),
      }).success,
    ).toBe(false);
    expect(
      CredentialSchema.safeParse({
        ...base,
        kind: "card",
        cardholder: "Ada",
        number: "1234",
        expiryMonth: 1,
        expiryYear: 2030,
      }).success,
    ).toBe(false);
    expect(
      CredentialSchema.safeParse({
        ...base,
        kind: "card",
        cardholder: "Ada",
        number: "4242 4242 4242 4242",
        expiryMonth: 13,
        expiryYear: 2030,
      }).success,
    ).toBe(false);
    expect(
      CredentialSchema.safeParse({ ...base, kind: "api-key", secret: "secret", extra: true })
        .success,
    ).toBe(false);

    const h = setup();
    const store = createCredentialStore(h.home);
    expect(() =>
      store.save({
        ...base,
        kind: "api-key",
        secret: "secret",
        extra: true,
      } as unknown as Credential),
    ).toThrow();
    expect(() =>
      h.vault.save({ label: "Bad", kind: "totp", botIds: "all", secretBase32: "bad!" }),
    ).toThrow();
    const badDraft = {
      label: "Bad",
      kind: "api-key",
      botIds: "all",
      secret: "x".repeat(9000),
    } as unknown as CredentialDraft;
    expect(() => h.vault.save(badDraft)).toThrow();
  });
});
