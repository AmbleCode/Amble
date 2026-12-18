import type { ZodTypeAny } from "zod";
import {
  ContentRequestError,
  errorOutcome,
  type ContentRequest,
  type ConnectionsReadOutcome,
  type OAuthContentAdapter,
} from "../content.js";
import { CALENDAR } from "./calendar.js";
import { CONTACTS } from "./contacts.js";
import { ONEDRIVE } from "./onedrive.js";
import { ONENOTE } from "./onenote.js";
import { OUTLOOK } from "./outlook.js";
import { SHAREPOINT } from "./sharepoint.js";
import { TODO } from "./todo.js";
import type { MicrosoftAdapterPart, MicrosoftHandler } from "./shared.js";

const PARTS: readonly MicrosoftAdapterPart[] = [
  OUTLOOK,
  CALENDAR,
  ONEDRIVE,
  TODO,
  ONENOTE,
  SHAREPOINT,
  CONTACTS,
];

function buildOperations(
  parts: readonly MicrosoftAdapterPart[],
): Readonly<Record<string, ZodTypeAny>> {
  const operations: Record<string, ZodTypeAny> = {};
  for (const part of parts) {
    for (const [operation, schema] of Object.entries(part.operations)) {
      operations[operation] = schema;
    }
  }
  return Object.freeze(operations);
}

function findPart(providerId: string): MicrosoftAdapterPart | undefined {
  return PARTS.find((part) => part.providerIds.includes(providerId));
}

async function read(request: ContentRequest): Promise<ConnectionsReadOutcome> {
  try {
    const part = findPart(request.providerId);
    if (!part) {
      throw new ContentRequestError(
        "unsupported_operation",
        "This connection has no read-only content operations.",
      );
    }
    const handler: MicrosoftHandler | undefined = part.handlers[request.operation];
    const schema = part.operations[request.operation];
    if (!handler || !schema) {
      throw new ContentRequestError(
        "unsupported_operation",
        "That operation is not supported for this connection.",
      );
    }
    if (!schema.safeParse(request.params).success) {
      throw new ContentRequestError("invalid_input", "The request parameters are invalid.");
    }
    return await handler(request);
  } catch (error) {
    return errorOutcome(error);
  }
}

export const MICROSOFT_ADAPTER: OAuthContentAdapter = {
  providerIds: PARTS.flatMap((part) => part.providerIds),
  operations: buildOperations(PARTS),
  operationsFor: (providerId) => findPart(providerId)?.operations ?? {},
  read,
};
