/**
 * What a phone can be asked for, and the opt-in each request needs. The app enforces this list
 * itself; the add-on that carries requests keeps its own copy and grants nothing.
 */
export const PHONE_DATA_KINDS = [
  "calendar",
  "reminders",
  "contacts",
  "photos",
  "location",
  "placeRules",
  "alarms",
  "focus",
  "shortcuts",
  "health",
] as const;

export type PhoneDataKind = (typeof PHONE_DATA_KINDS)[number];

export interface PhoneDataOperationSpec {
  kind: PhoneDataKind;
  /** A change is confirmed on the phone unless the person let that kind of addition through. */
  change: boolean;
}

/** Every request a host may send, with the opt-in it needs. */
export const PHONE_DATA_OPERATIONS = {
  "calendar.events": { kind: "calendar", change: false },
  "calendar.add": { kind: "calendar", change: true },
  "calendar.update": { kind: "calendar", change: true },
  "calendar.delete": { kind: "calendar", change: true },
  "reminders.list": { kind: "reminders", change: false },
  "reminders.add": { kind: "reminders", change: true },
  "reminders.update": { kind: "reminders", change: true },
  "reminders.complete": { kind: "reminders", change: true },
  "reminders.delete": { kind: "reminders", change: true },
  "contacts.list": { kind: "contacts", change: false },
  "contacts.add": { kind: "contacts", change: true },
  "contacts.update": { kind: "contacts", change: true },
  "contacts.delete": { kind: "contacts", change: true },
  "photos.search": { kind: "photos", change: false },
  // Sending a picture always asks, so it counts as a change.
  "photos.send": { kind: "photos", change: true },
  "location.current": { kind: "location", change: false },
  "location.places": { kind: "location", change: false },
  "location.rules": { kind: "placeRules", change: false },
  "location.rule_add": { kind: "placeRules", change: true },
  "location.rule_delete": { kind: "placeRules", change: true },
  "alarms.list": { kind: "alarms", change: false },
  "alarms.set": { kind: "alarms", change: true },
  "alarms.timer": { kind: "alarms", change: true },
  "alarms.cancel": { kind: "alarms", change: true },
  "focus.status": { kind: "focus", change: false },
  "shortcuts.list": { kind: "shortcuts", change: false },
  "shortcuts.run": { kind: "shortcuts", change: true },
  "health.summary": { kind: "health", change: false },
} as const satisfies Record<string, PhoneDataOperationSpec>;

export type PhoneDataOperation = keyof typeof PHONE_DATA_OPERATIONS;

export function isPhoneDataOperation(value: string): value is PhoneDataOperation {
  return Object.hasOwn(PHONE_DATA_OPERATIONS, value);
}

export function isPhoneDataKind(value: string): value is PhoneDataKind {
  return (PHONE_DATA_KINDS as readonly string[]).includes(value);
}

/** The longest a picture may be once base64 encoded. */
export const PHONE_DATA_IMAGE_MAX_CHARS = 2_000_000;
