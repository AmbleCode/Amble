import type { BrowserToolsBroker } from "../../../server/browser-tools/broker.js";
import { canonicalOrigin } from "../site-logins/origin.js";
import type { FillContext } from "../site-logins/fill.js";
import type { SavedAddress, SavedCard } from "./store.js";
export type SavedAddressFields = Omit<SavedAddress, "id" | "savedAt">;

// Page fields are located by their visible labels; nothing is submitted automatically, so the
// person still approves the site's own Pay/Place order press through the browser press guard.

export type CheckoutFillFailure =
  | "origin_mismatch"
  | "browser_unavailable"
  | "no_checkout_form"
  | "fill_failed";

export type CheckoutFillOutcome =
  | { ok: true; filled: string[] }
  | { ok: false; reason: CheckoutFillFailure; partial: boolean };

interface Field {
  ref: string;
  label: string;
}

const TEXTBOX_LINE = /-\s+textbox\b[^\n]*?\[(?:[^\]\n]*\s)?ref=@?(e\d+)\]/;
const LABEL = /"([^"]*)"/;

function parseFields(snapshot: string): Field[] {
  const fields: Field[] = [];
  for (const line of snapshot.split("\n")) {
    const match = TEXTBOX_LINE.exec(line);
    if (match) fields.push({ ref: `@${match[1]!}`, label: LABEL.exec(line)?.[1] ?? "" });
  }
  return fields;
}

type Broker = Pick<BrowserToolsBroker, "execute">;

function runBroker(
  broker: Broker,
  context: FillContext,
  command: Parameters<Broker["execute"]>[0]["command"],
) {
  return broker.execute({
    agentId: context.agentId,
    ...(context.cwd ? { cwd: context.cwd } : {}),
    ...(context.workspaceId ? { workspaceId: context.workspaceId } : {}),
    command,
  });
}

async function snapshotFields(
  broker: Broker,
  context: FillContext,
  origin: string,
): Promise<{ fields: Field[] } | { reason: CheckoutFillFailure }> {
  const payload = await runBroker(broker, context, {
    command: "snapshot",
    args: { browserId: context.browserId },
  });
  if (!payload.ok || payload.result.command !== "snapshot")
    return { reason: "browser_unavailable" };
  if (canonicalOrigin(payload.result.url) !== origin) return { reason: "origin_mismatch" };
  return { fields: parseFields(payload.result.snapshot) };
}

async function fillFields(options: {
  broker: Broker;
  context: FillContext;
  origin: string;
  entries: Array<{ field: Field; value: string }>;
}): Promise<CheckoutFillOutcome> {
  const { broker, context, origin } = options;
  const filled: string[] = [];
  for (const { field, value } of options.entries) {
    // The tab can move between the snapshot and a write; the origin is re-read before each fill.
    const state = await snapshotFields(broker, context, origin);
    if ("reason" in state) return { ok: false, reason: state.reason, partial: filled.length > 0 };
    const payload = await runBroker(broker, context, {
      command: "fill",
      args: { browserId: context.browserId, ref: field.ref, value },
    });
    if (!payload.ok) return { ok: false, reason: "fill_failed", partial: filled.length > 0 };
    filled.push(field.label || field.ref);
  }
  return { ok: true, filled };
}

const CARD_NUMBER_LABEL =
  /card\s*(number|no\.?|num)|credit\s*card|debit\s*card|cc-?num|^number on card$/i;
const CARD_EXPIRY_LABEL = /expir|valid.?thru|mm\s*\/\s*yy|mm\s*yy/i;
const CARD_MONTH_LABEL = /(expir|expiry|expiration).*month|month.*(expir|expiry|expiration)|^mm$/i;
const CARD_YEAR_LABEL =
  /(expir|expiry|expiration).*year|year.*(expir|expiry|expiration)|^yy(yy)?$/i;
const CARD_CVC_LABEL = /cvv|cvc|csc|security\s*code|card\s*code/i;
const CARD_HOLDER_LABEL = /name on card|card\s*holder|cardholder|holder name/i;

function pickUnused(
  fields: readonly Field[],
  used: Set<Field>,
  pattern: RegExp,
): Field | undefined {
  const field = fields.find((entry) => !used.has(entry) && pattern.test(entry.label));
  if (field) used.add(field);
  return field;
}

/**
 * Fills the checkout page's card fields from a saved or newly entered card. The CVV is supplied
 * separately for this fill and is never stored. No button is pressed.
 */
export async function fillCard(options: {
  broker: Broker;
  context: FillContext;
  origin: string;
  card: Pick<SavedCard, "number" | "holder" | "expMonth" | "expYear">;
  cvv: string;
}): Promise<CheckoutFillOutcome> {
  const { broker, context, origin, card, cvv } = options;
  const state = await snapshotFields(broker, context, origin);
  if ("reason" in state) return { ok: false, reason: state.reason, partial: false };
  const used = new Set<Field>();
  const number = pickUnused(state.fields, used, CARD_NUMBER_LABEL);
  const month = pickUnused(state.fields, used, CARD_MONTH_LABEL);
  const year = pickUnused(state.fields, used, CARD_YEAR_LABEL);
  const combined = month && year ? undefined : pickUnused(state.fields, used, CARD_EXPIRY_LABEL);
  const cvc = pickUnused(state.fields, used, CARD_CVC_LABEL);
  const holder = pickUnused(state.fields, used, CARD_HOLDER_LABEL);
  if (!number || !cvc || (!combined && !(month && year))) {
    return { ok: false, reason: "no_checkout_form", partial: false };
  }
  const monthText = String(card.expMonth).padStart(2, "0");
  const entries: Array<{ field: Field; value: string }> = [{ field: number, value: card.number }];
  if (month && year) {
    entries.push({ field: month, value: monthText });
    const yearLabel = year.label;
    const yearValue =
      /^yy$/i.test(yearLabel.trim()) || (/\byy\b/i.test(yearLabel) && !/yyyy/i.test(yearLabel));
    entries.push({
      field: year,
      value: yearValue ? String(card.expYear % 100).padStart(2, "0") : String(card.expYear),
    });
  } else if (combined) {
    entries.push({
      field: combined,
      value: `${monthText}/${String(card.expYear % 100).padStart(2, "0")}`,
    });
  }
  if (holder) entries.push({ field: holder, value: card.holder });
  entries.push({ field: cvc, value: cvv });
  return fillFields({ broker, context, origin, entries });
}

const ADDRESS_NAME_LABEL = /full name|recipient|ship to|^name$/i;
const ADDRESS_LINE1_LABEL =
  /address\s*(line)?\s*1\b|^address$|^address line$|street(?:\s*address)?|^street$|^addr(ess)?$/i;
const ADDRESS_LINE2_LABEL = /address\s*(line)?\s*2\b|apt|apartment|suite|unit|floor/i;
const ADDRESS_CITY_LABEL = /city|town|locality/i;
const ADDRESS_REGION_LABEL = /state|province|region|county/i;
const ADDRESS_POSTAL_LABEL = /zip|postal|postcode/i;
const ADDRESS_COUNTRY_LABEL = /country/i;
const ADDRESS_PHONE_LABEL = /phone|mobile|tel/i;

/** Fills the page's shipping/address fields. No button is pressed. */
export async function fillAddress(options: {
  broker: Broker;
  context: FillContext;
  origin: string;
  address: Omit<SavedAddress, "id" | "savedAt">;
}): Promise<CheckoutFillOutcome> {
  const { broker, context, origin, address } = options;
  const state = await snapshotFields(broker, context, origin);
  if ("reason" in state) return { ok: false, reason: state.reason, partial: false };
  const used = new Set<Field>();
  const name = pickUnused(state.fields, used, ADDRESS_NAME_LABEL);
  const line1 = pickUnused(state.fields, used, ADDRESS_LINE1_LABEL);
  const line2 = pickUnused(state.fields, used, ADDRESS_LINE2_LABEL);
  const city = pickUnused(state.fields, used, ADDRESS_CITY_LABEL);
  const region = pickUnused(state.fields, used, ADDRESS_REGION_LABEL);
  const postal = pickUnused(state.fields, used, ADDRESS_POSTAL_LABEL);
  const country = pickUnused(state.fields, used, ADDRESS_COUNTRY_LABEL);
  const phone = pickUnused(state.fields, used, ADDRESS_PHONE_LABEL);
  if (!line1 || (!city && !postal)) {
    return { ok: false, reason: "no_checkout_form", partial: false };
  }
  const entries: Array<{ field: Field; value: string }> = [];
  if (name) entries.push({ field: name, value: address.name });
  if (line1) entries.push({ field: line1, value: address.line1 });
  if (line2 && address.line2) entries.push({ field: line2, value: address.line2 });
  if (city) entries.push({ field: city, value: address.city });
  if (region && address.region) entries.push({ field: region, value: address.region });
  if (postal) entries.push({ field: postal, value: address.postalCode });
  if (country) entries.push({ field: country, value: address.country });
  if (phone && address.phone) entries.push({ field: phone, value: address.phone });
  return fillFields({ broker, context, origin, entries });
}
