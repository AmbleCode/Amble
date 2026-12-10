import { z } from "zod";
import {
  CONTENT_MAX_ITEMS,
  textOutcome,
  type ContentRequest,
  type ConnectionsReadOutcome,
} from "../content.js";
import {
  asCollection,
  asRecord,
  doubleQuoted,
  graphGet,
  joinBlocks,
  joinLines,
  parseParams,
  readArray,
  readString,
  resolveLimit,
  take,
  type MicrosoftAdapterPart,
} from "./shared.js";

const SEARCH_CONTACTS = z
  .object({
    query: z.string().min(1).max(256),
    maxResults: z.number().int().min(1).max(CONTENT_MAX_ITEMS).optional(),
  })
  .strict();

const GET_CONTACT = z
  .object({
    contactId: z.string().min(1).max(2048),
  })
  .strict();

function renderEmails(contact: Record<string, unknown>): string[] {
  const addresses = readArray(contact, "emailAddresses") ?? [];
  return addresses
    .map((address) => readString(address, "address"))
    .filter((address): address is string => typeof address === "string" && address.length > 0);
}

function renderPhones(contact: Record<string, unknown>): string[] {
  const phones = readArray(contact, "phoneNumbers") ?? [];
  return phones
    .map((phone) => readString(phone, "number"))
    .filter((number): number is string => typeof number === "string" && number.length > 0);
}

function renderContact(contact: Record<string, unknown>): string {
  const displayName = readString(contact, "displayName") ?? "(unnamed contact)";
  const lines = [displayName];
  const emails = renderEmails(contact);
  if (emails.length > 0) lines.push(`Email: ${emails.join(", ")}`);
  const phones = renderPhones(contact);
  if (phones.length > 0) lines.push(`Phone: ${phones.join(", ")}`);
  const company = readString(contact, "companyName");
  if (company) lines.push(`Company: ${company}`);
  const id = readString(contact, "id");
  if (id) lines.push(`Id: ${id}`);
  return joinLines(lines);
}

async function searchContacts(request: ContentRequest): Promise<ConnectionsReadOutcome> {
  const { query, maxResults } = parseParams(SEARCH_CONTACTS, request.params);
  const limit = resolveLimit(maxResults);
  const payload = await graphGet(
    request,
    `/me/contacts?$search=${encodeURIComponent(doubleQuoted(query))}&$top=${limit}` +
      "&$select=id,displayName,emailAddresses,phoneNumbers",
  );
  const contacts = take(asCollection(payload), limit);
  const text =
    contacts.length > 0
      ? joinBlocks(contacts.map((contact) => renderContact(contact)))
      : "No contacts matched that search.";
  return textOutcome({
    providerId: request.providerId,
    operation: request.operation,
    title: `Contacts: ${query}`,
    text,
  });
}

async function getContact(request: ContentRequest): Promise<ConnectionsReadOutcome> {
  const { contactId } = parseParams(GET_CONTACT, request.params);
  const payload = await graphGet(request, `/me/contacts/${encodeURIComponent(contactId)}`);
  const contact = asRecord(payload);
  const displayName = readString(contact, "displayName") ?? "(unnamed contact)";
  return textOutcome({
    providerId: request.providerId,
    operation: request.operation,
    title: displayName,
    text: renderContact(contact),
  });
}

export const CONTACTS: MicrosoftAdapterPart = {
  providerIds: ["microsoft-contacts"],
  operations: {
    search_contacts: SEARCH_CONTACTS,
    get_contact: GET_CONTACT,
  },
  handlers: {
    search_contacts: searchContacts,
    get_contact: getContact,
  },
};
