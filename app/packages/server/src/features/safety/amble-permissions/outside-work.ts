import { AsyncLocalStorage } from "node:async_hooks";

/**
 * Set while the host is doing something somebody other than the owner asked for: a tool call from
 * a chat that is not the owner's alone, or a limited device's request. Agents created and
 * schedules written in that time are marked, so the switch never reaches them later.
 */
const outside = new AsyncLocalStorage<true>();

export function asOutsideWork<T>(work: () => T): T {
  return outside.run(true, work);
}

export function isOutsideWork(): boolean {
  return outside.getStore() === true;
}
