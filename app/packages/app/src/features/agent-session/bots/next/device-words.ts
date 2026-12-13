import { keepAsWritten } from "../kit/strings/own-words";
import type { DotsData } from "../model";

/** The names and titles on this device that people wrote: shown as written in every language. */
export function keepDeviceWords(data: DotsData): void {
  keepAsWritten(
    ...data.dots.flatMap((dot) => [dot.name, dot.identity, dot.instructions]),
    ...(data.projects ?? []).map((project) => project.name),
    ...data.spaces.flatMap((space) => [space.name, space.description]),
    ...data.pages.map((page) => page.title),
    ...data.chats.map((chat) => chat.title),
  );
}
