import type { Dot, DotsData } from "../model";
import { PRESET_LIMIT, type BotExtras, type BotPreset } from "./model";

/** "Inbox", or "Inbox 2", "Inbox 3"... when a Bot already has the name. */
export function numberedName(name: string, taken: ReadonlySet<string>): string {
  if (!taken.has(name)) return name;
  for (let n = 2; ; n++) if (!taken.has(`${name} ${n}`)) return `${name} ${n}`;
}

export const botNames = (data: Pick<DotsData, "dots">) =>
  new Set(data.dots.map((dot) => dot.name.trim()));

/** Who the Bot is and how it works. Access, computer, model, chats and schedules stay behind. */
export function savePreset(extras: BotExtras, dot: Dot, presetId: string): BotExtras {
  const preset: BotPreset = {
    id: presetId,
    name: dot.name.trim() || "Bot",
    instructions: dot.instructions,
    ...(dot.identity ? { identity: dot.identity } : {}),
    ...(dot.mascot ? { mascot: dot.mascot } : {}),
    playbooks: extras.playbooks[dot.id] ?? [],
  };
  const others = extras.presets.filter((entry) => entry.name !== preset.name);
  if (others.length >= PRESET_LIMIT) throw new Error("BOT_PRESET_LIMIT");
  return { ...extras, presets: [...others, preset] };
}

export function deletePreset(extras: BotExtras, presetId: string): BotExtras {
  return { ...extras, presets: extras.presets.filter((entry) => entry.id !== presetId) };
}
