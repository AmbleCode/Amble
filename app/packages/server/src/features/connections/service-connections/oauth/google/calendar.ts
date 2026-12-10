import { z } from "zod";
import {
  CONTENT_MAX_ITEMS,
  fetchJson,
  textOutcome,
  type ConnectionsReadOutcome,
} from "../content.js";
import {
  IsoDateTimeSchema,
  limitItems,
  parseResponse,
  type GoogleExecuteContext,
  type GoogleService,
} from "./shared.js";

const CALENDAR_API = "https://www.googleapis.com/calendar/v3/calendars/primary/events";

const ListEventsParamsSchema = z.strictObject({
  timeMin: IsoDateTimeSchema,
  timeMax: IsoDateTimeSchema,
  maxResults: z.number().int().min(1).max(CONTENT_MAX_ITEMS).optional(),
});

const GetEventParamsSchema = z.strictObject({
  eventId: z.string().min(1).max(1024),
});

const EventTimeSchema = z.object({
  dateTime: z.string().optional(),
  date: z.string().optional(),
});

const EventSchema = z.object({
  id: z.string().optional(),
  summary: z.string().optional(),
  location: z.string().optional(),
  start: EventTimeSchema.optional(),
  end: EventTimeSchema.optional(),
});

const EventListSchema = z.object({
  items: z.array(EventSchema).optional(),
});

type EventTime = z.infer<typeof EventTimeSchema>;
type CalendarEvent = z.infer<typeof EventSchema>;

function formatTime(time: EventTime | undefined): string {
  if (!time) return "(unknown)";
  return time.dateTime ?? time.date ?? "(unknown)";
}

function renderEvent(event: CalendarEvent): string {
  const lines = [
    `When: ${formatTime(event.start)} to ${formatTime(event.end)}`,
    `Summary: ${event.summary ?? "(untitled)"}`,
  ];
  if (event.location) lines.push(`Location: ${event.location}`);
  if (event.id) lines.push(`ID: ${event.id}`);
  return lines.join("\n");
}

async function listEvents(context: GoogleExecuteContext): Promise<ConnectionsReadOutcome> {
  const params = ListEventsParamsSchema.parse(context.params);
  const limit = Math.min(params.maxResults ?? CONTENT_MAX_ITEMS, CONTENT_MAX_ITEMS);
  const query = new URLSearchParams({
    timeMin: params.timeMin,
    timeMax: params.timeMax,
    singleEvents: "true",
    orderBy: "startTime",
    maxResults: String(limit),
  });
  const listed = parseResponse(
    EventListSchema,
    await fetchJson(
      context.fetchImpl,
      `${CALENDAR_API}?${query.toString()}`,
      context.accessToken,
      context.signal,
    ),
  );
  const events = limitItems(listed.items ?? []).slice(0, limit);
  return textOutcome({
    providerId: "google-calendar",
    operation: "list_events",
    title: "Calendar events",
    text:
      events.length === 0
        ? "No events in that time range."
        : events.map((event) => renderEvent(event)).join("\n\n"),
  });
}

async function getEvent(context: GoogleExecuteContext): Promise<ConnectionsReadOutcome> {
  const params = GetEventParamsSchema.parse(context.params);
  const event = parseResponse(
    EventSchema,
    await fetchJson(
      context.fetchImpl,
      `${CALENDAR_API}/${encodeURIComponent(params.eventId)}`,
      context.accessToken,
      context.signal,
    ),
  );
  return textOutcome({
    providerId: "google-calendar",
    operation: "get_event",
    title: event.summary ?? "Calendar event",
    text: renderEvent(event),
  });
}

export const CALENDAR_SERVICE: GoogleService = {
  providerId: "google-calendar",
  operations: {
    list_events: { schema: ListEventsParamsSchema, execute: listEvents },
    get_event: { schema: GetEventParamsSchema, execute: getEvent },
  },
};
