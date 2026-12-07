import type { HostDisplayNameSource } from "@/hosts/host-display-name";
import { createQueueDeviceLabelSource } from "./device-label";

type LocalHostLookup = (serverId: string) => HostDisplayNameSource | undefined;

let source: (() => Promise<string>) | null = null;
let lookup: LocalHostLookup | undefined;
let current: string | null = null;

/** The app's host registry knows what the person calls this computer. */
export function configureDeviceName(localHost: LocalHostLookup): void {
  lookup = localHost;
  source = null;
}

/** The name this device puts on what it queues. */
export async function readDeviceName(): Promise<string> {
  source ??= createQueueDeviceLabelSource(lookup);
  current = await source();
  return current;
}

/** A row's device name, only when it is not this one. */
export function otherDeviceName(name: string | undefined): string | null {
  if (!name) return null;
  if (current === null) void readDeviceName().catch(() => undefined);
  return name === current ? null : name;
}
