import { createCipheriv, createDecipheriv, createHash, randomBytes, randomUUID } from "node:crypto";
import {
  existsSync,
  linkSync,
  lstatSync,
  readFileSync,
  readdirSync,
  rmSync,
  statSync,
} from "node:fs";
import path from "node:path";
import { z } from "zod";
import {
  ensurePrivateDirectory,
  writePrivateFileAtomicSync,
} from "../../../server/private-files.js";

/**
 * Encrypted checkout details the agent never sees: payment cards (without CVV, which is never
 * stored) and shipping addresses. Same local scheme as site logins: AES-256-GCM, owner-only key
 * file, record id bound as AAD.
 */
export const MAX_CARD_NUMBER_LENGTH = 19;
const MAX_ENTRIES_PER_KIND = 50;

const CardSchema = z
  .object({
    id: z.string().uuid(),
    label: z.string().min(1).max(80).optional(),
    holder: z.string().min(1).max(120),
    number: z.string().regex(/^\d{12,19}$/),
    expMonth: z.number().int().min(1).max(12),
    expYear: z.number().int().min(2000).max(2100),
    savedAt: z.string().datetime(),
  })
  .strict();
export type SavedCard = z.infer<typeof CardSchema>;
export type SavedCardSummary = {
  id: string;
  label: string;
  brand: string;
  holder: string;
  last4: string;
  expMonth: number;
  expYear: number;
  savedAt: string;
};

const AddressSchema = z
  .object({
    id: z.string().uuid(),
    label: z.string().min(1).max(80).optional(),
    name: z.string().min(1).max(120),
    line1: z.string().min(1).max(200),
    line2: z.string().min(1).max(200).optional(),
    city: z.string().min(1).max(120),
    region: z.string().min(1).max(120).optional(),
    postalCode: z.string().min(1).max(32),
    country: z.string().min(1).max(120),
    phone: z.string().min(1).max(40).optional(),
    savedAt: z.string().datetime(),
  })
  .strict();
export type SavedAddress = z.infer<typeof AddressSchema>;
export type SavedAddressSummary = {
  id: string;
  label: string;
  name: string;
  line1: string;
  line2?: string;
  city: string;
  region?: string;
  postalCode: string;
  country: string;
  savedAt: string;
};

export interface CardInput {
  holder: string;
  number: string;
  expMonth: number | string;
  expYear: number | string;
  label?: string;
}

export interface AddressInput {
  name: string;
  line1: string;
  line2?: string;
  city: string;
  region?: string;
  postalCode: string;
  country: string;
  phone?: string;
  label?: string;
}

export class CheckoutVaultError extends Error {}

function digitsOnly(value: string): string {
  return value.replace(/[\s-]/g, "");
}

/** Luhn check: rejects a mistyped card number before it is saved or filled. */
export function luhnValid(number: string): boolean {
  if (!/^\d{12,19}$/.test(number)) return false;
  let sum = 0;
  let double = false;
  for (let index = number.length - 1; index >= 0; index -= 1) {
    let digit = Number(number[index]);
    if (double) {
      digit *= 2;
      if (digit > 9) digit -= 9;
    }
    sum += digit;
    double = !double;
  }
  return sum % 10 === 0;
}

export function cardBrand(number: string): string {
  if (/^4/.test(number)) return "Visa";
  if (/^3[47]/.test(number)) return "Amex";
  if (/^5[1-5]/.test(number) || /^2(22[1-9]|2[3-9]\d|[3-6]\d\d|7[01]\d|720)/.test(number))
    return "Mastercard";
  if (/^(6011|65|64[4-9])/.test(number)) return "Discover";
  return "Card";
}

export function normalizeCardInput(input: CardInput, now = new Date()): Omit<SavedCard, "id" | "savedAt"> {
  const number = digitsOnly(input.number);
  if (!luhnValid(number)) throw new CheckoutVaultError("card number is not valid");
  const holder = input.holder.trim();
  if (!holder || holder.length > 120) throw new CheckoutVaultError("cardholder name is required");
  const month = typeof input.expMonth === "number" ? input.expMonth : Number(input.expMonth);
  if (!Number.isInteger(month) || month < 1 || month > 12)
    throw new CheckoutVaultError("expiry month is not valid");
  const rawYear = typeof input.expYear === "number" ? input.expYear : Number(input.expYear);
  const year = rawYear < 100 ? 2000 + rawYear : rawYear;
  if (!Number.isInteger(year) || year < 2000 || year > 2100)
    throw new CheckoutVaultError("expiry year is not valid");
  // Month is when the card expires, so it is valid through the end of that month.
  const current = now.getFullYear() * 12 + now.getMonth();
  if (year * 12 + (month - 1) < current) throw new CheckoutVaultError("card has expired");
  const label = input.label?.trim();
  return {
    holder,
    number,
    expMonth: month,
    expYear: year,
    ...(label ? { label: label.slice(0, 80) } : {}),
  };
}

export function normalizeAddressInput(input: AddressInput): Omit<SavedAddress, "id" | "savedAt"> {
  const text = (value: string | undefined, field: string, max: number, required: boolean) => {
    const trimmed = value?.trim() ?? "";
    if (!trimmed) {
      if (required) throw new CheckoutVaultError(`${field} is required`);
      return undefined;
    }
    if (trimmed.length > max) throw new CheckoutVaultError(`${field} is too long`);
    return trimmed;
  };
  const name = text(input.name, "name", 120, true)!;
  const line1 = text(input.line1, "address line 1", 200, true)!;
  const line2 = text(input.line2, "address line 2", 200, false);
  const city = text(input.city, "city", 120, true)!;
  const region = text(input.region, "region", 120, false);
  const postalCode = text(input.postalCode, "postal code", 32, true)!;
  const country = text(input.country, "country", 120, true)!;
  const phone = text(input.phone, "phone", 40, false);
  const label = text(input.label, "label", 80, false);
  return {
    name,
    line1,
    ...(line2 ? { line2 } : {}),
    city,
    ...(region ? { region } : {}),
    postalCode,
    country,
    ...(phone ? { phone } : {}),
    ...(label ? { label } : {}),
  };
}

export function summarizeCard(card: SavedCard): SavedCardSummary {
  const brand = cardBrand(card.number);
  return {
    id: card.id,
    label: card.label ?? `${brand} ending ${card.number.slice(-4)}`,
    brand,
    holder: card.holder,
    last4: card.number.slice(-4),
    expMonth: card.expMonth,
    expYear: card.expYear,
    savedAt: card.savedAt,
  };
}

export function summarizeAddress(address: SavedAddress): SavedAddressSummary {
  return {
    id: address.id,
    label: address.label ?? `${address.name}, ${address.city}`,
    name: address.name,
    line1: address.line1,
    ...(address.line2 ? { line2: address.line2 } : {}),
    city: address.city,
    ...(address.region ? { region: address.region } : {}),
    postalCode: address.postalCode,
    country: address.country,
    savedAt: address.savedAt,
  };
}

export function createCheckoutVaultStore(ambleHome: string) {
  const directory = path.join(ambleHome, "checkout-vault");
  const keyPath = path.join(directory, "vault.key");
  const aad = (kind: "card" | "address", id: string) =>
    Buffer.from(`amble-checkout-vault:v1:${kind}:${id}`);
  const fileFor = (kind: "card" | "address", id: string) =>
    path.join(directory, `${kind}-${id}.enc`);

  function readBounded(file: string, limit: number): Buffer {
    if (lstatSync(file).isSymbolicLink() || statSync(file).size > limit) throw new Error("bounds");
    return readFileSync(file);
  }
  function key(create: boolean): Buffer {
    if (!existsSync(keyPath) && create) {
      ensurePrivateDirectory(directory);
      const temporary = path.join(directory, `.key-${randomUUID()}`);
      try {
        writePrivateFileAtomicSync(temporary, randomBytes(32), { ownerOnlyAcl: true });
        try {
          linkSync(temporary, keyPath);
        } catch (error) {
          if ((error as NodeJS.ErrnoException).code !== "EEXIST") throw error;
        }
      } finally {
        rmSync(temporary, { force: true });
      }
    }
    const bytes = readBounded(keyPath, 32);
    if (bytes.length !== 32) throw new Error("key");
    return bytes;
  }
  function decrypt<T>(kind: "card" | "address", id: string, schema: z.ZodType<T>): T | null {
    const file = fileFor(kind, id);
    if (!existsSync(file)) return null;
    const bytes = readBounded(file, 32768);
    if (bytes.length < 29) throw new Error("short");
    const decipher = createDecipheriv("aes-256-gcm", key(false), bytes.subarray(0, 12));
    decipher.setAAD(aad(kind, id));
    decipher.setAuthTag(bytes.subarray(12, 28));
    const plain = Buffer.concat([decipher.update(bytes.subarray(28)), decipher.final()]);
    const parsed = schema.parse(JSON.parse(plain.toString("utf8")));
    if ((parsed as { id?: string }).id !== id) throw new Error("id");
    return parsed;
  }
  function encrypt(kind: "card" | "address", id: string, value: unknown): void {
    const iv = randomBytes(12);
    const cipher = createCipheriv("aes-256-gcm", key(true), iv);
    cipher.setAAD(aad(kind, id));
    const encrypted = Buffer.concat([
      cipher.update(JSON.stringify(value), "utf8"),
      cipher.final(),
    ]);
    writePrivateFileAtomicSync(
      fileFor(kind, id),
      Buffer.concat([iv, cipher.getAuthTag(), encrypted]),
      { ownerOnlyAcl: true },
    );
  }
  function ids(kind: "card" | "address"): string[] {
    if (!existsSync(directory)) return [];
    const prefix = `${kind}-`;
    return readdirSync(directory)
      .filter((name) => name.startsWith(prefix) && name.endsWith(".enc"))
      .map((name) => name.slice(prefix.length, -".enc".length));
  }
  function readAllCards(): SavedCard[] {
    const out: SavedCard[] = [];
    for (const id of ids("card")) {
      try {
        const card = decrypt("card", id, CardSchema);
        if (card) out.push(card);
      } catch {
        // Skip an unreadable record.
      }
    }
    return out;
  }
  function readAllAddresses(): SavedAddress[] {
    const out: SavedAddress[] = [];
    for (const id of ids("address")) {
      try {
        const address = decrypt("address", id, AddressSchema);
        if (address) out.push(address);
      } catch {
        // Skip an unreadable record.
      }
    }
    return out;
  }

  return {
    readCard(id: string): SavedCard | null {
      if (!/^[0-9a-f-]{36}$/i.test(id)) return null;
      try {
        return decrypt("card", id, CardSchema);
      } catch {
        return null;
      }
    },
    readAddress(id: string): SavedAddress | null {
      if (!/^[0-9a-f-]{36}$/i.test(id)) return null;
      try {
        return decrypt("address", id, AddressSchema);
      } catch {
        return null;
      }
    },
    saveCard(input: CardInput, now = new Date()): SavedCardSummary {
      const normalized = normalizeCardInput(input, now);
      const existing = readAllCards().find(
        (card) =>
          card.number === normalized.number &&
          card.expMonth === normalized.expMonth &&
          card.expYear === normalized.expYear &&
          card.holder === normalized.holder,
      );
      const id = existing?.id ?? randomUUID();
      const record = CardSchema.parse({
        id,
        ...normalized,
        savedAt: existing?.savedAt ?? now.toISOString(),
      });
      encrypt("card", id, record);
      return summarizeCard(record);
    },
    saveAddress(input: AddressInput, now = new Date()): SavedAddressSummary {
      const normalized = normalizeAddressInput(input);
      const existing = readAllAddresses().find(
        (address) =>
          address.name === normalized.name &&
          address.line1 === normalized.line1 &&
          address.line2 === normalized.line2 &&
          address.city === normalized.city &&
          address.region === normalized.region &&
          address.postalCode === normalized.postalCode &&
          address.country === normalized.country &&
          address.phone === normalized.phone,
      );
      const id = existing?.id ?? randomUUID();
      const record = AddressSchema.parse({
        id,
        ...normalized,
        savedAt: existing?.savedAt ?? now.toISOString(),
      });
      encrypt("address", id, record);
      return summarizeAddress(record);
    },
    removeCard(id: string): void {
      if (/^[0-9a-f-]{36}$/i.test(id)) rmSync(fileFor("card", id), { force: true });
    },
    removeAddress(id: string): void {
      if (/^[0-9a-f-]{36}$/i.test(id)) rmSync(fileFor("address", id), { force: true });
    },
    listCards(): SavedCardSummary[] {
      return readAllCards()
        .map(summarizeCard)
        .sort((a, b) => b.savedAt.localeCompare(a.savedAt))
        .slice(0, MAX_ENTRIES_PER_KIND);
    },
    listAddresses(): SavedAddressSummary[] {
      return readAllAddresses()
        .map(summarizeAddress)
        .sort((a, b) => b.savedAt.localeCompare(a.savedAt))
        .slice(0, MAX_ENTRIES_PER_KIND);
    },
  };
}
export type CheckoutVaultStore = ReturnType<typeof createCheckoutVaultStore>;

/** One-use claim ledger: written before private entry and never replaying an uncertain fill. */
const ClaimSchema = z.object({
  id: z.string().uuid(),
  kind: z.enum(["card", "address"]),
  agentId: z.string(),
  origin: z.string(),
  status: z.enum(["claimed", "entered", "submitted", "uncertain", "failed", "cancelled"]),
  createdAt: z.string().datetime(),
  updatedAt: z.string().datetime(),
  merchant: z.string().max(200).optional(),
  amountUsd: z.number().nonnegative().optional(),
});
export type VaultClaim = z.infer<typeof ClaimSchema>;
const ClaimsFileSchema = z.object({ claims: z.array(ClaimSchema).max(500) });

export function createClaimLedger(ambleHome: string) {
  const directory = path.join(ambleHome, "checkout-vault");
  const filePath = path.join(directory, "claims.json");
  let claims: VaultClaim[] = [];
  const load = () => {
    try {
      claims = ClaimsFileSchema.parse(JSON.parse(readFileSync(filePath, "utf8"))).claims;
    } catch {
      claims = [];
    }
  };
  const save = () => {
    const trimmed = claims.slice(-400);
    ensurePrivateDirectory(directory);
    writePrivateFileAtomicSync(filePath, JSON.stringify({ claims: trimmed }), {
      ownerOnlyAcl: true,
    });
    claims = trimmed;
  };
  load();
  return {
    create(input: {
      kind: "card" | "address";
      agentId: string;
      origin: string;
      merchant?: string;
      amountUsd?: number;
      now?: Date;
    }): VaultClaim {
      const now = (input.now ?? new Date()).toISOString();
      const claim = ClaimSchema.parse({
        id: randomUUID(),
        kind: input.kind,
        agentId: input.agentId,
        origin: input.origin,
        status: "claimed",
        createdAt: now,
        updatedAt: now,
        ...(input.merchant ? { merchant: input.merchant.slice(0, 200) } : {}),
        ...(typeof input.amountUsd === "number" && Number.isFinite(input.amountUsd)
          ? { amountUsd: input.amountUsd }
          : {}),
      });
      claims.push(claim);
      save();
      return claim;
    },
    transition(id: string, status: VaultClaim["status"]): VaultClaim | null {
      const claim = claims.find((entry) => entry.id === id);
      if (!claim) return null;
      claim.status = status;
      claim.updatedAt = new Date().toISOString();
      save();
      return claim;
    },
    get(id: string): VaultClaim | null {
      return claims.find((entry) => entry.id === id) ?? null;
    },
  };
}
export type ClaimLedger = ReturnType<typeof createClaimLedger>;
// Kept for callers that want a stable digest of a card record without storing the number.
export function cardFingerprint(card: Pick<SavedCard, "number" | "expMonth" | "expYear" | "holder">): string {
  return createHash("sha256")
    .update(`${card.number}|${card.expMonth}|${card.expYear}|${card.holder}`)
    .digest("hex");
}
