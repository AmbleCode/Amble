import { z } from "zod";
import type { PluginDeviceDataRequest, PluginDeviceDataResult } from "@getpaseo/plugin/client";
import { isPhoneDataOperation, PHONE_DATA_OPERATIONS, type PhoneDataOperation } from "./operations";
import { describeFix, MAX_RULES, type PlaceRule, type SavedPlace } from "./places";
import { HEALTH_CATEGORIES, shareLevel, type PhoneDataSharing } from "./settings";
import { PhoneDataError, type PhoneDataSources } from "./sources";

/** A card asking the person to allow one change. */
export interface PhoneDataPrompt {
  op: PhoneDataOperation;
  agentTitle?: string;
  /** What the request is about, in the phone's own names where there is an item. */
  lines: string[];
  reason?: string;
  imageUri?: string;
  expiresAt: number;
}

export interface SavedShortcut {
  name: string;
  note?: string;
}

export interface PhoneDataContext {
  /** Read again after a confirmation, so turning a kind off stops a waiting request. */
  sharing(): PhoneDataSharing;
  sources: PhoneDataSources;
  places(): readonly SavedPlace[];
  rules(): readonly PlaceRule[];
  addRule(rule: PlaceRule): Promise<void>;
  removeRule(id: string): Promise<void>;
  shortcuts(): readonly SavedShortcut[];
  confirm(prompt: PhoneDataPrompt): Promise<boolean>;
  appActive(): boolean;
  serverId: string;
  now(): Date;
  createId(): string;
}

const optionalText = z.string().trim().min(1).max(2_000).optional();
const optionalDate = z.string().max(40).optional();

const ArgsSchema = z.object({
  id: z.string().min(1).max(200).optional(),
  query: z.string().trim().max(200).optional(),
  from: optionalDate,
  to: optionalDate,
  limit: z.number().int().min(1).max(200).optional(),
  days: z.number().int().min(1).max(90).optional(),
  categories: z.array(z.string().max(30)).max(12).optional(),
  includeCompleted: z.boolean().optional(),
  screenshots: z.boolean().optional(),
  title: optionalText,
  start: optionalDate,
  end: optionalDate,
  allDay: z.boolean().optional(),
  due: optionalDate,
  location: optionalText,
  notes: optionalText,
  url: z.string().max(1_000).optional(),
  name: z.string().trim().min(1).max(120).optional(),
  phones: z.array(z.string().trim().min(1).max(60)).max(10).optional(),
  emails: z.array(z.string().trim().min(1).max(200)).max(10).optional(),
  organization: optionalText,
  time: z
    .string()
    .regex(/^([01]\d|2[0-3]):[0-5]\d$/)
    .optional(),
  seconds: z.number().int().min(5).max(86_400).optional(),
  label: z.string().trim().max(60).optional(),
  shortcut: z.string().trim().min(1).max(100).optional(),
  input: z.string().max(4_000).optional(),
  placeId: z.string().max(60).optional(),
  event: z.enum(["arrive", "leave"]).optional(),
  message: z.string().trim().min(1).max(500).optional(),
  reason: z.string().trim().max(200).optional(),
});
type Args = z.infer<typeof ArgsSchema>;

/** A change ready to run once allowed. */
interface PreparedChange {
  lines: string[];
  imageUri?: string;
  /** New items may skip the card when the person chose that. */
  addition?: boolean;
  apply(): Promise<Outcome>;
}

interface Outcome {
  data: unknown;
  image?: PluginDeviceDataResult["image"];
}

type Read = (context: PhoneDataContext, args: Args) => Promise<unknown>;
type Change = (context: PhoneDataContext, args: Args) => Promise<PreparedChange>;

function need<T>(value: T | undefined, name: string): T {
  if (value === undefined || value === "") {
    throw new PhoneDataError("invalid", `This needs ${name}.`);
  }
  return value;
}

/** `YYYY-MM-DD` is local midnight; anything else must be a full ISO 8601 time. */
export function parseWhen(text: string | undefined): Date | undefined {
  if (text === undefined) return undefined;
  const day = /^(\d{4})-(\d{2})-(\d{2})$/.exec(text);
  const date = day ? new Date(Number(day[1]), Number(day[2]) - 1, Number(day[3])) : new Date(text);
  if (Number.isNaN(date.getTime()) || (!day && !/(Z|[+-]\d{2}:?\d{2})$/.test(text))) {
    throw new PhoneDataError("invalid", `Not a date the phone understands: ${text}`);
  }
  return date;
}

function dayOffset(now: Date, days: number): Date {
  const date = new Date(now);
  date.setDate(date.getDate() + days);
  return date;
}

function webUrl(url: string | undefined): string | undefined {
  if (url === undefined) return undefined;
  if (!/^https?:\/\//i.test(url))
    throw new PhoneDataError("invalid", "The link must be http or https.");
  return url;
}

async function known(
  lookup: { describe(id: string): Promise<string | undefined> },
  id: string | undefined,
): Promise<{ id: string; title: string }> {
  const present = need(id, "id");
  const title = await lookup.describe(present);
  if (title === undefined)
    throw new PhoneDataError("invalid", "There is no such item on the phone.");
  return { id: present, title };
}

function eventFields(args: Args) {
  const start = parseWhen(args.start);
  const end = parseWhen(args.end);
  if (start && end && end < start) throw new PhoneDataError("invalid", "It ends before it starts.");
  const url = webUrl(args.url);
  return {
    ...(args.title ? { title: args.title } : {}),
    ...(start ? { start } : {}),
    ...(end ? { end } : {}),
    ...(args.allDay !== undefined ? { allDay: args.allDay } : {}),
    ...(args.location ? { location: args.location } : {}),
    ...(args.notes ? { notes: args.notes } : {}),
    ...(url ? { url } : {}),
  };
}

function reminderFields(args: Args) {
  const due = parseWhen(args.due);
  return {
    ...(args.title ? { title: args.title } : {}),
    ...(due ? { due } : {}),
    ...(args.notes ? { notes: args.notes } : {}),
  };
}

function contactFields(args: Args) {
  return {
    ...(args.name ? { name: args.name } : {}),
    ...(args.phones ? { phones: args.phones } : {}),
    ...(args.emails ? { emails: args.emails } : {}),
    ...(args.organization ? { organization: args.organization } : {}),
  };
}

function fieldLines(fields: object): string[] {
  return Object.values(fields).map((value) => {
    if (value instanceof Date) return value.toLocaleString();
    return Array.isArray(value) ? value.join(", ") : String(value);
  });
}

function someFields<T extends object>(fields: T): T {
  if (Object.keys(fields).length === 0) throw new PhoneDataError("invalid", "Nothing to change.");
  return fields;
}

const reads: Partial<Record<PhoneDataOperation, Read>> = {
  "calendar.events": (context, args) => {
    const now = context.now();
    const from = parseWhen(args.from) ?? dayOffset(now, -1);
    const to = parseWhen(args.to) ?? dayOffset(from, 15);
    if (to <= from || to.getTime() - from.getTime() > 200 * 86_400_000) {
      throw new PhoneDataError("invalid", "Ask for a range of up to 200 days.");
    }
    return context.sources.calendar.events({ from, to }, args.query, args.limit ?? 100);
  },
  "reminders.list": (context, args) =>
    context.sources.reminders.list(args.includeCompleted ?? false, args.query, args.limit ?? 100),
  "contacts.list": (context, args) => context.sources.contacts.list(args.query, args.limit ?? 100),
  "photos.search": (context, args) => {
    const from = parseWhen(args.from);
    const to = parseWhen(args.to);
    return context.sources.photos.search({
      ...(from ? { from } : {}),
      ...(to ? { to } : {}),
      ...(args.query ? { query: args.query } : {}),
      ...(args.screenshots ? { screenshots: true } : {}),
      limit: args.limit ?? 30,
    });
  },
  "location.current": async (context) =>
    describeFix(context.places(), await context.sources.location.current()),
  // Coordinates of saved places stay on the phone; a name and an id are enough to make a rule.
  "location.places": async (context) => context.places().map(({ id, name }) => ({ id, name })),
  "location.rules": async (context) =>
    context.rules().map(({ id, placeId, event, message }) => ({
      id,
      placeId,
      place: context.places().find((place) => place.id === placeId)?.name,
      event,
      message,
    })),
  "alarms.list": (context) => context.sources.alarms.list(),
  "focus.status": (context) => context.sources.focus.status(),
  "shortcuts.list": async (context) => context.shortcuts(),
  "health.summary": (context, args) => {
    const shared = context.sharing().health;
    const asked = args.categories ?? HEALTH_CATEGORIES;
    const categories = shared.filter((category) => (asked as readonly string[]).includes(category));
    if (categories.length === 0) {
      throw new PhoneDataError(
        "not_shared",
        `The person shares only these Health categories: ${shared.join(", ")}.`,
      );
    }
    return context.sources.health.summary(categories, args.days ?? 7);
  },
};

const changes: Partial<Record<PhoneDataOperation, Change>> = {
  "calendar.add": async (context, args) => {
    const fields = eventFields(args);
    const title = need(fields.title, "title");
    const start = need(fields.start, "start");
    return {
      addition: true,
      lines: fieldLines(fields),
      apply: async () => ({
        data: await context.sources.calendar.add({ ...fields, title, start }),
      }),
    };
  },
  "calendar.update": async (context, args) => {
    const item = await known(context.sources.calendar, args.id);
    const fields = someFields(eventFields(args));
    return {
      lines: [item.title, ...fieldLines(fields)],
      apply: async () => {
        await context.sources.calendar.update(item.id, fields);
        return { data: { updated: item.id } };
      },
    };
  },
  "calendar.delete": async (context, args) => {
    const item = await known(context.sources.calendar, args.id);
    return {
      lines: [item.title],
      apply: async () => {
        await context.sources.calendar.remove(item.id);
        return { data: { deleted: item.id } };
      },
    };
  },
  "reminders.add": async (context, args) => {
    const fields = reminderFields(args);
    need(fields.title, "title");
    return {
      addition: true,
      lines: fieldLines(fields),
      apply: async () => ({ data: await context.sources.reminders.add(fields) }),
    };
  },
  "reminders.update": async (context, args) => {
    const item = await known(context.sources.reminders, args.id);
    const fields = someFields(reminderFields(args));
    return {
      lines: [item.title, ...fieldLines(fields)],
      apply: async () => {
        await context.sources.reminders.update(item.id, fields);
        return { data: { updated: item.id } };
      },
    };
  },
  "reminders.complete": async (context, args) => {
    const item = await known(context.sources.reminders, args.id);
    return {
      lines: [item.title],
      apply: async () => {
        await context.sources.reminders.complete(item.id);
        return { data: { completed: item.id } };
      },
    };
  },
  "reminders.delete": async (context, args) => {
    const item = await known(context.sources.reminders, args.id);
    return {
      lines: [item.title],
      apply: async () => {
        await context.sources.reminders.remove(item.id);
        return { data: { deleted: item.id } };
      },
    };
  },
  "contacts.add": async (context, args) => {
    const fields = contactFields(args);
    need(fields.name, "name");
    return {
      lines: fieldLines(fields),
      apply: async () => ({ data: await context.sources.contacts.add(fields) }),
    };
  },
  "contacts.update": async (context, args) => {
    const person = await known(context.sources.contacts, args.id);
    const fields = someFields(contactFields(args));
    return {
      lines: [person.title, ...fieldLines(fields)],
      apply: async () => {
        await context.sources.contacts.update(person.id, fields);
        return { data: { updated: person.id } };
      },
    };
  },
  "contacts.delete": async (context, args) => {
    const person = await known(context.sources.contacts, args.id);
    return {
      lines: [person.title],
      apply: async () => {
        await context.sources.contacts.remove(person.id);
        return { data: { deleted: person.id } };
      },
    };
  },
  "photos.send": async (context, args) => {
    const id = need(args.id, "id");
    const preview = await context.sources.photos.preview(id);
    if (!preview) throw new PhoneDataError("invalid", "There is no such photo on the phone.");
    return {
      lines: [preview.label],
      imageUri: preview.uri,
      apply: async () => ({ data: { sent: id }, image: await context.sources.photos.jpeg(id) }),
    };
  },
  "location.rule_add": async (context, args) => {
    const place = context.places().find((entry) => entry.id === need(args.placeId, "placeId"));
    if (!place) throw new PhoneDataError("invalid", "There is no such saved place.");
    if (context.rules().length >= MAX_RULES) {
      throw new PhoneDataError(
        "invalid",
        "There are already as many place rules as the phone keeps.",
      );
    }
    const rule: PlaceRule = {
      id: context.createId(),
      placeId: place.id,
      event: need(args.event, "event"),
      message: need(args.message, "message"),
      serverId: context.serverId,
    };
    return {
      lines: [place.name, rule.event, rule.message],
      apply: async () => {
        await context.addRule(rule);
        return { data: { id: rule.id } };
      },
    };
  },
  "location.rule_delete": async (context, args) => {
    const rule = context.rules().find((entry) => entry.id === need(args.id, "id"));
    if (!rule) throw new PhoneDataError("invalid", "There is no such place rule.");
    return {
      lines: [rule.message],
      apply: async () => {
        await context.removeRule(rule.id);
        return { data: { deleted: rule.id } };
      },
    };
  },
  "alarms.set": async (context, args) => {
    const time = need(args.time, "time");
    const [hour, minute] = time.split(":").map(Number) as [number, number];
    return {
      addition: true,
      lines: [time, ...(args.label ? [args.label] : [])],
      apply: async () => ({
        data: await context.sources.alarms.set({ hour, minute }, args.label),
      }),
    };
  },
  "alarms.timer": async (context, args) => {
    const seconds = need(args.seconds, "seconds");
    const clock = new Date(seconds * 1000).toISOString().slice(11, 19);
    return {
      addition: true,
      lines: [clock, ...(args.label ? [args.label] : [])],
      apply: async () => ({ data: await context.sources.alarms.timer(seconds, args.label) }),
    };
  },
  "alarms.cancel": async (context, args) => {
    const alarm = await known(context.sources.alarms, args.id);
    return {
      lines: [alarm.title],
      apply: async () => {
        await context.sources.alarms.cancel(alarm.id);
        return { data: { cancelled: alarm.id } };
      },
    };
  },
  "shortcuts.run": async (context, args) => {
    const wanted = need(args.shortcut, "shortcut").toLowerCase();
    const listed = context.shortcuts().find((entry) => entry.name.toLowerCase() === wanted);
    if (!listed) {
      throw new PhoneDataError("not_shared", "That Shortcut is not on the person's list.");
    }
    return {
      lines: [listed.name, ...(args.input ? [args.input] : [])],
      apply: async () => ({
        data: { result: await context.sources.shortcuts.run(listed.name, args.input) },
      }),
    };
  },
};

/** Whether the person asked not to be shown a card for this one. */
function mayProceedUnasked(
  context: PhoneDataContext,
  op: PhoneDataOperation,
  change: PreparedChange,
): boolean {
  const sharing = context.sharing();
  if (op === "shortcuts.run") return sharing.runWithoutAsking && context.appActive();
  return change.addition === true && sharing.addWithoutAsking;
}

function assertShared(context: PhoneDataContext, op: PhoneDataOperation): void {
  const spec = PHONE_DATA_OPERATIONS[op];
  const level = shareLevel(context.sharing(), spec.kind);
  if (level === "off" || (spec.change && level !== "change")) {
    throw new PhoneDataError("not_shared", "The person does not share this from their phone.");
  }
}

/** Runs one request from a computer against this phone. Never throws. */
export async function executePhoneData(
  context: PhoneDataContext,
  request: PluginDeviceDataRequest,
): Promise<PluginDeviceDataResult> {
  const { requestId, op } = request;
  try {
    if (!isPhoneDataOperation(op)) {
      throw new PhoneDataError("unsupported", "This version of Amble on the phone cannot do that.");
    }
    assertShared(context, op);
    const parsed = ArgsSchema.safeParse(request.args);
    if (!parsed.success) {
      const field = parsed.error.issues[0]?.path.join(".") ?? "arguments";
      throw new PhoneDataError("invalid", `Not a usable value for ${field}.`);
    }
    const args = parsed.data;
    const read = reads[op];
    if (read) return { requestId, ok: true, data: await read(context, args) };

    const change = await changes[op]?.(context, args);
    if (!change) throw new PhoneDataError("unsupported", "This phone cannot do that.");
    if (!mayProceedUnasked(context, op, change)) {
      const allowed = await context.confirm({
        op,
        ...(request.agentTitle ? { agentTitle: request.agentTitle } : {}),
        lines: change.lines,
        ...(args.reason ? { reason: args.reason } : {}),
        ...(change.imageUri ? { imageUri: change.imageUri } : {}),
        // Answering after the computer stopped waiting would change something nobody hears about.
        expiresAt: context.now().getTime() + request.timeoutMs - 5_000,
      });
      if (!allowed) throw new PhoneDataError("declined", "The person did not allow it.");
      assertShared(context, op);
    }
    return { requestId, ok: true, ...(await change.apply()) };
  } catch (error) {
    const ours = error instanceof PhoneDataError ? error : null;
    return {
      requestId,
      ok: false,
      error: {
        code: ours?.code ?? "failed",
        // A platform error can quote the data it choked on, so only our own words leave the phone.
        message: ours?.message.slice(0, 500) ?? "The phone could not do that.",
      },
    };
  }
}
