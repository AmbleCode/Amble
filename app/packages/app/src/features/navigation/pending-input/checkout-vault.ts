import type {
  AgentPermissionAction,
  AgentPermissionRequest,
  AgentPermissionResponse,
} from "@getpaseo/protocol/agent-types";

export const CHECKOUT_VAULT_METADATA_KEY = "ambleCheckoutVault";

export type CheckoutKind = "card" | "address";

export interface SavedCardPrompt {
  id: string;
  label: string;
  brand: string;
  holder: string;
  last4: string;
  expMonth: number;
  expYear: number;
}

export interface SavedAddressPrompt {
  id: string;
  label: string;
  name: string;
  line1: string;
  line2?: string;
  city: string;
  region?: string;
  postalCode: string;
  country: string;
}

export interface CheckoutVaultPrompt {
  kind: CheckoutKind;
  host: string;
  origin: string;
  reason: string | null;
  merchant: string | null;
  amountUsd: number | null;
  notice: string | null;
  savedCards: SavedCardPrompt[];
  savedAddresses: SavedAddressPrompt[];
  submit: AgentPermissionAction;
  dismiss: AgentPermissionAction | null;
}

const MAX_TEXT = 512;

function readString(
  record: Record<string, unknown>,
  key: string,
  max = MAX_TEXT,
): string | undefined {
  const value = record[key];
  if (typeof value !== "string") return undefined;
  const trimmed = value.trim();
  return trimmed && trimmed.length <= max ? trimmed : undefined;
}

function parseSavedCards(value: unknown): SavedCardPrompt[] {
  if (!Array.isArray(value)) return [];
  const cards: SavedCardPrompt[] = [];
  for (const entry of value) {
    if (!entry || typeof entry !== "object") continue;
    const record = entry as Record<string, unknown>;
    if (
      typeof record.id !== "string" ||
      typeof record.label !== "string" ||
      typeof record.brand !== "string" ||
      typeof record.holder !== "string" ||
      typeof record.last4 !== "string" ||
      typeof record.expMonth !== "number" ||
      typeof record.expYear !== "number"
    )
      continue;
    cards.push({
      id: record.id,
      label: record.label,
      brand: record.brand,
      holder: record.holder,
      last4: record.last4,
      expMonth: record.expMonth,
      expYear: record.expYear,
    });
  }
  return cards;
}

function parseSavedAddresses(value: unknown): SavedAddressPrompt[] {
  if (!Array.isArray(value)) return [];
  const addresses: SavedAddressPrompt[] = [];
  for (const entry of value) {
    if (!entry || typeof entry !== "object") continue;
    const record = entry as Record<string, unknown>;
    if (
      typeof record.id !== "string" ||
      typeof record.label !== "string" ||
      typeof record.name !== "string" ||
      typeof record.line1 !== "string" ||
      typeof record.city !== "string" ||
      typeof record.postalCode !== "string" ||
      typeof record.country !== "string"
    )
      continue;
    addresses.push({
      id: record.id,
      label: record.label,
      name: record.name,
      line1: record.line1,
      ...(typeof record.line2 === "string" ? { line2: record.line2 } : {}),
      city: record.city,
      ...(typeof record.region === "string" ? { region: record.region } : {}),
      postalCode: record.postalCode,
      country: record.country,
    });
  }
  return addresses;
}

/** The host's private checkout card: saved summaries only, never card numbers or CVVs. */
export function parseCheckoutVaultPrompt(
  request: AgentPermissionRequest,
): CheckoutVaultPrompt | null {
  const meta = request.metadata?.[CHECKOUT_VAULT_METADATA_KEY];
  if (typeof meta !== "object" || meta === null) return null;
  const record = meta as Record<string, unknown>;
  if (record.step !== "details" || (record.kind !== "card" && record.kind !== "address"))
    return null;
  const host = readString(record, "host", 255);
  const origin = readString(record, "origin", 512);
  if (!host || !origin) return null;
  const actions = request.actions ?? [];
  const submit = actions.find((action) => action.id === "submit");
  if (!submit) return null;
  const amount = record.amountUsd;
  return {
    kind: record.kind,
    host,
    origin,
    reason: readString(record, "reason", 200) ?? null,
    merchant: readString(record, "merchant", 200) ?? null,
    amountUsd: typeof amount === "number" && Number.isFinite(amount) && amount >= 0 ? amount : null,
    notice: readString(record, "notice", 1000) ?? null,
    savedCards: parseSavedCards(record.savedCards),
    savedAddresses: parseSavedAddresses(record.savedAddresses),
    submit,
    dismiss: actions.find((action) => action.id === "dismiss") ?? null,
  };
}

export interface NewCardDetails {
  number: string;
  holder: string;
  expMonth: string;
  expYear: string;
  cvv: string;
  label?: string;
  save: boolean;
}

export interface NewAddressDetails {
  name: string;
  line1: string;
  line2?: string;
  city: string;
  region?: string;
  postalCode: string;
  country: string;
  phone?: string;
  label?: string;
  save: boolean;
}

function cvvOk(value: string): boolean {
  return /^\d{3,4}$/.test(value.trim());
}

export function buildSavedCardResponse(input: {
  cardId: string;
  cvv: string;
}): AgentPermissionResponse | null {
  if (!input.cardId || !cvvOk(input.cvv)) return null;
  return {
    behavior: "allow",
    selectedActionId: "submit",
    updatedInput: { cardId: input.cardId, cvv: input.cvv.trim() },
  };
}

export function buildNewCardResponse(input: NewCardDetails): AgentPermissionResponse | null {
  const number = input.number.replace(/[\s-]/g, "");
  const holder = input.holder.trim();
  const expMonth = input.expMonth.trim();
  const expYear = input.expYear.trim();
  if (
    !/^\d{12,19}$/.test(number) ||
    !holder ||
    !/^\d{1,2}$/.test(expMonth) ||
    !/^\d{2,4}$/.test(expYear)
  )
    return null;
  if (!cvvOk(input.cvv)) return null;
  return {
    behavior: "allow",
    selectedActionId: "submit",
    updatedInput: {
      number,
      holder,
      expMonth,
      expYear,
      cvv: input.cvv.trim(),
      ...(input.label?.trim() ? { label: input.label.trim() } : {}),
      ...(input.save ? { save: true } : {}),
    },
  };
}

export function buildSavedAddressResponse(input: { addressId: string }): AgentPermissionResponse {
  return {
    behavior: "allow",
    selectedActionId: "submit",
    updatedInput: { addressId: input.addressId },
  };
}

export function buildNewAddressResponse(input: NewAddressDetails): AgentPermissionResponse | null {
  const required = [input.name, input.line1, input.city, input.postalCode, input.country].map(
    (value) => value.trim(),
  );
  if (required.some((value) => !value)) return null;
  const optional = (value: string | undefined) => (value?.trim() ? { value: value.trim() } : null);
  const line2 = optional(input.line2);
  const region = optional(input.region);
  const phone = optional(input.phone);
  const label = optional(input.label);
  return {
    behavior: "allow",
    selectedActionId: "submit",
    updatedInput: {
      name: required[0],
      line1: required[1],
      city: required[2],
      postalCode: required[3],
      country: required[4],
      ...(line2 ? { line2: line2.value } : {}),
      ...(region ? { region: region.value } : {}),
      ...(phone ? { phone: phone.value } : {}),
      ...(label ? { label: label.value } : {}),
      ...(input.save ? { save: true } : {}),
    },
  };
}

export function buildCheckoutDismiss(): AgentPermissionResponse {
  return { behavior: "deny", selectedActionId: "dismiss" };
}
