/**
 * The phone's own data, read through the system's frameworks.
 *
 * Every library is loaded on first use: a build without phone data does not contain them.
 * Contacts are only the people the person picks, and a photo leaves the phone as a small
 * re-encoded copy. Includes MIT-licensed work, Copyright (c) 2026 kaishi00. See legal/third-party-notices.txt.
 */
import type { PhoneDataKind } from "@getpaseo/protocol/phone-data";
import { PHONE_DATA_IMAGE_MAX_CHARS } from "@getpaseo/protocol/phone-data";
import type * as CalendarModule from "expo-calendar/legacy";
import type * as ContactsModule from "expo-contacts/legacy";
import type * as IntentModule from "expo-intent-launcher";
import type * as LocationModule from "expo-location";
import type * as MediaModule from "expo-media-library/legacy";
import { AppState, Platform } from "react-native";
import { requestHealthAccess, healthSource } from "./health-source";
import { distanceMetres, type SavedPlace } from "./places";
import type { PlatformDeps } from "./platform";
import type { HealthCategory } from "./settings";
import {
  PhoneDataError,
  type ContactFields,
  type EventFields,
  type PhoneDataSources,
  type ReminderFields,
} from "./sources";

export type { PlatformDeps } from "./platform";

const calendarKit = () => require("expo-calendar/legacy") as typeof CalendarModule;
const contactsKit = () => require("expo-contacts/legacy") as typeof ContactsModule;
const locationKit = () => require("expo-location") as typeof LocationModule;
const mediaKit = () => require("expo-media-library/legacy") as typeof MediaModule;
const intentKit = () => require("expo-intent-launcher") as typeof IntentModule;
const imageKit = () => require("expo-image-manipulator") as typeof import("expo-image-manipulator");

const PHOTO_EDGE = 1568;
const PLACE_SCAN_LIMIT = 200;

function mediaPermission() {
  return ["photo"] as ["photo"];
}

/** Shows the system's question for one kind of data. Kinds the system does not guard say yes. */
export async function requestKindPermission(
  kind: PhoneDataKind,
  categories: readonly HealthCategory[] = [],
): Promise<boolean> {
  switch (kind) {
    case "calendar":
      return (await calendarKit().requestCalendarPermissionsAsync()).granted;
    case "reminders":
      return (await calendarKit().requestRemindersPermissionsAsync()).granted;
    case "contacts":
      return (await contactsKit().requestPermissionsAsync()).granted;
    case "photos":
      return (await mediaKit().requestPermissionsAsync(false, mediaPermission())).granted;
    case "location":
    case "placeRules":
      return (await locationKit().requestForegroundPermissionsAsync()).granted;
    case "health":
      return requestHealthAccess(categories);
    default:
      return true;
  }
}

function allowed(granted: boolean, what: string): void {
  if (!granted) {
    throw new PhoneDataError("no_permission", `The phone has not allowed Amble to use ${what}.`);
  }
}

/** The system picker hands over one person; only picked people are ever shared. */
export async function pickPerson(): Promise<{ id: string; name: string } | null> {
  const contacts = contactsKit();
  allowed((await contacts.requestPermissionsAsync()).granted, "contacts");
  const person = await contacts.presentContactPickerAsync();
  return person?.id ? { id: person.id, name: person.name ?? "Unnamed" } : null;
}

function iso(value: string | Date | null | undefined): string | undefined {
  return value ? new Date(value).toISOString() : undefined;
}

function short(text: string | null | undefined): string | undefined {
  return text ? text.slice(0, 500) : undefined;
}

function matches(query: string | undefined, ...fields: (string | null | undefined)[]): boolean {
  if (!query) return true;
  const needle = query.toLocaleLowerCase();
  return fields.some((field) => field?.toLocaleLowerCase().includes(needle));
}

async function calendar() {
  const kit = calendarKit();
  allowed((await kit.getCalendarPermissionsAsync()).granted, "the calendar");
  return kit;
}

async function reminderKit() {
  const kit = calendarKit();
  allowed((await kit.getRemindersPermissionsAsync()).granted, "reminders");
  return kit;
}

async function writableCalendarId(kit: typeof CalendarModule): Promise<string> {
  if (Platform.OS === "ios") return (await kit.getDefaultCalendarAsync()).id;
  const all = await kit.getCalendarsAsync(kit.EntityTypes.EVENT);
  const writable = all.filter((entry) => entry.allowsModifications);
  const chosen = writable.find((entry) => entry.isPrimary) ?? writable[0];
  if (!chosen) throw new PhoneDataError("failed", "This phone has no calendar Amble can add to.");
  return chosen.id;
}

function eventData(fields: EventFields) {
  return {
    ...(fields.title !== undefined ? { title: fields.title } : {}),
    ...(fields.start ? { startDate: fields.start } : {}),
    ...(fields.end ? { endDate: fields.end } : {}),
    ...(fields.allDay !== undefined ? { allDay: fields.allDay } : {}),
    ...(fields.location !== undefined ? { location: fields.location } : {}),
    ...(fields.notes !== undefined ? { notes: fields.notes } : {}),
    ...(fields.url !== undefined ? { url: fields.url } : {}),
  };
}

const calendarSource: PhoneDataSources["calendar"] = {
  async events(range, query, limit) {
    const kit = await calendar();
    const calendars = await kit.getCalendarsAsync(kit.EntityTypes.EVENT);
    if (calendars.length === 0) return { events: [] };
    const names = new Map(calendars.map((entry) => [entry.id, entry.title]));
    const found = await kit.getEventsAsync([...names.keys()], range.from, range.to);
    const events = found
      .filter((event) => matches(query, event.title, event.location, event.notes))
      .sort((a, b) => new Date(a.startDate).getTime() - new Date(b.startDate).getTime());
    return {
      events: events.slice(0, limit).map((event) => ({
        id: event.id,
        title: event.title,
        start: iso(event.startDate),
        end: iso(event.endDate),
        allDay: event.allDay,
        location: short(event.location),
        notes: short(event.notes),
        calendar: names.get(event.calendarId),
      })),
      more: Math.max(0, events.length - limit),
    };
  },
  async describe(id) {
    const kit = await calendar();
    const event = await kit.getEventAsync(id).catch(() => null);
    return event ? `${event.title} (${new Date(event.startDate).toLocaleString()})` : undefined;
  },
  async add(fields) {
    const kit = await calendar();
    const start = fields.start ?? new Date();
    const end = fields.end ?? new Date(start.getTime() + (fields.allDay ? 0 : 3_600_000));
    const id = await kit.createEventAsync(
      await writableCalendarId(kit),
      eventData({ ...fields, start, end }),
    );
    return { id };
  },
  async update(id, fields) {
    const kit = await calendar();
    await kit.updateEventAsync(id, eventData(fields));
  },
  async remove(id) {
    const kit = await calendar();
    await kit.deleteEventAsync(id);
  },
};

function reminderData(fields: ReminderFields) {
  return {
    ...(fields.title !== undefined ? { title: fields.title } : {}),
    // A due time also rings: Reminders alerts on the due date.
    ...(fields.due
      ? { dueDate: fields.due, alarms: [{ absoluteDate: fields.due.toISOString() }] }
      : {}),
    ...(fields.notes !== undefined ? { notes: fields.notes } : {}),
  };
}

const remindersSource: PhoneDataSources["reminders"] = {
  async list(includeCompleted, query, limit) {
    const kit = await reminderKit();
    const lists = await kit.getCalendarsAsync(kit.EntityTypes.REMINDER);
    if (lists.length === 0) return { reminders: [] };
    const names = new Map(lists.map((entry) => [entry.id, entry.title]));
    const found = await kit.getRemindersAsync([...names.keys()], null, null, null);
    const reminders = found
      .filter((entry) => includeCompleted || !entry.completed)
      .filter((entry) => matches(query, entry.title, entry.notes))
      .sort((a, b) => dueTime(a.dueDate) - dueTime(b.dueDate));
    return {
      reminders: reminders.slice(0, limit).map((entry) => ({
        id: entry.id,
        title: entry.title,
        due: iso(entry.dueDate),
        completed: entry.completed,
        notes: short(entry.notes),
        list: entry.calendarId ? names.get(entry.calendarId) : undefined,
      })),
      more: Math.max(0, reminders.length - limit),
    };
  },
  async describe(id) {
    const kit = await reminderKit();
    const found = await kit.getReminderAsync(id).catch(() => null);
    return found?.title ?? undefined;
  },
  async add(fields) {
    const kit = await reminderKit();
    return { id: await kit.createReminderAsync(null, reminderData(fields)) };
  },
  async update(id, fields) {
    const kit = await reminderKit();
    await kit.updateReminderAsync(id, reminderData(fields));
  },
  async complete(id) {
    const kit = await reminderKit();
    await kit.updateReminderAsync(id, { completed: true });
  },
  async remove(id) {
    const kit = await reminderKit();
    await kit.deleteReminderAsync(id);
  },
};

/** Undated reminders sort after dated ones. */
function dueTime(due: string | Date | undefined): number {
  return due ? new Date(due).getTime() : Number.MAX_SAFE_INTEGER;
}

function contactData(kit: typeof ContactsModule, fields: ContactFields) {
  const [firstName, ...rest] = (fields.name ?? "").trim().split(/\s+/);
  return {
    ...(fields.name !== undefined
      ? { name: fields.name, firstName, lastName: rest.join(" ") }
      : {}),
    ...(fields.organization !== undefined ? { company: fields.organization } : {}),
    ...(fields.phones
      ? { phoneNumbers: fields.phones.map((number) => ({ label: "mobile", number })) }
      : {}),
    ...(fields.emails ? { emails: fields.emails.map((email) => ({ label: "home", email })) } : {}),
    contactType: kit.ContactTypes.Person,
  };
}

function contactsSource(deps: PlatformDeps): PhoneDataSources["contacts"] {
  const open = async () => {
    const kit = contactsKit();
    allowed((await kit.getPermissionsAsync()).granted, "contacts");
    return kit;
  };
  const picked = (id: string) => deps.people().find((person) => person.id === id);
  const requirePicked = (id: string) => {
    if (!picked(id)) {
      throw new PhoneDataError("not_shared", "That person is not one the phone shares.");
    }
  };
  return {
    async list(query, limit) {
      const kit = await open();
      const people = [];
      for (const { id } of deps.people()) {
        if (people.length >= limit) break;
        const found = await kit.getContactByIdAsync(id).catch(() => undefined);
        if (!found) continue;
        const phones = found.phoneNumbers?.flatMap((entry) => entry.number ?? []) ?? [];
        const emails = found.emails?.flatMap((entry) => entry.email ?? []) ?? [];
        if (!matches(query, found.name, found.company, ...phones, ...emails)) continue;
        people.push({ id, name: found.name, phones, emails, organization: found.company });
      }
      return { people, note: "Only the people picked in Amble are listed." };
    },
    async describe(id) {
      if (!picked(id)) return undefined;
      const kit = await open();
      return (await kit.getContactByIdAsync(id).catch(() => undefined))?.name;
    },
    async add(fields) {
      const kit = await open();
      const id = await kit.addContactAsync(contactData(kit, fields) as ContactsModule.Contact);
      // What the agent added at the person's say-so is theirs to keep managing.
      deps.addPerson({ id, name: fields.name ?? "Unnamed" });
      return { id };
    },
    async update(id, fields) {
      requirePicked(id);
      const kit = await open();
      await kit.updateContactAsync({ id, ...contactData(kit, fields) } as never);
    },
    async remove(id) {
      requirePicked(id);
      const kit = await open();
      await kit.removeContactAsync(id);
    },
  };
}

async function media() {
  const kit = mediaKit();
  allowed((await kit.getPermissionsAsync(false, mediaPermission())).granted, "photos");
  return kit;
}

async function photoFile(id: string) {
  const kit = await media();
  const info = await kit.getAssetInfoAsync(id).catch(() => null);
  if (!info) return undefined;
  return { info, uri: info.localUri ?? info.uri };
}

async function renderJpeg(uri: string, edge: number, compress: number) {
  const { ImageManipulator, SaveFormat } = imageKit();
  const context = ImageManipulator.manipulate(uri);
  let image = await context.renderAsync();
  if (Math.max(image.width, image.height) > edge) {
    context.resize(image.width >= image.height ? { width: edge } : { height: edge });
    image.release();
    image = await context.renderAsync();
  }
  try {
    // A fresh encode carries no camera or location metadata.
    return await image.saveAsync({ format: SaveFormat.JPEG, compress, base64: true });
  } finally {
    image.release();
    context.release();
  }
}

/** The newest of these photos that were taken inside a saved place. */
async function takenAt(
  kit: typeof MediaModule,
  assets: MediaModule.Asset[],
  place: SavedPlace,
  limit: number,
): Promise<MediaModule.Asset[]> {
  const inside = [];
  for (const asset of assets) {
    if (inside.length >= limit) break;
    const at = (await kit.getAssetInfoAsync(asset)).location;
    if (at && distanceMetres(place, at) <= place.radius) inside.push(asset);
  }
  return inside;
}

function photosSource(deps: PlatformDeps): PhoneDataSources["photos"] {
  return {
    async search(filter) {
      const kit = await media();
      const wanted = filter.query?.trim().toLocaleLowerCase();
      // A private place is never a search term: its matches would say where the person lives.
      const place = wanted
        ? deps.places().find((p) => !p.isPrivate && p.name.toLocaleLowerCase() === wanted)
        : undefined;
      if (wanted && !place) {
        throw new PhoneDataError(
          "unsupported",
          "This phone searches photos by date, screenshots and saved places, not by what is in them.",
        );
      }
      let album;
      if (filter.screenshots && Platform.OS === "android") {
        album = await kit.getAlbumAsync("Screenshots");
        if (!album) return { photos: [] };
      }
      const page = await kit.getAssetsAsync({
        first: place ? PLACE_SCAN_LIMIT : filter.limit,
        sortBy: [[kit.SortBy.creationTime, false]],
        mediaType: kit.MediaType.photo,
        ...(album ? { album } : {}),
        ...(filter.screenshots && Platform.OS === "ios" ? { mediaSubtypes: ["screenshot"] } : {}),
        ...(filter.from ? { createdAfter: filter.from } : {}),
        ...(filter.to ? { createdBefore: filter.to } : {}),
      });
      const assets = place ? await takenAt(kit, page.assets, place, filter.limit) : page.assets;
      return {
        photos: assets.map((asset) => ({
          id: asset.id,
          takenAt: asset.creationTime ? new Date(asset.creationTime).toISOString() : undefined,
          width: asset.width,
          height: asset.height,
        })),
        ...(place && page.hasNextPage
          ? { note: `Only the newest ${PLACE_SCAN_LIMIT} photos were checked for this place.` }
          : {}),
      };
    },
    async preview(id) {
      const found = await photoFile(id);
      if (!found) return undefined;
      return { label: new Date(found.info.creationTime).toLocaleString(), uri: found.uri };
    },
    async jpeg(id) {
      const found = await photoFile(id);
      if (!found) throw new PhoneDataError("invalid", "There is no photo with that id.");
      for (const [edge, compress] of [
        [PHOTO_EDGE, 0.8],
        [1024, 0.6],
        [640, 0.5],
      ]) {
        const result = await renderJpeg(found.uri, edge!, compress!);
        if (result.base64 && result.base64.length <= PHONE_DATA_IMAGE_MAX_CHARS) {
          return { data: result.base64, mimeType: "image/jpeg" };
        }
      }
      throw new PhoneDataError("failed", "That photo is too large to send.");
    },
  };
}

const locationSource: PhoneDataSources["location"] = {
  async current() {
    const kit = locationKit();
    allowed((await kit.getForegroundPermissionsAsync()).granted, "location");
    const { coords, timestamp } = await kit.getCurrentPositionAsync({
      accuracy: kit.Accuracy.Balanced,
    });
    return {
      latitude: coords.latitude,
      longitude: coords.longitude,
      accuracyMetres: coords.accuracy,
      at: new Date(timestamp).toISOString(),
    };
  },
};

export function currentFix() {
  return locationSource.current();
}

/** Android's clock app takes new alarms and timers, but has no way to list or cancel them. */
async function clockIntent(action: string, extra: Record<string, unknown>) {
  if (Platform.OS !== "android") {
    throw new PhoneDataError("unsupported", "This phone does not set alarms for Amble yet.");
  }
  if (AppState.currentState !== "active") {
    throw new PhoneDataError("not_open", "Amble has to be on screen to set an alarm.");
  }
  await intentKit().startActivityAsync(action, {
    extra: { ...extra, "android.intent.extra.alarm.SKIP_UI": true },
  });
  return {};
}

const noAlarmList = () =>
  Promise.reject(
    new PhoneDataError("unsupported", "Alarms can be set here but not listed or cancelled."),
  );

const alarmsSource: PhoneDataSources["alarms"] = {
  list: noAlarmList,
  describe: noAlarmList,
  cancel: noAlarmList,
  set: ({ hour, minute }, label) =>
    clockIntent("android.intent.action.SET_ALARM", {
      "android.intent.extra.alarm.HOUR": hour,
      "android.intent.extra.alarm.MINUTES": minute,
      ...(label ? { "android.intent.extra.alarm.MESSAGE": label } : {}),
    }),
  timer: (seconds, label) =>
    clockIntent("android.intent.action.SET_TIMER", {
      "android.intent.extra.alarm.LENGTH": seconds,
      ...(label ? { "android.intent.extra.alarm.MESSAGE": label } : {}),
    }),
};

export function createPhoneDataSources(deps: PlatformDeps): PhoneDataSources {
  return {
    calendar: calendarSource,
    reminders: remindersSource,
    contacts: contactsSource(deps),
    photos: photosSource(deps),
    location: locationSource,
    alarms: alarmsSource,
    focus: {
      status: () =>
        Promise.reject(new PhoneDataError("unsupported", "This phone does not share its focus.")),
    },
    shortcuts: { run: deps.runShortcut },
    health: healthSource,
  };
}
