import type { PluginDeviceDataResult } from "@getpaseo/plugin/client";
import type { LocationFix } from "./places";
import type { HealthCategory } from "./settings";

type DeviceImage = NonNullable<PluginDeviceDataResult["image"]>;

export class PhoneDataError extends Error {
  constructor(
    readonly code:
      | "not_shared"
      | "no_permission"
      | "declined"
      | "not_open"
      | "unsupported"
      | "invalid"
      | "failed",
    message: string,
  ) {
    super(message);
    this.name = "PhoneDataError";
  }
}

export interface DateRange {
  from: Date;
  to: Date;
}

export interface EventFields {
  title?: string;
  start?: Date;
  end?: Date;
  allDay?: boolean;
  location?: string;
  notes?: string;
  url?: string;
}

export interface ReminderFields {
  title?: string;
  due?: Date;
  notes?: string;
}

export interface ContactFields {
  name?: string;
  phones?: string[];
  emails?: string[];
  organization?: string;
}

export interface PhotoFilter {
  from?: Date;
  to?: Date;
  query?: string;
  screenshots?: boolean;
  limit: number;
}

/**
 * The phone's own data. `describe` gives the name the phone knows an item by, so a confirmation
 * shows that and not whatever name the request carried. Undefined means there is no such item.
 */
export interface PhoneDataSources {
  calendar: {
    events(range: DateRange, query: string | undefined, limit: number): Promise<unknown>;
    describe(id: string): Promise<string | undefined>;
    add(fields: EventFields): Promise<{ id: string }>;
    update(id: string, fields: EventFields): Promise<void>;
    remove(id: string): Promise<void>;
  };
  reminders: {
    list(includeCompleted: boolean, query: string | undefined, limit: number): Promise<unknown>;
    describe(id: string): Promise<string | undefined>;
    add(fields: ReminderFields): Promise<{ id: string }>;
    update(id: string, fields: ReminderFields): Promise<void>;
    complete(id: string): Promise<void>;
    remove(id: string): Promise<void>;
  };
  /** Only the people the person picked in Amble. */
  contacts: {
    list(query: string | undefined, limit: number): Promise<unknown>;
    describe(id: string): Promise<string | undefined>;
    add(fields: ContactFields): Promise<{ id: string }>;
    update(id: string, fields: ContactFields): Promise<void>;
    remove(id: string): Promise<void>;
  };
  photos: {
    search(filter: PhotoFilter): Promise<unknown>;
    /** A local address of a small picture for the confirmation card. */
    preview(id: string): Promise<{ label: string; uri: string } | undefined>;
    jpeg(id: string): Promise<DeviceImage>;
  };
  location: {
    current(): Promise<LocationFix>;
  };
  alarms: {
    list(): Promise<unknown>;
    set(
      time: { hour: number; minute: number },
      label: string | undefined,
    ): Promise<{ id?: string }>;
    timer(seconds: number, label: string | undefined): Promise<{ id?: string }>;
    describe(id: string): Promise<string | undefined>;
    cancel(id: string): Promise<void>;
  };
  focus: {
    status(): Promise<unknown>;
  };
  shortcuts: {
    run(name: string, input: string | undefined): Promise<string | null>;
  };
  health: {
    summary(categories: readonly HealthCategory[], days: number): Promise<unknown>;
  };
}
