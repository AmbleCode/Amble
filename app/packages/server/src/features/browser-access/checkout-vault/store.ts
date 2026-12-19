import { createCipheriv, createDecipheriv, createHash, randomBytes, randomUUID } from "node:crypto";
import { link, lstat, readFile, readdir, rm, stat } from "node:fs/promises";
import path from "node:path";
import { z } from "zod";
import { writePrivateFileAtomic } from "../../../server/private-files.js";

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
export interface SavedCardSummary {
  id: string;
  label: string;
  brand: string;
  holder: string;
  last4: string;
  expMonth: number;
  expYear: number;
  savedAt: string;
}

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
export interface SavedAddressSummary {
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
}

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
  if (number.startsWith("4")) return "Visa";
  if (/^3[47]/.test(number)) return "Amex";
  if (/^5[1-5]/.test(number) || /^2(22[1-9]|2[3-9]\d|[3-6]\d\d|7[01]\d|720)/.test(number))
    return "Mastercard";
  if (/^(6011|65|64[4-9])/.test(number)) return "Discover";
  return "Card";
}

export function normalizeCardInput(
  input: CardInput,
  now = new Date(),
): Omit<SavedCard, "id" | "savedAt"> {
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

/** Runs tasks one at a time, so a later write can never be overtaken by an earlier one. */
function createQueue() {
  let tail: Promise<unknown> = Promise.resolve();
  return <T>(task: () => Promise<T>): Promise<T> => {
    const next = tail.then(task, task);
    tail = next;
    return next;
  };
}

export function createCheckoutVaultStore(ambleHome: string) {
  const directory = path.join(ambleHome, "checkout-vault");
  const keyPath = path.join(directory, "vault.key");
  const aad = (kind: "card" | "address", id: string) =>
    Buffer.from(`amble-checkout-vault:v1:${kind}:${id}`);
  const fileFor = (kind: "card" | "address", id: string) =>
    path.join(directory, `${kind}-${id}.enc`);
  // Saves and removals are serialized: a save deduplicates against what is on disk.
  const exclusive = createQueue();

  const exists = (file: string): Promise<boolean> =>
    stat(file).then(
      () => true,
      () => false,
    );
  async function readBounded(file: string, limit: number): Promise<Buffer> {
    if ((await lstat(file)).isSymbolicLink() || (await stat(file)).size > limit)
      throw new Error("bounds");
    return readFile(file);
  }
  async function createKey(): Promise<void> {
    const temporary = path.join(directory, `.key-${randomUUID()}`);
    try {
      await writePrivateFileAtomic(temporary, randomBytes(32), { ownerOnlyAcl: true });
      try {
        await link(temporary, keyPath);
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code !== "EEXIST") throw error;
      }
    } finally {
      await rm(temporary, { force: true });
    }
  }
  async function key(create: boolean): Promise<Buffer> {
    if (create && !(await exists(keyPath))) await createKey();
    const bytes = await readBounded(keyPath, 32);
    if (bytes.length !== 32) throw new Error("key");
    return bytes;
  }
  async function decrypt<T>(
    kind: "card" | "address",
    id: string,
    schema: z.ZodType<T>,
  ): Promise<T | null> {
    const file = fileFor(kind, id);
    if (!(await exists(file))) return null;
    const bytes = await readBounded(file, 32768);
    if (bytes.length < 29) throw new Error("short");
    const decipher = createDecipheriv("aes-256-gcm", await key(false), bytes.subarray(0, 12));
    decipher.setAAD(aad(kind, id));
    decipher.setAuthTag(bytes.subarray(12, 28));
    const plain = Buffer.concat([decipher.update(bytes.subarray(28)), decipher.final()]);
    const parsed = schema.parse(JSON.parse(plain.toString("utf8")));
    if ((parsed as { id?: string }).id !== id) throw new Error("id");
    return parsed;
  }
  async function encrypt(kind: "card" | "address", id: string, value: unknown): Promise<void> {
    const iv = randomBytes(12);
    const cipher = createCipheriv("aes-256-gcm", await key(true), iv);
    cipher.setAAD(aad(kind, id));
    const encrypted = Buffer.concat([cipher.update(JSON.stringify(value), "utf8"), cipher.final()]);
    await writePrivateFileAtomic(
      fileFor(kind, id),
      Buffer.concat([iv, cipher.getAuthTag(), encrypted]),
      { ownerOnlyAcl: true },
    );
  }
  async function ids(kind: "card" | "address"): Promise<string[]> {
    if (!(await exists(directory))) return [];
    const prefix = `${kind}-`;
    return (await readdir(directory))
      .filter((name) => name.startsWith(prefix) && name.endsWith(".enc"))
      .map((name) => name.slice(prefix.length, -".enc".length));
  }
  /** An unreadable record reads as absent. */
  async function readRecord<T>(
    kind: "card" | "address",
    id: string,
    schema: z.ZodType<T>,
  ): Promise<T | null> {
    try {
      return await decrypt(kind, id, schema);
    } catch {
      return null;
    }
  }
  async function readAll<T>(kind: "card" | "address", schema: z.ZodType<T>): Promise<T[]> {
    const records = await Promise.all((await ids(kind)).map((id) => readRecord(kind, id, schema)));
    return records.filter((record): record is Awaited<T> => record !== null);
  }
  const remove = (kind: "card" | "address", id: string): Promise<void> =>
    exclusive(async () => {
      if (/^[0-9a-f-]{36}$/i.test(id)) await rm(fileFor(kind, id), { force: true });
    });

  return {
    async readCard(id: string): Promise<SavedCard | null> {
      if (!/^[0-9a-f-]{36}$/i.test(id)) return null;
      return readRecord("card", id, CardSchema);
    },
    async readAddress(id: string): Promise<SavedAddress | null> {
      if (!/^[0-9a-f-]{36}$/i.test(id)) return null;
      return readRecord("address", id, AddressSchema);
    },
    async saveCard(input: CardInput, now = new Date()): Promise<SavedCardSummary> {
      const normalized = normalizeCardInput(input, now);
      return exclusive(async () => {
        const existing = (await readAll("card", CardSchema)).find(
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
        await encrypt("card", id, record);
        return summarizeCard(record);
      });
    },
    async saveAddress(input: AddressInput, now = new Date()): Promise<SavedAddressSummary> {
      const normalized = normalizeAddressInput(input);
      return exclusive(async () => {
        const existing = (await readAll("address", AddressSchema)).find(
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
        await encrypt("address", id, record);
        return summarizeAddress(record);
      });
    },
    removeCard(id: string): Promise<void> {
      return remove("card", id);
    },
    removeAddress(id: string): Promise<void> {
      return remove("address", id);
    },
    async listCards(): Promise<SavedCardSummary[]> {
      return (await readAll("card", CardSchema))
        .map(summarizeCard)
        .sort((a, b) => b.savedAt.localeCompare(a.savedAt))
        .slice(0, MAX_ENTRIES_PER_KIND);
    },
    async listAddresses(): Promise<SavedAddressSummary[]> {
      return (await readAll("address", AddressSchema))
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
  const load = async () => {
    try {
      claims = ClaimsFileSchema.parse(JSON.parse(await readFile(filePath, "utf8"))).claims;
    } catch {
      claims = [];
    }
  };
  const save = async () => {
    const trimmed = claims.slice(-400);
    await writePrivateFileAtomic(filePath, JSON.stringify({ claims: trimmed }), {
      ownerOnlyAcl: true,
    });
    claims = trimmed;
  };
  // Changes queue behind the initial load and each other, so writes land in order.
  const exclusive = createQueue();
  const loaded = exclusive(load);
  return {
    async create(input: {
      kind: "card" | "address";
      agentId: string;
      origin: string;
      merchant?: string;
      amountUsd?: number;
      now?: Date;
    }): Promise<VaultClaim> {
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
      return exclusive(async () => {
        claims.push(claim);
        await save();
        return claim;
      });
    },
    transition(id: string, status: VaultClaim["status"]): Promise<VaultClaim | null> {
      return exclusive(async () => {
        const claim = claims.find((entry) => entry.id === id);
        if (!claim) return null;
        claim.status = status;
        claim.updatedAt = new Date().toISOString();
        await save();
        return claim;
      });
    },
    async get(id: string): Promise<VaultClaim | null> {
      await loaded;
      return claims.find((entry) => entry.id === id) ?? null;
    },
  };
}
export type ClaimLedger = ReturnType<typeof createClaimLedger>;
// Kept for callers that want a stable digest of a card record without storing the number.
export function cardFingerprint(
  card: Pick<SavedCard, "number" | "expMonth" | "expYear" | "holder">,
): string {
  return createHash("sha256")
    .update(`${card.number}|${card.expMonth}|${card.expYear}|${card.holder}`)
    .digest("hex");
}
