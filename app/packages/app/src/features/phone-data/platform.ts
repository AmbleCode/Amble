import type { PhoneDataKind } from "@getpaseo/protocol/phone-data";
import type { LocationFix, SavedPlace } from "./places";
import type { HealthCategory } from "./settings";
import { PhoneDataError, type PhoneDataSources } from "./sources";

/** What the native sources need from the phone's own saved choices. */
export interface PlatformDeps {
  people(): readonly { id: string; name: string }[];
  addPerson(person: { id: string; name: string }): void;
  places(): readonly SavedPlace[];
  runShortcut: PhoneDataSources["shortcuts"]["run"];
}

export async function requestKindPermission(
  _kind: PhoneDataKind,
  _categories: readonly HealthCategory[] = [],
): Promise<boolean> {
  return false;
}

export function currentFix(): Promise<LocationFix> {
  return Promise.reject(new PhoneDataError("unsupported", "This device does not share data."));
}

export async function pickPerson(): Promise<{ id: string; name: string } | null> {
  return null;
}

export function createPhoneDataSources(_deps: PlatformDeps): PhoneDataSources {
  const unavailable = () =>
    Promise.reject(new PhoneDataError("unsupported", "This device does not share data."));
  const all = () => new Proxy({}, { get: () => unavailable }) as never;
  return {
    calendar: all(),
    reminders: all(),
    contacts: all(),
    photos: all(),
    location: all(),
    alarms: all(),
    focus: all(),
    shortcuts: all(),
    health: all(),
  };
}
