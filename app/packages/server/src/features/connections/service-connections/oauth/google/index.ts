import {
  ContentRequestError,
  errorOutcome,
  type ConnectionsReadOutcome,
  type ContentRequest,
  type OAuthContentAdapter,
} from "../content.js";
import { CALENDAR_SERVICE } from "./calendar.js";
import { CONTACTS_SERVICE } from "./contacts.js";
import { DOCS_SERVICE } from "./docs.js";
import { DRIVE_SERVICE } from "./drive.js";
import { GMAIL_SERVICE } from "./gmail.js";
import { SHEETS_SERVICE } from "./sheets.js";
import { TASKS_SERVICE } from "./tasks.js";
import type { GoogleOperation, GoogleService } from "./shared.js";

const GOOGLE_SERVICES: readonly GoogleService[] = [
  GMAIL_SERVICE,
  CALENDAR_SERVICE,
  DRIVE_SERVICE,
  TASKS_SERVICE,
  CONTACTS_SERVICE,
  DOCS_SERVICE,
  SHEETS_SERVICE,
];

function operationSchemas(
  services: readonly GoogleService[],
): Readonly<Record<string, GoogleOperation["schema"]>> {
  const schemas: Record<string, GoogleOperation["schema"]> = {};
  for (const service of services) {
    for (const [operation, definition] of Object.entries(service.operations)) {
      schemas[operation] = definition.schema;
    }
  }
  return schemas;
}

/**
 * Read-only Google content. Every request is a bounded GET with the caller's
 * access token; the token is never logged, returned or placed in a URL.
 */
export const GOOGLE_ADAPTER: OAuthContentAdapter = {
  providerIds: GOOGLE_SERVICES.map((service) => service.providerId),
  operations: operationSchemas(GOOGLE_SERVICES),
  operationsFor: (providerId) =>
    operationSchemas(GOOGLE_SERVICES.filter((service) => service.providerId === providerId)),
  async read(request: ContentRequest): Promise<ConnectionsReadOutcome> {
    try {
      const service = GOOGLE_SERVICES.find(
        (candidate) => candidate.providerId === request.providerId,
      );
      if (!service) {
        throw new ContentRequestError(
          "unsupported_operation",
          "This service has no read-only Google reader.",
        );
      }
      const operation = service.operations[request.operation];
      if (!operation) {
        throw new ContentRequestError("unsupported_operation", "This operation is not supported.");
      }
      const parsed = operation.schema.safeParse(request.params);
      if (!parsed.success) {
        throw new ContentRequestError("invalid_input", "The request parameters are invalid.");
      }
      return await operation.execute({
        params: parsed.data,
        accessToken: request.accessToken,
        fetchImpl: request.fetchImpl,
        signal: request.signal,
      });
    } catch (error) {
      return errorOutcome(error);
    }
  },
};
