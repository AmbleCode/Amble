import type { BotsCapabilityPolicy, Dot, Space } from "../model";

/** "3 chats", "1 chat", or the given word for none. Same words OpenBot's row summaries use. */
export function countLabel(count: number, one: string, many: string, none: string): string {
  if (count === 0) return none;
  return `${count} ${count === 1 ? one : many}`;
}

/** How many of the four capability switches are on, in the row's words. */
export function capabilitiesSummary(
  policy: BotsCapabilityPolicy,
  ready: boolean | undefined,
): string {
  if (ready === false) return "Unavailable until chat handoff is ready";
  const count = Object.values(policy).filter(Boolean).length;
  return count ? `${count} of 4 on` : "All off";
}

/** The default destination and how many more Spaces this Bot may use. */
export function spacesSummary(input: {
  space: Space | undefined;
  authorized: number;
  attention: boolean;
  none: string;
  defaultLabel: string;
}): string {
  if (input.attention) return "Needs attention";
  if (!input.space) return input.authorized ? `${input.authorized} allowed` : input.none;
  return input.authorized > 1
    ? `${input.defaultLabel} · ${input.authorized} allowed`
    : input.defaultLabel;
}

/** Read aloud, the voice, and whether this Bot rings this device. */
export function voiceSummary(input: {
  speechAvailable: boolean;
  readAloud: boolean;
  voiceLabel: string;
  ring: boolean;
}): string {
  if (!input.speechAvailable) return "Not available on this device";
  const voice = input.readAloud ? `On · ${input.voiceLabel}` : "Off";
  return input.ring ? `${voice} · Rings` : `${voice} · Doesn't ring`;
}

/** The agent address behind a connected (AG-UI) Bot, and whether a key is set. */
export function connectionSummary(input: { host: string; hasKey: boolean }): string {
  return input.hasKey ? `${input.host} · Key set` : `${input.host} · No key`;
}

/** The model or profile this Bot starts on, with its computer when one is known. */
export function modelSummaryOf(dot: Dot, hostName: string | undefined): string {
  const unavailable = "Saved computer unavailable";
  if (dot.modelBinding) {
    return [dot.modelBinding.model || "Provider default model", hostName || unavailable].join(
      " · ",
    );
  }
  if (dot.profileBinding)
    return [dot.profileBinding.profileId, hostName || unavailable].join(" · ");
  return "Choose in composer";
}
