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
  formatAddress,
  formatDateTime,
  graphGet,
  joinBlocks,
  joinLines,
  parseParams,
  readArray,
  readString,
  recordFrom,
  resolveLimit,
  take,
  type MicrosoftAdapterPart,
} from "./shared.js";

const LIST_EVENTS = z
  .object({
    startDateTime: z.string().datetime({ offset: true }),
    endDateTime: z.string().datetime({ offset: true }),
    maxResults: z.number().int().min(1).max(CONTENT_MAX_ITEMS).optional(),
  })
  .strict();

const GET_EVENT = z
  .object({
    eventId: z.string().min(1).max(2048),
  })
  .strict();

function formatLocation(value: unknown): string | undefined {
  const displayName = readString(recordFrom(value) ?? {}, "displayName");
  return displayName && displayName.length > 0 ? displayName : undefined;
}

function renderEvent(event: Record<string, unknown>): string {
  const subject = readString(event, "subject") ?? "(no subject)";
  const lines = [
    subject,
    `Start: ${formatDateTime(event.start)}`,
    `End: ${formatDateTime(event.end)}`,
    `Organizer: ${formatAddress(event.organizer)}`,
  ];
  const location = formatLocation(event.location);
  if (location) lines.push(`Location: ${location}`);
  const attendees = readArray(event, "attendees");
  if (attendees && attendees.length > 0) {
    const names = attendees.map((attendee) => formatAddress(attendee));
    lines.push(`Attendees: ${names.join(", ")}`);
  }
  const id = readString(event, "id");
  if (id) lines.push(`Id: ${id}`);
  return joinLines(lines);
}

async function listEvents(request: ContentRequest): Promise<ConnectionsReadOutcome> {
  const { startDateTime, endDateTime, maxResults } = parseParams(LIST_EVENTS, request.params);
  const limit = resolveLimit(maxResults);
  const payload = await graphGet(
    request,
    `/me/calendarView?startDateTime=${encodeURIComponent(startDateTime)}` +
      `&endDateTime=${encodeURIComponent(endDateTime)}&$top=${limit}` +
      "&$select=id,subject,start,end,location,organizer&$orderby=start/dateTime",
  );
  const events = take(asCollection(payload), limit);
  const text =
    events.length > 0
      ? joinBlocks(events.map((event) => renderEvent(event)))
      : "No events in that window.";
  return textOutcome({
    providerId: request.providerId,
    operation: request.operation,
    title: "Calendar events",
    text,
  });
}

async function getEvent(request: ContentRequest): Promise<ConnectionsReadOutcome> {
  const { eventId } = parseParams(GET_EVENT, request.params);
  const payload = await graphGet(request, `/me/events/${encodeURIComponent(eventId)}`);
  const event = asRecord(payload);
  const subject = readString(event, "subject") ?? "(no subject)";
  const lines = [renderEvent(event)];
  const preview = readString(event, "bodyPreview");
  if (preview) lines.push(`Preview: ${preview}`);
  return textOutcome({
    providerId: request.providerId,
    operation: request.operation,
    title: subject,
    text: joinBlocks(lines),
  });
}

export const CALENDAR: MicrosoftAdapterPart = {
  providerIds: ["microsoft-calendar"],
  operations: {
    list_events: LIST_EVENTS,
    get_event: GET_EVENT,
  },
  handlers: {
    list_events: listEvents,
    get_event: getEvent,
  },
};
