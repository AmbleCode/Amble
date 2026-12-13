/**
 * Every request the add-on can send to a phone. The app on the phone keeps its own copy of this
 * list and applies the person's choices itself; nothing here grants anything.
 */
export const OPERATIONS = {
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
} as const satisfies Record<string, { kind: string; change: boolean }>;

export type Operation = keyof typeof OPERATIONS;

export const OPERATION_NAMES = Object.keys(OPERATIONS) as Operation[];
