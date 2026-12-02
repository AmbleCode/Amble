import { z } from "zod";
import {
  CONTENT_MAX_ITEMS,
  fetchJson,
  textOutcome,
  type ConnectionsReadOutcome,
} from "../content.js";
import {
  limitItems,
  parseResponse,
  type GoogleExecuteContext,
  type GoogleService,
} from "./shared.js";

const PEOPLE_API = "https://people.googleapis.com/v1";
const READ_MASK = "names,emailAddresses,phoneNumbers";

const SearchContactsParamsSchema = z.strictObject({
  query: z.string().min(1).max(256),
  maxResults: z.number().int().min(1).max(CONTENT_MAX_ITEMS).optional(),
});

const GetContactParamsSchema = z.strictObject({
  resourceName: z
    .string()
    .min(1)
    .max(256)
    .regex(/^people\/[A-Za-z0-9_-]+$/),
});

const PersonSchema = z.object({
  resourceName: z.string().optional(),
  names: z.array(z.object({ displayName: z.string().optional() })).optional(),
  emailAddresses: z.array(z.object({ value: z.string().optional() })).optional(),
  phoneNumbers: z.array(z.object({ value: z.string().optional() })).optional(),
});

const SearchContactsSchema = z.object({
  results: z.array(z.object({ person: PersonSchema.optional() })).optional(),
});

type Person = z.infer<typeof PersonSchema>;

function renderPerson(person: Person): string {
  const lines = [`Name: ${person.names?.[0]?.displayName ?? "(unnamed)"}`];
  for (const email of person.emailAddresses ?? []) {
    if (email.value) lines.push(`Email: ${email.value}`);
  }
  for (const phone of person.phoneNumbers ?? []) {
    if (phone.value) lines.push(`Phone: ${phone.value}`);
  }
  if (person.resourceName) lines.push(`ID: ${person.resourceName}`);
  return lines.join("\n");
}

async function searchContacts(context: GoogleExecuteContext): Promise<ConnectionsReadOutcome> {
  const params = SearchContactsParamsSchema.parse(context.params);
  const limit = Math.min(params.maxResults ?? CONTENT_MAX_ITEMS, CONTENT_MAX_ITEMS);
  const query = new URLSearchParams({
    query: params.query,
    readMask: READ_MASK,
    pageSize: String(limit),
  });
  const found = parseResponse(
    SearchContactsSchema,
    await fetchJson(
      context.fetchImpl,
      `${PEOPLE_API}/people:searchContacts?${query.toString()}`,
      context.accessToken,
      context.signal,
    ),
  );
  const people = limitItems(found.results ?? [])
    .slice(0, limit)
    .flatMap((result) => (result.person ? [result.person] : []));
  return textOutcome({
    providerId: "google-contacts",
    operation: "search_contacts",
    title: `Contacts: ${params.query}`,
    text:
      people.length === 0
        ? "No contacts matched that search."
        : people.map((person) => renderPerson(person)).join("\n\n"),
  });
}

async function getContact(context: GoogleExecuteContext): Promise<ConnectionsReadOutcome> {
  const params = GetContactParamsSchema.parse(context.params);
  const personId = params.resourceName.slice("people/".length);
  const person = parseResponse(
    PersonSchema,
    await fetchJson(
      context.fetchImpl,
      `${PEOPLE_API}/people/${encodeURIComponent(personId)}?personFields=${READ_MASK}`,
      context.accessToken,
      context.signal,
    ),
  );
  return textOutcome({
    providerId: "google-contacts",
    operation: "get_contact",
    title: person.names?.[0]?.displayName ?? "Contact",
    text: renderPerson(person),
  });
}

export const CONTACTS_SERVICE: GoogleService = {
  providerId: "google-contacts",
  operations: {
    search_contacts: { schema: SearchContactsParamsSchema, execute: searchContacts },
    get_contact: { schema: GetContactParamsSchema, execute: getContact },
  },
};
